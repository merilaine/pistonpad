import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { isWireMark, WIRE_MARK } from '../../catalog/links.ts';
import { isModule } from '../../catalog/module.ts';
import type { Medium } from '../../catalog/types.ts';
import { withGroups } from '../../circuit/arrange.ts';
import { commentItems } from '../../circuit/comments.ts';
import { addArrow, type Start } from '../../circuit/continue.ts';
import { frameItems, lineItems, partPaths, pathOf } from '../../circuit/draw.ts';
import {
  addPart,
  canConnect,
  changeValve,
  connect,
  copyItems,
  dragSegment,
  linePoints,
  moveItems,
  newId,
  previewRoute,
  splitLine,
  squareBends,
} from '../../circuit/edit.ts';
import { coilTexts, markItems, marksOf, partTexts, strokeAt, textScale } from '../../circuit/labels.ts';
import { isCylinder, joinCylinder } from '../../circuit/links.ts';
import { holdMark } from '../../circuit/marks.ts';
import { endPlace, isPortEnd, partBox, portsOf, sameEnd, valveOf } from '../../circuit/parts.ts';
import { pathItems } from '../../circuit/paths.ts';
import { onSheet, partsOutside, sheetOfId, stampBox } from '../../circuit/sheet.ts';
import { FONT_FAMILIES, weightOf } from '../../circuit/textFigure.ts';
import type { Circuit, LineEnd, PlacedPart } from '../../circuit/types.ts';
import { wireUnder } from '../../circuit/wires.ts';
import { type Box, boxOf, type Point, round, snap, transformPoint } from '../../geometry.ts';
import { CommentSigns } from '../comments/CommentSigns.tsx';
import { signsOf } from '../comments/signs.ts';
import { Items } from '../common/Items.tsx';
import {
  change,
  openProgram,
  PASTED,
  preview,
  say,
  select,
  setDialog,
  settle,
  setView,
  useEditor,
  type View,
} from '../state/editor.ts';
import { addPicture, insertFile } from '../state/files.ts';
import { ownPlacing, placeOwn, shiftTo } from '../state/ownParts.ts';
import { usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';
import { newText } from '../state/texts.ts';
import { ActuatorMenu } from './ActuatorMenu.tsx';
import { ContextMenu, type ContextTarget } from './ContextMenu.tsx';
import { FigureView } from './FigureView.tsx';
import {
  figureBox,
  hitComment,
  hitFigure,
  hitLine,
  hitMark,
  hitName,
  hitNode,
  hitPart,
  hitPort,
  hitWireMark,
  overlaps,
  wireMarkBox,
} from './hit.ts';
import { Jumps } from './Jumps.tsx';
import { MarkHandle } from './MarkHandle.tsx';
import { NameWriter } from './NameWriter.tsx';
import { Paper } from './Paper.tsx';
import { PortGlow } from './PortGlow.tsx';
import type { Avoid } from './useInside.ts';
import { edgeOf, overHandles, ValveHandles } from './ValveHandles.tsx';
import { useSheetView, zoomBy } from './view.ts';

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

/** Puts the mark of a wire on the wire under the mouse and says what is missing for it to tell something */
const markWire = (at: Point): void => {
  const wire = wireUnder(useEditor.getState().circuit, at, 4);
  if (!wire) return say('markWhere');
  change((s) => {
    addPart(s, WIRE_MARK, wire.at);
  });
  if (!wire.line.colour && !wire.line.areaMm2) say('markEmpty');
};

type Drag =
  | { readonly kind: 'pan'; readonly x: number; readonly y: number; readonly view: View }
  | {
      readonly kind: 'comment';
      readonly from: Circuit;
      readonly part: string;
      readonly start: Point;
      readonly at: Point;
    }
  | {
      readonly kind: 'move';
      readonly from: Circuit;
      readonly start: Point;
      readonly ids: ReadonlySet<string>;
      readonly click: string | null;
    }
  | {
      readonly kind: 'segment';
      readonly from: Circuit;
      readonly line: string;
      readonly points: readonly Point[];
      readonly index: number;
    }
  | { readonly kind: 'select'; readonly start: Point; readonly keep: readonly string[] }
  | { readonly kind: 'shape'; readonly shape: 'rect' | 'ellipse'; readonly start: Point }
  | { readonly kind: 'resize'; readonly from: Circuit; readonly id: string }
  | { readonly kind: 'mark'; readonly from: Circuit; readonly cylinder: PlacedPart; readonly ids: readonly string[] }
  | { readonly kind: 'wire'; readonly x: number; readonly y: number };

const isLineAnchor = (a: Anchor): a is OnLine => 'line' in a;

const mediumOf = (circuit: Circuit, a: Anchor): Medium | undefined =>
  isLineAnchor(a) ? circuit.lines.find((l) => l.id === a.line)?.medium : endPlace(circuit, a)?.medium;

const placeOf = (circuit: Circuit, a: Anchor): Point | undefined => (isLineAnchor(a) ? a.at : endPlace(circuit, a)?.at);

export const Sheet = () => {
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const touches = useRef(new Map<number, Point>());
  const placeStart = useRef<Point | null>(null);
  /** Last place of the mouse over the sheet, in the window. A finger leaves none */
  const lastMouse = useRef<Point | null>(null);
  /** When the last part was put down */
  const placedAt = useRef({ part: '', timeMs: 0 });

  const circuit = useEditor((s) => s.circuit);
  const page = useEditor((s) => s.page);
  /** Only what is on the sheet that is open. Names and links need the whole circuit */
  const sheet = useMemo(() => sheetOfId(circuit, page), [circuit, page]);
  const here = useMemo(() => onSheet(circuit, sheet.id), [circuit, sheet.id]);
  const view = useEditor((s) => s.view);
  const selection = useEditor((s) => s.selection);
  const lit = useEditor((s) => s.circuit.parts.find((p) => p.id === s.shown));
  const tool = useEditor((s) => s.tool);
  const editing = useEditor((s) => s.editing);
  const placing = useEditor((s) => s.placing);
  const prefs = usePrefs();
  const lang = useLang();
  const t = useT();

  const [mouse, setMouse] = useState<Point | null>(null);
  const [wire, setWire] = useState<Wire | null>(null);
  const [frame, setFrame] = useState<Box | null>(null);
  /** Position of the mark that is being dragged */
  const [ghost, setGhost] = useState<Point | null>(null);
  const [context, setContext] = useState<{ x: number; y: number; on: ContextTarget; from?: Start | undefined } | null>(
    null,
  );
  const [writing, setWriting] = useState<string | null>(null);
  const [menu, setMenu] = useState<{
    part: string;
    side: 'left' | 'right';
    x: number;
    y: number;
    avoid: Avoid;
  } | null>(null);

  // lines between selected parts are shown as selected too: they are copied together
  const chosen = useMemo(() => {
    const ids = new Set(selection);
    if (selection.length > 1) {
      const clip = copyItems(circuit, ids);
      for (const item of [...clip.lines, ...clip.nodes]) ids.add(item.id);
    }
    return ids;
  }, [circuit, selection]);
  /** Several things are chosen and there is something among them that can be moved */
  const isMany = selection.length > 1 && [...circuit.parts, ...circuit.figures].some((i) => chosen.has(i.id));

  const { svg, toSheet, pointOver, space, panning, setPanning } = useSheetView();

  const step = prefs.snap ? prefs.gridMm : 0;
  const near = Math.max(1.3, 9 / view.scale);
  const connecting = tool === 'tube' || tool === 'wire';
  const allowed: readonly Medium[] =
    tool === 'wire' ? ['electric'] : tool === 'tube' ? ['air', 'oil'] : ['air', 'oil', 'electric'];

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
      setContext(null);
      if (drag.current && 'from' in drag.current) useEditor.setState({ circuit: drag.current.from });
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
    const over = (e: Pick<PointerEvent, 'clientX' | 'clientY'>): Point | null => {
      const p = pointOver(e.clientX, e.clientY);
      if (!p) return null;
      const s = usePrefs.getState().snap ? usePrefs.getState().gridMm : 0;
      return { x: snap(p.x, s), y: snap(p.y, s) };
    };
    const move = (e: PointerEvent): void => {
      placeStart.current ??= { x: e.clientX, y: e.clientY };
      const at = over(e);
      if (at && e.pointerType !== 'touch') lastMouse.current = { x: e.clientX, y: e.clientY };
      // a mark jumps to the wire it will stand on
      const wire = at && isWireMark(placing) ? wireUnder(useEditor.getState().circuit, at, 4) : undefined;
      setGhost(wire?.at ?? at);
    };
    // copied things hang on the mouse at once, before it moves
    if (placing === PASTED) {
      if (lastMouse.current) setGhost(over({ clientX: lastMouse.current.x, clientY: lastMouse.current.y }));
      else say('pasteWhere');
    }
    const up = (e: PointerEvent): void => {
      // the wheel button and the space bar move the sheet, the right button puts nothing down
      if (e.button !== 0 || space.current) return;
      const at = over(e);
      const start = placeStart.current;
      if (useEditor.getState().tool === 'mark') {
        if (at) markWire({ x: at.x, y: at.y });
      } else if (at) {
        const own = ownPlacing(placing);
        if (own) placeOwn(own, at);
        else {
          let id = '';
          change((s) => {
            // the mark of a wire lies right on it
            const wire = isWireMark(placing) ? wireUnder(s as Circuit, at, 4) : undefined;
            id = addPart(s, placing, wire?.at ?? at);
            const { placingFor, placingName } = useEditor.getState();
            if (placingFor) joinCylinder(s, id, placingFor);
            const part = s.parts.find((p) => p.id === id);
            if (part && placingName) part.name = placingName;
          });
          placedAt.current = { part: id, timeMs: e.timeStamp };
          select([id]);
          useEditor.setState({ placingName: null });
        }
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
  }, [placing, pointOver, space]);

  // ---- connecting ---------------------------------------------------------
  const findAnchor = (p: Point, from?: Anchor): Anchor | undefined => {
    const medium = from && mediumOf(circuit, from);
    const port = hitPort(circuit, p, near * 1.3, medium ? undefined : allowed);
    if (port) return { part: port.part, port: port.id };
    const node = hitNode(circuit, p, near);
    if (node && (medium || allowed.includes(node.medium))) return { node: node.id };
    const line = hitLine(circuit, p, near);
    if (line && (medium || allowed.includes(line.line.medium))) {
      if (from && isLineAnchor(from) && from.line === line.line.id) return undefined;
      const at = { x: snap(line.at.x, step), y: snap(line.at.y, step) };
      const points = linePoints(circuit, line.line);
      const [a, b] = [points[line.index], points[line.index + 1]];
      // the point stays on the line even when the line is off the grid
      if (a && b)
        return { line: line.line.id, at: Math.abs(a.x - b.x) < 0.01 ? { x: a.x, y: at.y } : { x: at.x, y: a.y } };
    }
    return undefined;
  };

  /** What a line to another sheet can start at: a line, a port, or a part that has only one */
  const startAt = (p: Point): Start | undefined => {
    const part = hitPart(circuit, p);
    const [port, second] = part ? portsOf(part) : [];
    return port && !second ? { part: port.part, port: port.id } : findAnchor(p);
  };

  const finishWire = (from: Anchor, to: Anchor, bends: readonly Point[]): void => {
    const [ma, mb] = [mediumOf(circuit, from), mediumOf(circuit, to)];
    setWire(null);
    if (ma !== mb) return say('cannotMix');
    if (!isLineAnchor(from) && !isLineAnchor(to)) {
      const can = canConnect(circuit, from, to);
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
  const toggled = (id: string): readonly string[] =>
    selection.includes(id) ? selection.filter((i) => i !== id) : [...selection, id];

  /** Mark of a wire under the mouse: its text is as good as its stroke, and it goes before the wire it lies on */
  const wireMarkAt = (p: Point): PlacedPart | undefined =>
    hitWireMark(circuit, p, near * 0.5, prefs.partNames ? lang : undefined);

  const commentAt = (p: Point): PlacedPart | undefined => hitComment(here.parts, p, (part) => textScale(circuit, part));

  /** What is under the mouse when it belongs to several chosen things: all of them are dragged by it, a wire or a name too */
  const heldBy = (p: Point): string | undefined => {
    if (tool !== 'select' || !isMany) return undefined;
    const mark = prefs.partNames ? hitMark(circuit, p, 1.2) : undefined;
    const named = prefs.partNames ? hitName(circuit, p) : undefined;
    const found =
      wireMarkAt(p) ??
      hitPart(circuit, p) ??
      named ??
      mark?.cylinder ??
      hitNode(circuit, p, near) ??
      hitLine(circuit, p, near)?.line;
    const id = (found ?? hitFigure(circuit, p, near * 0.6))?.id;
    return id && chosen.has(id) ? id : undefined;
  };

  const down = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (placing) {
      if (e.button !== 1 && !space.current) return;
      drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, view };
      return setPanning(true);
    }
    setMenu(null);
    setContext(null);
    (document.activeElement as HTMLElement | null)?.blur();
    const p = toSheet(e.clientX, e.clientY);
    moved.current = false;
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2) {
        if (drag.current && 'from' in drag.current) useEditor.setState({ circuit: drag.current.from });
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
    if (tool === 'link') {
      const from = startAt(p);
      if (!from) {
        if (hitPart(circuit, p)) return say('linkWhere');
        let id = '';
        change((s) => {
          id = addArrow(s, { x: snap(p.x, step), y: snap(p.y, step) });
        });
        return useEditor.setState({ tool: 'select', selection: [id] });
      }
      const r = svg.current?.getBoundingClientRect();
      return setContext({ x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0), on: 'continue', from });
    }
    if (tool === 'rect' || tool === 'ellipse') {
      drag.current = { kind: 'shape', shape: tool, start: { x: snap(p.x, step / 2), y: snap(p.y, step / 2) } };
      return;
    }
    if (tool === 'text') {
      const id = newId('f');
      change((s) => {
        s.figures.push(newText(id, snap(p.x, step), snap(p.y, step)));
      });
      useEditor.setState({ tool: 'select', selection: [id] });
      setWriting(id);
      e.preventDefault();
      return;
    }
    const held = e.shiftKey || e.altKey ? undefined : heldBy(p);
    if (held) {
      drag.current = { kind: 'move', from: circuit, start: p, ids: new Set(selection), click: held };
      return;
    }
    const port = hitPort(circuit, p, near, allowed);
    if (port || connecting) {
      const from: Anchor | undefined = port ? { part: port.part, port: port.id } : findAnchor(p);
      if (from) {
        setWire({ from, bends: [], to: p });
        drag.current = { kind: 'wire', x: e.clientX, y: e.clientY };
      }
      return;
    }
    const corner =
      selection.length === 1 ? circuit.figures.find((f) => f.id === selection[0] && f.kind !== 'text') : undefined;
    if (corner && Math.hypot(corner.x + corner.w - p.x, corner.y + corner.h - p.y) < near * 1.4) {
      drag.current = { kind: 'resize', from: circuit, id: corner.id };
      return;
    }
    // a comment is dragged to where it reads well, its part stays
    const written = commentAt(p);
    if (written?.comment?.at) {
      select([written.id]);
      drag.current = { kind: 'comment', from: circuit, part: written.id, start: p, at: written.comment.at };
      return;
    }
    // the mark of a limit switch is dragged along the stroke
    const found = prefs.partNames ? hitMark(circuit, p, 1.2) : undefined;
    if (found) {
      select(found.mark.ids);
      drag.current = { kind: 'mark', from: circuit, cylinder: found.cylinder, ids: found.mark.ids };
      return;
    }
    const wireMark = wireMarkAt(p);
    // a name only selects its part, it cannot be dragged away from it
    const named = prefs.partNames && !wireMark ? hitName(circuit, p) : undefined;
    if (named) return select(e.shiftKey ? toggled(named.id) : [named.id]);
    const node = wireMark ? undefined : hitNode(circuit, p, near);
    const line = node || wireMark ? undefined : hitLine(circuit, p, near * 0.7);
    if (line) {
      select(e.shiftKey ? [...new Set([...selection, line.line.id])] : [line.line.id]);
      drag.current = {
        kind: 'segment',
        from: circuit,
        line: line.line.id,
        points: linePoints(circuit, line.line),
        index: line.index,
      };
      return;
    }
    const item = wireMark ?? node ?? hitPart(circuit, p) ?? hitFigure(circuit, p, near * 0.6);
    if (item) {
      const has = selection.includes(item.id);
      // Alt takes one thing out of its group
      const wanted = e.shiftKey ? toggled(item.id) : has && !e.altKey ? selection : [item.id];
      const ids = e.altKey || e.shiftKey ? wanted : withGroups(circuit, wanted);
      select(ids, true);
      if (ids.includes(item.id)) {
        drag.current = {
          kind: 'move',
          from: circuit,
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
    if (placing && drag.current?.kind !== 'pan') return;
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
    if (e.pointerType !== 'touch') {
      setMouse(p);
      lastMouse.current = { x: e.clientX, y: e.clientY };
    }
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
          preview(d.from, (s) => {
            moveItems(s, d.ids, dx, dy);
            const [only, second] = d.ids;
            if (only && !second) holdMark(d.from, s, only);
          });
        }
        break;
      }
      case 'comment': {
        const at = { x: round(d.at.x + p.x - d.start.x), y: round(d.at.y + p.y - d.start.y) };
        moved.current = moved.current || Math.hypot(p.x - d.start.x, p.y - d.start.y) > 0.6;
        if (moved.current)
          preview(d.from, (s) => {
            const part = s.parts.find((q) => q.id === d.part);
            if (part?.comment) part.comment.at = at;
          });
        break;
      }
      case 'segment':
        moved.current = true;
        preview(d.from, (s) => dragSegment(s, d.line, d.points, d.index, p, step));
        break;
      case 'mark': {
        const pct = strokeAt(d.cylinder, p);
        moved.current = true;
        preview(d.from, (s) => {
          for (const part of s.parts) if (d.ids.includes(part.id)) part.fields.positionPct = pct;
        });
        break;
      }
      case 'select': {
        moved.current = true;
        const box = boxOf([d.start, p]);
        setFrame(box);
        const inFrame = [
          ...here.parts.filter((q) => overlaps(partBox(q), box)),
          ...here.figures.filter((f) => overlaps(figureBox(f), box)),
          ...here.lines.filter((l) => {
            const points = linePoints(circuit, l);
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
    const written = commentAt(p);
    if (written) {
      select([written.id]);
      return setDialog('comment');
    }
    // the mark above a cylinder opens the limit switch it stands for
    const above = prefs.partNames ? hitMark(circuit, p, 1.2)?.mark.ids[0] : undefined;
    const part =
      wireMarkAt(p) ?? circuit.parts.find((q) => q.id === above) ?? hitName(circuit, p) ?? hitPart(circuit, p);
    // a quick second click after a part was put down does not open its settings
    const placed = placedAt.current;
    if (part && part.id === placed.part && e.timeStamp - placed.timeMs < 700) return;
    if (part) {
      if (valveOf(part)) useEditor.setState({ valveOf: part.id });
      else if (isModule(part.type)) openProgram(part.id);
      else {
        select([part.id]);
        setDialog('part');
      }
      return;
    }
    const figure = hitFigure(circuit, p, near);
    if (figure?.kind === 'text') return setWriting(figure.id);
    const stamp = stampBox(circuit, sheet);
    if (circuit.stamp.visible && p.x > stamp.x0 && p.x < stamp.x1 && p.y > stamp.y0 && p.y < stamp.y1)
      setDialog('stamp');
  };

  /** Right button: selects what is under the mouse and shows what can be done with it */
  const openContext = (e: React.MouseEvent): void => {
    e.preventDefault();
    if (!editing || moved.current) return;
    if (wire || placing) {
      setWire(null);
      return useEditor.setState({ placing: null, tool: 'select' });
    }
    const p = toSheet(e.clientX, e.clientY);
    const part = wireMarkAt(p) ?? (prefs.partNames ? hitName(circuit, p) : undefined) ?? hitPart(circuit, p);
    const line = part ? undefined : hitLine(circuit, p, near)?.line;
    const figure = part || line ? undefined : hitFigure(circuit, p, near);
    const found = part ?? line ?? figure;
    const on: ContextTarget = part ? 'part' : line ? 'line' : figure ? 'figure' : 'sheet';
    // several selected things stay together when the click is on one of them
    if (found && !selection.includes(found.id)) select([found.id]);
    if (!found) select([]);
    const r = svg.current?.getBoundingClientRect();
    setMenu(null);
    setContext({
      x: e.clientX - (r?.left ?? 0),
      y: e.clientY - (r?.top ?? 0),
      on,
      from: on === 'figure' ? undefined : startAt(p),
    });
  };

  // ---- what to highlight --------------------------------------------------
  const free = editing && tool === 'select' && !wire && !placing && !drag.current;
  const isHolding = free && mouse !== null && heldBy(mouse) !== undefined;
  const hovered =
    editing && mouse && !placing && !panning && !isHolding
      ? hitPort(circuit, mouse, near, wire ? undefined : allowed)
      : undefined;
  const hoveredPart = free && mouse ? (hitPart(circuit, mouse, 2) ?? overHandles(circuit, mouse)) : undefined;
  const hoveredMark = free && mouse && prefs.partNames ? hitMark(circuit, mouse, 1.2) : undefined;
  const hoveredWireMark = free && mouse && !hovered ? wireMarkAt(mouse) : undefined;
  const hoveredWireBox = hoveredWireMark && wireMarkBox(circuit, hoveredWireMark, prefs.partNames ? lang : undefined);
  const along = hoveredMark?.cylinder ?? (drag.current?.kind === 'mark' ? drag.current.cylinder : undefined);
  // limit switches of what is selected or under the mouse show where they work and that they can be moved
  const handles =
    editing && prefs.partNames && !placing && !wire
      ? here.parts.filter(isCylinder).flatMap((cylinder) =>
          marksOf(circuit, cylinder).flatMap((mark) => {
            const held = drag.current?.kind === 'mark' ? drag.current.ids : hoveredMark?.mark.ids;
            const active = held !== undefined && mark.ids.some((id) => held.includes(id));
            const isChosen = selection.includes(cylinder.id) || mark.ids.some((id) => selection.includes(id));
            return active || isChosen ? [{ cylinder, mark, active }] : [];
          }),
        )
      : [];
  const paths = useMemo(
    () => pathItems(circuit, sheet.id, { paths: prefs.pathNumbers, tables: prefs.contactTables }),
    [circuit, sheet.id, prefs.pathNumbers, prefs.contactTables],
  );
  const ownGhost = useMemo(() => {
    const own = ghost && ownPlacing(placing);
    if (!own) return undefined;
    const lines = own.lines.flatMap((l) => lineItems(own, l.id));
    return { shift: shiftTo(own, ghost), items: [...lines, ...own.parts.flatMap(partPaths)], own };
  }, [ghost, placing]);
  const outside = useMemo(() => partsOutside(circuit, sheet), [circuit, sheet]);
  const wireMedium = wire ? mediumOf(circuit, wire.from) : undefined;
  const joined = useMemo(() => {
    const ends = new Set<string>();
    for (const l of circuit.lines)
      for (const end of [l.a, l.b]) if (isPortEnd(end)) ends.add(`${end.part}/${end.port}`);
    return ends;
  }, [circuit.lines]);

  const wirePath = (): string => {
    if (!wire) return '';
    const start = placeOf(circuit, wire.from);
    if (!start) return '';
    const good = wire.target && mediumOf(circuit, wire.target) === wireMedium ? wire.target : undefined;
    const end = good ? (placeOf(circuit, good) ?? wire.to) : wire.to;
    if (wire.bends.length > 0) return pathOf([start, ...squareBends(start, wire.bends, end), end]);
    if (isLineAnchor(wire.from)) return pathOf([start, ...squareBends(start, [], end), end]);
    const target = good && !isLineAnchor(good) ? good : undefined;
    return pathOf(previewRoute(circuit, wire.from, end, target));
  };

  const cursor = panning
    ? 'grab'
    : isHolding ||
        hoveredWireMark ||
        (free && mouse && commentAt(mouse)) ||
        (drag.current?.kind === 'move' && moved.current)
      ? 'move'
      : placing || connecting || tool !== 'select' || hovered || wire
        ? 'crosshair'
        : along
          ? along.rotation % 180 === 0
            ? 'ew-resize'
            : 'ns-resize'
          : 'default';
  const renaming = useEditor((s) => s.renaming);
  const renamed = circuit.parts.find((q) => q.id === renaming);
  const written = writing ? circuit.figures.find((f) => f.id === writing) : undefined;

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
        onPointerLeave={() => {
          setMouse(null);
        }}
        onDoubleClick={twice}
        onContextMenu={openContext}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!editing) return;
          const files = [...e.dataTransfer.files];
          const picture = files.find((f) => f.type.startsWith('image/'));
          if (picture) void addPicture(picture, toSheet(e.clientX, e.clientY));
          else if (files.length > 0) void insertFile(files);
        }}
      >
        <g
          transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <Paper sheet={sheet} dots={prefs.grid && view.scale > 1.6} step={prefs.gridMm} />
          {here.figures
            .filter((f) => f.below)
            .map((f) => (
              <FigureView key={f.id} figure={f} selected={selection.includes(f.id)} hidden={writing === f.id} />
            ))}
          {circuit.stamp.visible && <Items items={frameItems(circuit, new Date(), lang, sheet)} />}
          {here.lines.map((l) => {
            const ink = chosen.has(l.id) ? 'var(--accent)' : undefined;
            return <Items key={l.id} items={lineItems(circuit, l.id, ink)} />;
          })}
          {lit && (
            <g key={lit.id} className="lit">
              <Items items={partPaths(lit)} />
            </g>
          )}
          {hoveredWireBox && (
            <rect
              className="mark-under-mouse"
              x={hoveredWireBox.x0 - 0.6}
              y={hoveredWireBox.y0 - 0.6}
              width={hoveredWireBox.x1 - hoveredWireBox.x0 + 1.2}
              height={hoveredWireBox.y1 - hoveredWireBox.y0 + 1.2}
              rx="1"
            />
          )}
          {here.parts.map((p) => {
            const ink = outside.has(p.id) ? 'var(--warn)' : chosen.has(p.id) ? 'var(--accent)' : undefined;
            return <Items key={p.id} items={partPaths(p)} ink={ink} />;
          })}
          {here.nodes.map((n) => (
            <circle key={n.id} cx={n.x} cy={n.y} r="0.8" fill={chosen.has(n.id) ? 'var(--accent)' : '#17242B'} />
          ))}
          {here.parts.map((p) => (
            <Items
              key={p.id}
              items={[
                ...partTexts(circuit, p, {
                  lang,
                  unit: prefs.pressureUnit,
                  links: true,
                  names: prefs.partNames,
                  portLabels: prefs.portNumbers,
                }),
                ...(prefs.partNames ? [...coilTexts(circuit, p), ...markItems(circuit, p)] : []),
                ...commentItems(p, textScale(circuit, p)),
              ]}
              ink={chosen.has(p.id) ? 'var(--accent)' : undefined}
            />
          ))}
          {paths.length > 0 && <Items items={paths} />}
          {prefs.partNames && <Jumps circuit={circuit} parts={here.parts} />}
          <CommentSigns
            signs={signsOf(here.parts)}
            onOpen={
              free
                ? (id) => {
                    select([id]);
                    setDialog('comment');
                  }
                : undefined
            }
          />
          {here.figures
            .filter((f) => !f.below)
            .map((f) => (
              <FigureView key={f.id} figure={f} selected={selection.includes(f.id)} hidden={writing === f.id} />
            ))}

          {editing &&
            here.parts.flatMap((p) =>
              portsOf(p)
                .filter((q) => !joined.has(`${q.part}/${q.id}`))
                .map((q) => <circle key={`${q.part}/${q.id}`} className="port" cx={q.x} cy={q.y} r="0.45" />),
            )}
          {wire &&
            here.parts.flatMap((p) =>
              portsOf(p)
                .filter((q) => q.medium === wireMedium)
                .map((q) => <circle key={`${q.part}/${q.id}`} className="port open" cx={q.x} cy={q.y} r="0.9" />),
            )}
          {handles.map(({ cylinder, mark, active }) => (
            <MarkHandle key={mark.ids.join()} cylinder={cylinder} mark={mark} active={active} />
          ))}
          {wire && <path className="wire" d={wirePath()} />}
          {wire?.target && isLineAnchor(wire.target) && (
            <circle className="spot" cx={wire.target.at.x} cy={wire.target.at.y} r="0.9" />
          )}
          {hovered && (
            <PortGlow
              port={hovered}
              circuit={circuit}
              bad={wireMedium !== undefined && hovered.medium !== wireMedium}
            />
          )}
          {free && hoveredPart && !hovered && (
            <ValveHandles
              part={hoveredPart}
              mouse={mouse}
              onAdd={(side) => {
                const spec = valveOf(hoveredPart);
                if (!spec) return;
                const p = transformPoint({ x: edgeOf(spec, side), y: 0 }, hoveredPart.rotation, hoveredPart.mirrored);
                const box = partBox(hoveredPart);
                setMenu({
                  avoid: [view.x + box.x0 * view.scale - 12, view.x + box.x1 * view.scale + 12],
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
            <g className="ghost" opacity={ownGhost ? 0.8 : 0.55}>
              {ownGhost ? (
                <g transform={`translate(${ownGhost.shift.x} ${ownGhost.shift.y})`}>
                  <Items items={ownGhost.items} ink="var(--accent)" />
                  {ownGhost.own.nodes.map((n) => (
                    <circle key={n.id} cx={n.x} cy={n.y} r="0.8" fill="var(--accent)" />
                  ))}
                  {ownGhost.own.figures.map((f) => (
                    <FigureView key={f.id} figure={f} selected={false} hidden={false} />
                  ))}
                </g>
              ) : (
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
              )}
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
            fontFamily: FONT_FAMILIES[written.style?.font ?? 'onest'],
            fontWeight: weightOf(written.style?.font, written.style?.bold ?? false),
            fontStyle: written.style?.italic ? 'italic' : undefined,
            textAlign: written.style?.align,
            lineHeight: written.style?.spacing ?? 1.3,
            transform: { center: 'translateX(-50%)', right: 'translateX(-100%)', left: undefined }[
              written.style?.align ?? 'left'
            ],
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
          oil={circuit.domain === 'hydraulic'}
          // the picture shows the side as it is seen, a mirrored valve has it the other way round
          side={menu.x < (menu.avoid[0] + menu.avoid[1]) / 2 ? 'left' : 'right'}
          avoid={menu.avoid}
          onPick={(kinds) => {
            const part = circuit.parts.find((q) => q.id === menu.part);
            const spec = part && valveOf(part);
            if (spec) change((s) => changeValve(s, menu.part, { ...spec, [menu.side]: kinds }));
            setMenu(null);
          }}
        />
      )}
      {context && <ContextMenu {...context} onClose={() => setContext(null)} onWrite={(id) => setWriting(id)} />}
      {renamed && <NameWriter part={renamed} />}
      {outside.size > 0 && <p className="outside">{t('outside', outside.size)}</p>}
    </div>
  );
};
