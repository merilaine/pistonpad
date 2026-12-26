import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Actuator, Medium } from '../catalog/types.ts';
import { type Box, boxOf, GRID_MM, type Point, round, snap, transformPoint, UNIT_MM } from '../geometry.ts';
import {
  figureItems,
  frameItems,
  lineItem,
  namePlace,
  partMatrix,
  partPaths,
  partTexts,
  pathOf,
} from '../scheme/draw.ts';
import {
  addPart,
  canConnect,
  changeValve,
  connect,
  dragSegment,
  linePoints,
  moveItems,
  newId,
  previewRoute,
  splitLine,
  squareBends,
} from '../scheme/ops.ts';
import { bodyOf, endPlace, isPortEnd, type PlacedPort, partBox, portsOf, sameEnd, valveOf } from '../scheme/parts.ts';
import { partsOutside, stampBox } from '../scheme/scheme.ts';
import type { Figure, LineEnd, PlacedPart, Scheme } from '../scheme/types.ts';
import { ActuatorMenu, halfWidth } from './ActuatorMenu.tsx';
import { addPicture } from './files.ts';
import { figureBox, hitFigure, hitLine, hitName, hitNode, hitPart, hitPort, overlaps } from './hit.ts';
import { Items } from './Items.tsx';
import { usePrefs } from './prefs.ts';
import {
  change,
  MAX_ZOOM,
  MIN_ZOOM,
  preview,
  REAL_SCALE,
  say,
  select,
  setDialog,
  settle,
  setView,
  useEditor,
  type View,
} from './store.ts';
import { useLang, useT } from './t.ts';

/** Where a line starts or ends: a port, a point, or a place on another line that becomes a point */
interface OnLine {
  readonly line: string;
  readonly at: Point;
}
type Anchor = LineEnd | OnLine;

interface Wire {
  readonly from: Anchor;
  readonly bends: readonly Point[];
  readonly to: Point;
  readonly target?: Anchor | undefined;
}

type Drag =
  | { readonly kind: 'pan'; readonly x: number; readonly y: number; readonly view: View }
  | {
      readonly kind: 'move';
      readonly from: Scheme;
      readonly start: Point;
      readonly ids: ReadonlySet<string>;
      readonly click: string | null;
    }
  | { readonly kind: 'name'; readonly from: Scheme; readonly part: string; readonly shift: Point }
  | {
      readonly kind: 'segment';
      readonly from: Scheme;
      readonly line: string;
      readonly points: readonly Point[];
      readonly index: number;
    }
  | { readonly kind: 'select'; readonly start: Point; readonly keep: readonly string[] }
  | { readonly kind: 'shape'; readonly shape: 'rect' | 'ellipse'; readonly start: Point }
  | { readonly kind: 'resize'; readonly from: Scheme; readonly id: string }
  | { readonly kind: 'wire'; readonly x: number; readonly y: number };

/** The mouse on its way from a valve to the settings button keeps the button in place */
const overHandles = (scheme: Scheme, p: Point): PlacedPart | undefined =>
  scheme.parts.find((part) => {
    const b = partBox(part);
    return valveOf(part) !== undefined && p.x > b.x1 - 6 && p.x < b.x1 + 5 && p.y > b.y0 - 9 && p.y < b.y0;
  });

const isLineAnchor = (a: Anchor): a is OnLine => 'line' in a;

const mediumOf = (scheme: Scheme, a: Anchor): Medium | undefined =>
  isLineAnchor(a) ? scheme.lines.find((l) => l.id === a.line)?.medium : endPlace(scheme, a)?.medium;

const placeOf = (scheme: Scheme, a: Anchor): Point | undefined => (isLineAnchor(a) ? a.at : endPlace(scheme, a)?.at);

const clampZoom = (scale: number): number =>
  Math.min(MAX_ZOOM * REAL_SCALE, Math.max(MIN_ZOOM * REAL_SCALE * 0.4, scale));

export const zoomBy = (factor: number, centre?: Point): void => {
  const { view } = useEditor.getState();
  const svg = document.querySelector<SVGSVGElement>('.sheet');
  const c = centre ?? { x: (svg?.clientWidth ?? 800) / 2, y: (svg?.clientHeight ?? 600) / 2 };
  const scale = clampZoom(view.scale * factor);
  const k = scale / view.scale;
  setView({ scale, x: c.x - (c.x - view.x) * k, y: c.y - (c.y - view.y) * k });
};

export const Sheet = () => {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const touches = useRef(new Map<number, Point>());
  const space = useRef(false);
  const placeStart = useRef<Point | null>(null);

  const scheme = useEditor((s) => s.scheme);
  const view = useEditor((s) => s.view);
  const selection = useEditor((s) => s.selection);
  const tool = useEditor((s) => s.tool);
  const editing = useEditor((s) => s.editing);
  const placing = useEditor((s) => s.placing);
  const fit = useEditor((s) => s.fit);
  const prefs = usePrefs();
  const lang = useLang();
  const t = useT();

  const [mouse, setMouse] = useState<Point | null>(null);
  const [wire, setWire] = useState<Wire | null>(null);
  const [frame, setFrame] = useState<Box | null>(null);
  const [ghost, setGhost] = useState<Point | null>(null);
  const [panning, setPanning] = useState(false);
  const [writing, setWriting] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ part: string; side: 'left' | 'right'; x: number; y: number } | null>(null);

  const step = prefs.snap ? GRID_MM : 0;
  const near = Math.max(1.3, 9 / view.scale);
  const connecting = tool === 'tube' || tool === 'wire';
  const allowed: readonly Medium[] =
    tool === 'wire' ? ['electric'] : tool === 'tube' ? ['air', 'oil'] : ['air', 'oil', 'electric'];

  // ---- size of the window -------------------------------------------------
  const fitted = useRef(-1);
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const run = (): void => {
      if (fitted.current === fit || element.clientWidth < 50) return;
      fitted.current = fit;
      const { sheet } = useEditor.getState().scheme;
      const pad = element.clientWidth < 700 ? 10 : 28;
      const scale = clampZoom(
        Math.min((element.clientWidth - 2 * pad) / sheet.widthMm, (element.clientHeight - 2 * pad) / sheet.heightMm),
      );
      setView({
        scale,
        x: (element.clientWidth - sheet.widthMm * scale) / 2,
        y: (element.clientHeight - sheet.heightMm * scale) / 2,
      });
    };
    run();
    const observer = new ResizeObserver(run);
    observer.observe(element);
    return () => observer.disconnect();
  }, [fit]);

  const toSheet = useCallback((clientX: number, clientY: number): Point => {
    const r = svg.current?.getBoundingClientRect();
    const v = useEditor.getState().view;
    return { x: (clientX - (r?.left ?? 0) - v.x) / v.scale, y: (clientY - (r?.top ?? 0) - v.y) / v.scale };
  }, []);

  // ---- wheel, trackpad, space bar -----------------------------------------
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      const r = element.getBoundingClientRect();
      const v = useEditor.getState().view;
      // two fingers on a trackpad move the sheet, a mouse wheel or a pinch zooms
      const trackpad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40);
      if (trackpad) setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
      else zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    const key = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement;
      if (e.code !== 'Space' || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName)) return;
      e.preventDefault();
      space.current = e.type === 'keydown';
      setPanning(space.current);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    return () => {
      element.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
    };
  }, []);

  // Esc and a change of the tool drop an unfinished line
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on every change of these values
  useEffect(() => {
    setWire(null);
    setMenu(null);
  }, [tool, editing, selection.length === 0 && tool]);
  useEffect(() => {
    const onEscape = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      setWire(null);
      setMenu(null);
      if (drag.current && 'from' in drag.current) useEditor.setState({ scheme: drag.current.from });
      drag.current = null;
      setFrame(null);
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, []);

  // ---- part from the library ----------------------------------------------
  useEffect(() => {
    if (!placing) {
      setGhost(null);
      placeStart.current = null;
      return;
    }
    const over = (e: PointerEvent): Point | null => {
      const r = svg.current?.getBoundingClientRect();
      if (!r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return null;
      const p = toSheet(e.clientX, e.clientY);
      const s = usePrefs.getState().snap ? GRID_MM : 0;
      return { x: snap(p.x, s), y: snap(p.y, s) };
    };
    const move = (e: PointerEvent): void => {
      placeStart.current ??= { x: e.clientX, y: e.clientY };
      setGhost(over(e));
    };
    const up = (e: PointerEvent): void => {
      const at = over(e);
      const start = placeStart.current;
      if (at) {
        let id = '';
        change((s) => {
          id = addPart(s, placing, at);
        });
        select([id]);
        if (!e.shiftKey) useEditor.setState({ placing: null, tool: 'select' });
      } else if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 24) {
        useEditor.setState({ placing: null });
      }
      placeStart.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [placing, toSheet]);

  // ---- connecting ---------------------------------------------------------
  const findAnchor = (p: Point, from?: Anchor): Anchor | undefined => {
    const medium = from && mediumOf(scheme, from);
    const port = hitPort(scheme, p, near * 1.3, medium ? undefined : allowed);
    if (port) return { part: port.part, port: port.id };
    const node = hitNode(scheme, p, near);
    if (node && (medium || allowed.includes(node.medium))) return { node: node.id };
    const line = hitLine(scheme, p, near);
    if (line && (medium || allowed.includes(line.line.medium))) {
      if (from && isLineAnchor(from) && from.line === line.line.id) return undefined;
      const at = { x: snap(line.at.x, step), y: snap(line.at.y, step) };
      const points = linePoints(scheme, line.line);
      const [a, b] = [points[line.index], points[line.index + 1]];
      // the point stays on the line even when the line is off the grid
      if (a && b)
        return { line: line.line.id, at: Math.abs(a.x - b.x) < 0.01 ? { x: a.x, y: at.y } : { x: at.x, y: a.y } };
    }
    return undefined;
  };

  const finishWire = (from: Anchor, to: Anchor, bends: readonly Point[]): void => {
    const [ma, mb] = [mediumOf(scheme, from), mediumOf(scheme, to)];
    setWire(null);
    if (ma !== mb) return say('cannotMix');
    if (!isLineAnchor(from) && !isLineAnchor(to)) {
      const can = canConnect(scheme, from, to);
      if (can === 'same') return;
      if (can === 'exists') return say('alreadyJoined');
    }
    change((s) => {
      const end = (a: Anchor): LineEnd => (isLineAnchor(a) ? { node: splitLine(s, a.line, a.at) } : a);
      const a = end(from);
      const b = end(to);
      return connect(s, a, b, bends) === 'ok';
    });
  };

  // ---- pointer ------------------------------------------------------------
  const down = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (placing) return;
    setMenu(null);
    (document.activeElement as HTMLElement | null)?.blur();
    const p = toSheet(e.clientX, e.clientY);
    moved.current = false;
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2) {
        if (drag.current && 'from' in drag.current) useEditor.setState({ scheme: drag.current.from });
        drag.current = null;
        setFrame(null);
        return;
      }
    }
    svg.current?.setPointerCapture(e.pointerId);
    const pan = (): void => {
      drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, view };
      setPanning(true);
    };
    if (e.button === 1 || space.current || !editing) return pan();
    if (e.button !== 0) return;

    if (wire) {
      // second click of a line, or a bend on the way
      const target = findAnchor(p, wire.from);
      if (target) finishWire(wire.from, target, wire.bends);
      else setWire({ ...wire, bends: [...wire.bends, { x: snap(p.x, step), y: snap(p.y, step) }], to: p });
      return;
    }
    if (tool === 'rect' || tool === 'ellipse') {
      drag.current = { kind: 'shape', shape: tool, start: { x: snap(p.x, step / 2), y: snap(p.y, step / 2) } };
      return;
    }
    if (tool === 'text') {
      const id = newId('f');
      change((s) => {
        s.figures.push({
          id,
          kind: 'text',
          x: snap(p.x, step),
          y: snap(p.y, step),
          w: 0,
          h: 0,
          stroke: '#17242B',
          lineMm: 0.35,
          fill: '',
          below: false,
          text: '',
          sizeMm: 4,
          src: '',
        });
      });
      useEditor.setState({ tool: 'select', selection: [id] });
      setWriting(id);
      e.preventDefault();
      return;
    }
    const port = hitPort(scheme, p, near, allowed);
    if (port || connecting) {
      const from: Anchor | undefined = port ? { part: port.part, port: port.id } : findAnchor(p);
      if (from) {
        setWire({ from, bends: [], to: p });
        drag.current = { kind: 'wire', x: e.clientX, y: e.clientY };
      }
      return;
    }
    const corner =
      selection.length === 1 ? scheme.figures.find((f) => f.id === selection[0] && f.kind !== 'text') : undefined;
    if (corner && Math.hypot(corner.x + corner.w - p.x, corner.y + corner.h - p.y) < near * 1.4) {
      drag.current = { kind: 'resize', from: scheme, id: corner.id };
      return;
    }
    const named = prefs.partNames ? hitName(scheme, p) : undefined;
    if (named) {
      const at = namePlace(scheme, named);
      select([named.id]);
      drag.current = { kind: 'name', from: scheme, part: named.id, shift: { x: at.x - p.x, y: at.y - p.y } };
      return;
    }
    const node = hitNode(scheme, p, near);
    const line = node ? undefined : hitLine(scheme, p, near * 0.7);
    if (line) {
      select(e.shiftKey ? [...new Set([...selection, line.line.id])] : [line.line.id]);
      drag.current = {
        kind: 'segment',
        from: scheme,
        line: line.line.id,
        points: linePoints(scheme, line.line),
        index: line.index,
      };
      return;
    }
    const item = node ?? hitPart(scheme, p) ?? hitFigure(scheme, p, near * 0.6);
    if (item) {
      const has = selection.includes(item.id);
      const ids = e.shiftKey
        ? has
          ? selection.filter((i) => i !== item.id)
          : [...selection, item.id]
        : has
          ? selection
          : [item.id];
      select(ids);
      if (ids.includes(item.id)) {
        drag.current = {
          kind: 'move',
          from: scheme,
          start: p,
          ids: new Set(ids),
          click: has && !e.shiftKey ? item.id : null,
        };
      }
      return;
    }
    if (e.pointerType === 'touch') return pan();
    if (!e.shiftKey) select([]);
    drag.current = { kind: 'select', start: p, keep: e.shiftKey ? selection : [] };
  };

  const move = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (placing) return;
    const p = toSheet(e.clientX, e.clientY);
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      const before = [...touches.current.values()];
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = [...touches.current.values()];
      const [a0, b0] = before;
      const [a1, b1] = after;
      if (a0 && b0 && a1 && b1) {
        const r = svg.current?.getBoundingClientRect();
        const middle = (u: Point, v: Point): Point => ({
          x: (u.x + v.x) / 2 - (r?.left ?? 0),
          y: (u.y + v.y) / 2 - (r?.top ?? 0),
        });
        const [m0, m1] = [middle(a0, b0), middle(a1, b1)];
        const v = useEditor.getState().view;
        setView({ ...v, x: v.x + m1.x - m0.x, y: v.y + m1.y - m0.y });
        zoomBy(Math.hypot(a1.x - b1.x, a1.y - b1.y) / Math.max(1, Math.hypot(a0.x - b0.x, a0.y - b0.y)), m1);
        return;
      }
    }
    if (e.pointerType !== 'touch') setMouse(p);
    const d = drag.current;
    if (wire) {
      if (d?.kind === 'wire' && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) moved.current = true;
      setWire({ ...wire, to: { x: snap(p.x, step), y: snap(p.y, step) }, target: findAnchor(p, wire.from) });
      return;
    }
    if (!d) return;
    switch (d.kind) {
      case 'pan':
        setView({ ...d.view, x: d.view.x + e.clientX - d.x, y: d.view.y + e.clientY - d.y });
        break;
      case 'move': {
        const dx = snap(p.x - d.start.x, step);
        const dy = snap(p.y - d.start.y, step);
        if (dx !== 0 || dy !== 0 || moved.current) {
          moved.current = true;
          preview(d.from, (s) => moveItems(s, d.ids, dx, dy));
        }
        break;
      }
      case 'name':
        moved.current = true;
        preview(d.from, (s) => {
          const part = s.parts.find((q) => q.id === d.part);
          if (part) part.labelAt = { x: round(p.x + d.shift.x - part.x), y: round(p.y + d.shift.y - part.y) };
        });
        break;
      case 'segment':
        moved.current = true;
        preview(d.from, (s) => dragSegment(s, d.line, d.points, d.index, p, step));
        break;
      case 'select': {
        moved.current = true;
        const box = boxOf([d.start, p]);
        setFrame(box);
        const inFrame = [
          ...scheme.parts.filter((q) => overlaps(partBox(q), box)),
          ...scheme.figures.filter((f) => overlaps(figureBox(f), box)),
          ...scheme.lines.filter((l) => {
            const points = linePoints(scheme, l);
            const b = points.length > 0 ? boxOf(points) : undefined;
            return b && b.x0 >= box.x0 && b.x1 <= box.x1 && b.y0 >= box.y0 && b.y1 <= box.y1;
          }),
        ].map((q) => q.id);
        select([...new Set([...d.keep, ...inFrame])]);
        break;
      }
      case 'shape':
        setFrame(boxOf([d.start, { x: snap(p.x, step / 2), y: snap(p.y, step / 2) }]));
        break;
      case 'resize':
        moved.current = true;
        preview(d.from, (s) => {
          const f = s.figures.find((q) => q.id === d.id);
          const old = d.from.figures.find((q) => q.id === d.id);
          if (!f || !old) return;
          f.w = Math.max(2, snap(p.x - f.x, step / 2));
          // a picture keeps its proportions
          f.h = f.kind === 'image' ? round((f.w * old.h) / old.w) : Math.max(2, snap(p.y - f.y, step / 2));
        });
        break;
    }
  };

  const up = (e: ReactPointerEvent<SVGSVGElement>): void => {
    touches.current.delete(e.pointerId);
    const d = drag.current;
    drag.current = null;
    setPanning(space.current);
    if (!d) return;
    const p = toSheet(e.clientX, e.clientY);
    if (d.kind === 'wire' && wire) {
      const target = findAnchor(p, wire.from);
      const same = target && !isLineAnchor(target) && !isLineAnchor(wire.from) && sameEnd(target, wire.from);
      if (moved.current && !same) {
        if (target && prefs.connect !== 'click') finishWire(wire.from, target, []);
        else setWire(null);
      } else if (prefs.connect === 'hold') setWire(null);
      // otherwise it was a click: the line follows the mouse until the second click
      return;
    }
    if (d.kind === 'shape') {
      setFrame(null);
      if (frame && frame.x1 - frame.x0 > 1 && frame.y1 - frame.y0 > 1) {
        const id = newId('f');
        change((s) => {
          s.figures.push({
            id,
            kind: d.shape,
            x: frame.x0,
            y: frame.y0,
            w: frame.x1 - frame.x0,
            h: frame.y1 - frame.y0,
            stroke: '#17242B',
            lineMm: 0.35,
            fill: '',
            below: true,
            text: '',
            sizeMm: 4,
            src: '',
          });
        });
        useEditor.setState({ tool: 'select', selection: [id] });
      }
      return;
    }
    if (d.kind === 'select') setFrame(null);
    if ('from' in d && moved.current) settle(d.from);
    if (d.kind === 'move' && !moved.current && d.click) select([d.click]);
  };

  const twice = (e: ReactPointerEvent<SVGSVGElement> | React.MouseEvent): void => {
    if (!editing || wire) return;
    const p = toSheet(e.clientX, e.clientY);
    const part = hitName(scheme, p) ?? hitPart(scheme, p);
    if (part) {
      if (valveOf(part)) useEditor.setState({ valveOf: part.id });
      else document.querySelector<HTMLInputElement>('#part-name')?.select();
      return;
    }
    const figure = hitFigure(scheme, p, near);
    if (figure?.kind === 'text') return setWriting(figure.id);
    const stamp = stampBox(scheme);
    if (scheme.stamp.visible && p.x > stamp.x0 && p.x < stamp.x1 && p.y > stamp.y0 && p.y < stamp.y1)
      setDialog('stamp');
  };

  // ---- what to highlight --------------------------------------------------
  const free = editing && tool === 'select' && !wire && !placing && !drag.current;
  const hovered =
    editing && mouse && !placing && !panning ? hitPort(scheme, mouse, near, wire ? undefined : allowed) : undefined;
  const hoveredPart = free && mouse ? (hitPart(scheme, mouse, 2) ?? overHandles(scheme, mouse)) : undefined;
  const outside = useMemo(() => partsOutside(scheme), [scheme]);
  const wireMedium = wire ? mediumOf(scheme, wire.from) : undefined;
  const joined = useMemo(() => {
    const ends = new Set<string>();
    for (const l of scheme.lines) for (const end of [l.a, l.b]) if (isPortEnd(end)) ends.add(`${end.part}/${end.port}`);
    return ends;
  }, [scheme.lines]);

  const wirePath = (): string => {
    if (!wire) return '';
    const start = placeOf(scheme, wire.from);
    if (!start) return '';
    const good = wire.target && mediumOf(scheme, wire.target) === wireMedium ? wire.target : undefined;
    const end = good ? (placeOf(scheme, good) ?? wire.to) : wire.to;
    if (wire.bends.length > 0) return pathOf([start, ...squareBends(start, wire.bends, end), end]);
    if (isLineAnchor(wire.from)) return pathOf([start, ...squareBends(start, [], end), end]);
    const target = good && !isLineAnchor(good) ? good : undefined;
    return pathOf([start, ...previewRoute(scheme, wire.from, end, target), end]);
  };

  const cursor = panning
    ? 'grab'
    : placing || connecting || tool !== 'select' || hovered || wire
      ? 'crosshair'
      : 'default';
  const written = writing ? scheme.figures.find((f) => f.id === writing) : undefined;

  return (
    <div className="stage">
      <svg
        ref={svg}
        className="sheet"
        role="application"
        aria-label={t('sheet')}
        style={{ cursor }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => setMouse(null)}
        onDoubleClick={twice}
        onContextMenu={(e) => e.preventDefault()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
          if (file && editing) void addPicture(file, toSheet(e.clientX, e.clientY));
        }}
      >
        <defs>
          <pattern id="grid" width={GRID_MM} height={GRID_MM} patternUnits="userSpaceOnUse">
            <circle cx="0" cy="0" r="0.16" />
            <circle cx={GRID_MM} cy="0" r="0.16" />
            <circle cx="0" cy={GRID_MM} r="0.16" />
            <circle cx={GRID_MM} cy={GRID_MM} r="0.16" />
          </pattern>
        </defs>
        <g
          transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <rect className="paper" width={scheme.sheet.widthMm} height={scheme.sheet.heightMm} />
          {prefs.grid && view.scale > 1.6 && (
            <rect className="dots" width={scheme.sheet.widthMm} height={scheme.sheet.heightMm} fill="url(#grid)" />
          )}
          {scheme.figures
            .filter((f) => f.below)
            .map((f) => (
              <FigureView key={f.id} figure={f} selected={selection.includes(f.id)} hidden={writing === f.id} />
            ))}
          {scheme.stamp.visible && <Items items={frameItems(scheme, new Date())} />}
          {scheme.lines.map((l) => {
            const item = lineItem(scheme, l.id);
            return (
              item && <Items key={l.id} items={[item]} ink={selection.includes(l.id) ? 'var(--accent)' : undefined} />
            );
          })}
          {scheme.parts.map((p) => {
            const on = selection.includes(p.id);
            const bare = !p.name || !prefs.partNames;
            const ink = outside.has(p.id) ? 'var(--warn)' : on && bare ? 'var(--accent)' : undefined;
            return <Items key={p.id} items={partPaths(p)} ink={ink} />;
          })}
          {scheme.nodes.map((n) => (
            <circle
              key={n.id}
              cx={n.x}
              cy={n.y}
              r="0.8"
              fill={selection.includes(n.id) ? 'var(--accent)' : '#17242B'}
            />
          ))}
          {scheme.parts.map((p) => (
            <Items
              key={p.id}
              items={partTexts(scheme, p, { lang, names: prefs.partNames, portLabels: prefs.portNumbers })}
              ink={undefined}
            />
          ))}
          {prefs.partNames &&
            scheme.parts
              .filter((p) => p.name && selection.includes(p.id))
              .map((p) => {
                const at = namePlace(scheme, p);
                return (
                  <text
                    key={p.id}
                    className="chosen"
                    x={at.x}
                    y={at.y}
                    fontSize="3.4"
                    fontWeight="600"
                    textAnchor={at.anchor}
                  >
                    {p.name}
                  </text>
                );
              })}
          {scheme.figures
            .filter((f) => !f.below)
            .map((f) => (
              <FigureView key={f.id} figure={f} selected={selection.includes(f.id)} hidden={writing === f.id} />
            ))}

          {editing &&
            scheme.parts.flatMap((p) =>
              portsOf(p)
                .filter((q) => !joined.has(`${q.part}/${q.id}`))
                .map((q) => <circle key={`${q.part}/${q.id}`} className="port" cx={q.x} cy={q.y} r="0.45" />),
            )}
          {wire &&
            scheme.parts.flatMap((p) =>
              portsOf(p)
                .filter((q) => q.medium === wireMedium)
                .map((q) => <circle key={`${q.part}/${q.id}`} className="port open" cx={q.x} cy={q.y} r="0.9" />),
            )}
          {wire && <path className="wire" d={wirePath()} />}
          {wire?.target && isLineAnchor(wire.target) && (
            <circle className="spot" cx={wire.target.at.x} cy={wire.target.at.y} r="0.9" />
          )}
          {hovered && (
            <PortGlow port={hovered} scheme={scheme} bad={wireMedium !== undefined && hovered.medium !== wireMedium} />
          )}
          {free && hoveredPart && !hovered && (
            <ValveHandles
              part={hoveredPart}
              mouse={mouse}
              onAdd={(side) => {
                const spec = valveOf(hoveredPart);
                if (!spec) return;
                const x = ((side === 'left') !== hoveredPart.mirrored ? -1 : 1) * halfWidth(spec);
                const p = transformPoint(
                  { x: Math.abs(x) * (side === 'left' ? -1 : 1), y: 0 },
                  hoveredPart.rotation,
                  hoveredPart.mirrored,
                );
                setMenu({
                  part: hoveredPart.id,
                  side,
                  x: view.x + (hoveredPart.x + p.x) * view.scale,
                  y: view.y + (hoveredPart.y + p.y) * view.scale,
                });
              }}
            />
          )}
          {frame &&
            (drag.current?.kind === 'shape' ? (
              drag.current.shape === 'rect' ? (
                <rect
                  className="drawing"
                  x={frame.x0}
                  y={frame.y0}
                  width={frame.x1 - frame.x0}
                  height={frame.y1 - frame.y0}
                />
              ) : (
                <ellipse
                  className="drawing"
                  cx={(frame.x0 + frame.x1) / 2}
                  cy={(frame.y0 + frame.y1) / 2}
                  rx={(frame.x1 - frame.x0) / 2}
                  ry={(frame.y1 - frame.y0) / 2}
                />
              )
            ) : (
              <rect
                className="marquee"
                x={frame.x0}
                y={frame.y0}
                width={frame.x1 - frame.x0}
                height={frame.y1 - frame.y0}
              />
            ))}
          {placing && ghost && (
            <g opacity="0.55">
              <Items
                items={partPaths({
                  id: '',
                  type: placing,
                  x: ghost.x,
                  y: ghost.y,
                  rotation: 0,
                  mirrored: false,
                  name: '',
                  fields: {},
                })}
                ink="var(--accent)"
              />
            </g>
          )}
        </g>
      </svg>
      {written && (
        <textarea
          className="writer"
          // biome-ignore lint/a11y/noAutofocus: the text was just placed by a click
          autoFocus
          aria-label={t('textHere')}
          defaultValue={written.text}
          rows={Math.max(1, written.text.split('\n').length)}
          style={{
            left: view.x + written.x * view.scale,
            top: view.y + written.y * view.scale,
            fontSize: written.sizeMm * view.scale,
            color: written.stroke,
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const text = e.currentTarget.value.trimEnd();
            setWriting(null);
            change((s) => {
              if (!text) s.figures = s.figures.filter((f) => f.id !== written.id);
              else {
                const f = s.figures.find((q) => q.id === written.id);
                if (f) f.text = text;
              }
            });
          }}
        />
      )}
      {menu && (
        <ActuatorMenu
          x={menu.x}
          y={menu.y}
          oil={scheme.domain === 'hydraulic'}
          onPick={(kinds: readonly Actuator[]) => {
            const part = scheme.parts.find((q) => q.id === menu.part);
            const spec = part && valveOf(part);
            if (spec) change((s) => changeValve(s, menu.part, { ...spec, [menu.side]: kinds }));
            setMenu(null);
          }}
        />
      )}
      {outside.size > 0 && <p className="outside">{t('outside', outside.size)}</p>}
    </div>
  );
};

const FigureView = ({
  figure,
  selected,
  hidden,
}: {
  readonly figure: Figure;
  readonly selected: boolean;
  readonly hidden: boolean;
}) => {
  if (hidden) return null;
  const b = figureBox(figure);
  return (
    <>
      <Items items={figureItems(figure)} />
      {selected && (
        <>
          <rect className="around" x={b.x0 - 0.8} y={b.y0 - 0.8} width={b.x1 - b.x0 + 1.6} height={b.y1 - b.y0 + 1.6} />
          {figure.kind !== 'text' && <circle className="handle" cx={b.x1} cy={b.y1} r="1.1" />}
        </>
      )}
    </>
  );
};

/** The port under the mouse and the way through the valve behind it */
const PortGlow = ({
  port,
  scheme,
  bad,
}: {
  readonly port: PlacedPort;
  readonly scheme: Scheme;
  readonly bad: boolean;
}) => {
  const part = scheme.parts.find((p) => p.id === port.part);
  const flows = part ? (bodyOf(part)?.flows.filter((f) => f.ports.includes(port.id)) ?? []) : [];
  const joined = new Set(flows.flatMap((f) => f.ports));
  return (
    <>
      {part && flows.length > 0 && (
        <g transform={`matrix(${partMatrix(part).join(' ')})`}>
          {flows.map((f) => (
            <path key={f.d} className="flow" d={f.d} strokeWidth={0.7 / UNIT_MM} />
          ))}
        </g>
      )}
      {part &&
        portsOf(part)
          .filter((p) => joined.has(p.id) && p.id !== port.id)
          .map((p) => <circle key={p.id} className="spot" cx={p.x} cy={p.y} r="0.8" />)}
      <circle className={bad ? 'glow bad' : 'glow'} cx={port.x} cy={port.y} r="1.15" />
    </>
  );
};

/** Small "+" on an empty edge of a valve and the button that opens all its settings */
const ValveHandles = ({
  part,
  mouse,
  onAdd,
}: {
  readonly part: PlacedPart;
  readonly mouse: Point | null;
  readonly onAdd: (side: 'left' | 'right') => void;
}) => {
  const t = useT();
  const spec = valveOf(part);
  if (!spec || !mouse) return null;
  const half = halfWidth(spec);
  const at = (x: number, y: number): Point => {
    const p = transformPoint({ x, y }, part.rotation, part.mirrored);
    return { x: part.x + p.x, y: part.y + p.y };
  };
  const box = partBox(part);
  // above the name, so that it does not cover it
  const button = { x: box.x1 + 1, y: box.y0 - 5.4 };
  return (
    <>
      {(['left', 'right'] as const)
        .filter((side) => spec[side].length === 0)
        .map((side) => {
          const x = side === 'left' ? -half : half;
          const c = at(x, 0);
          if (Math.hypot(c.x - mouse.x, c.y - mouse.y) > 5.5) return null;
          return (
            // biome-ignore lint/a11y/useSemanticElements: a button element cannot live inside SVG
            <g
              key={side}
              className="plus"
              role="button"
              tabIndex={-1}
              aria-label={t('addControl')}
              onPointerDown={(e) => {
                e.stopPropagation();
                onAdd(side);
              }}
            >
              <path d={pathOf([at(x, -5), at(x, 5)])} />
              <circle cx={c.x} cy={c.y} r="1.7" />
              <path className="cross" d={`M${c.x - 0.8} ${c.y}h1.6M${c.x} ${c.y - 0.8}v1.6`} />
              <circle className="area" cx={c.x} cy={c.y} r="2.6" />
            </g>
          );
        })}
      {/* biome-ignore lint/a11y/useSemanticElements: a button element cannot live inside SVG */}
      <g
        className="tune"
        role="button"
        tabIndex={-1}
        aria-label={t('setUpValve')}
        transform={`translate(${button.x - 2.6} ${button.y - 2.6})`}
        onPointerDown={(e) => {
          e.stopPropagation();
          useEditor.setState({ valveOf: part.id, selection: [part.id] });
        }}
      >
        <rect width="5.2" height="5.2" rx="1.1" />
        <path d="M1.1 1.9h1.6M3.7 1.9h.5M1.1 3.3h.5M2.6 3.3h1.6M3.2 1.3v1.2M2.1 2.7v1.2" />
      </g>
    </>
  );
};
