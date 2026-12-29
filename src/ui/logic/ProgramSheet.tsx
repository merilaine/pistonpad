import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { type BlockType, blockDef } from '../../catalog/blocks.ts';
import { commentItems } from '../../circuit/comments.ts';
import { nearestOnPath } from '../../circuit/edit.ts';
import { blockBox, LOGIC_GRID, nameOfBlock, outPlace, pinPlaces, takesNumber, wiresTo } from '../../circuit/logic.ts';
import { blockItems, carriesNumber, dotPath, LOGIC_LINE_MM, terminalNames, wayPath } from '../../circuit/logicDraw.ts';
import { branchPoints, routeProgram } from '../../circuit/logicRoute.ts';
import { namesIn } from '../../circuit/logicText.ts';
import { INK } from '../../circuit/shapes.ts';
import { sheetOfId } from '../../circuit/sheet.ts';
import type { Circuit, LogicBlock } from '../../circuit/types.ts';
import { boxesTouch, type Point, round, snap } from '../../geometry.ts';
import { CommentSigns } from '../comments/CommentSigns.tsx';
import { blockSigns } from '../comments/signs.ts';
import { Items } from '../common/Items.tsx';
import { hitComment } from '../sheet/hit.ts';
import { Paper } from '../sheet/Paper.tsx';
import { useSheetView } from '../sheet/view.ts';
import { preview, programModule, setDialog, settle, setView, useEditor, type View } from '../state/editor.ts';
import { choose, cornerAt, joinBlocks, placeBlock, putBlock, useLogic, useProgram } from '../state/logic.ts';
import { usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';
import { turnPin } from './BlockPanel.tsx';
import { WirePath } from './WirePath.tsx';

const ACCENT = '#1259C3';

/** An input or an output of a block */
interface Pin {
  readonly block: string;
  /** undefined: the output */
  readonly pin?: string;
  readonly at: Point;
}

type Drag =
  | { readonly kind: 'pan'; readonly x: number; readonly y: number; readonly view: View }
  | { readonly kind: 'move'; readonly from: Circuit; readonly start: Point; readonly ids: ReadonlySet<string> }
  | {
      readonly kind: 'comment';
      readonly from: Circuit;
      readonly block: string;
      readonly start: Point;
      readonly at: Point;
    }
  | { readonly kind: 'column'; readonly from: Circuit; readonly wire: string }
  | { readonly kind: 'frame'; readonly start: Point };

/** The sheet with the program: blocks are moved on the grid, lines go from an output to an input */
export const ProgramSheet = () => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const page = useEditor((s) => s.page);
  const editing = useEditor((s) => s.editing);
  const view = useEditor((s) => s.view);
  const module = useEditor(programModule);
  const program = useProgram();
  const chosen = useLogic((s) => s.chosen);
  const placing = useLogic((s) => s.placing);
  const grid = usePrefs((s) => s.grid);
  const sheet = useMemo(() => sheetOfId(circuit, page), [circuit, page]);
  const names = useMemo(() => (module ? terminalNames(circuit, module) : new Map()), [circuit, module]);
  const ways = useMemo(() => routeProgram(program), [program]);
  const dots = useMemo(() => branchPoints(program, ways), [program, ways]);
  const { svg, toSheet, pointOver, space, panning, setPanning } = useSheetView();
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const [line, setLine] = useState<Pin | null>(null);
  const [mouse, setMouse] = useState<Point | null>(null);
  const [frame, setFrame] = useState<{ readonly a: Point; readonly b: Point } | null>(null);

  /** So near is near enough: at least 2 mm, more when the sheet is small on the screen */
  const near = Math.max(2, 9 / view.scale);
  const pins = useMemo(
    () =>
      program.blocks.flatMap((b): Pin[] => {
        const out = outPlace(b);
        return [
          ...pinPlaces(b).map((p) => ({ block: b.id, pin: p.id, at: { x: p.x, y: p.y } })),
          ...(out ? [{ block: b.id, at: out }] : []),
        ];
      }),
    [program],
  );
  const pinAt = (p: Point, wants?: 'in' | 'out'): Pin | undefined =>
    pins
      .filter((q) => !wants || (wants === 'in') === (q.pin !== undefined))
      .map((pin) => ({ pin, d: Math.hypot(pin.at.x - p.x, pin.at.y - p.y) }))
      .filter((q) => q.d <= near)
      .toSorted((a, b) => a.d - b.d)[0]?.pin;
  const blockAt = (p: Point): LogicBlock | undefined =>
    program.blocks.findLast((b) => {
      const x = blockBox(b);
      return p.x >= x.x0 && p.x <= x.x1 && p.y >= x.y0 && p.y <= x.y1;
    });
  const wireAt = (p: Point): { readonly id: string; readonly isUpright: boolean } | undefined => {
    const found = [...ways]
      .map(([id, points]) => ({ id, points, hit: nearestOnPath(points, p) }))
      .filter((w) => w.hit && w.hit.distance <= near)
      .toSorted((a, b) => (a.hit?.distance ?? 0) - (b.hit?.distance ?? 0))[0];
    if (!found?.hit) return undefined;
    const [a, b] = [found.points[found.hit.index], found.points[found.hit.index + 1]];
    return { id: found.id, isUpright: found.points.length === 4 && a !== undefined && a.x === b?.x };
  };

  const commentAt = (p: Point): LogicBlock | undefined => hitComment(program.blocks, p, () => 1);

  const finish = (from: Pin, to: Pin): void => {
    setLine(null);
    const [out, into] = from.pin === undefined ? [from, to] : [to, from];
    if (out.pin === undefined && into.pin !== undefined) joinBlocks(out.block, into.block, into.pin);
  };

  // ---- block from the library ---------------------------------------------
  const start = useRef<Point | null>(null);
  useEffect(() => {
    if (!placing) return;
    const move = (e: PointerEvent): void => {
      start.current ??= { x: e.clientX, y: e.clientY };
      setMouse(pointOver(e.clientX, e.clientY));
    };
    const up = (e: PointerEvent): void => {
      if (e.button !== 0 || space.current) return;
      const at = pointOver(e.clientX, e.clientY);
      const from = start.current;
      if (at) {
        putBlock(placing, at);
        if (!e.shiftKey) placeBlock(null);
      } else if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 24) placeBlock(null);
      start.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [placing, pointOver, space]);

  useEffect(() => {
    const onEscape = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      setLine(null);
      if (drag.current && 'from' in drag.current) useEditor.setState({ circuit: drag.current.from });
      drag.current = null;
      setFrame(null);
      placeBlock(null);
      if (!(e.target instanceof HTMLInputElement)) choose([]);
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, []);

  // ---- pointer -------------------------------------------------------------
  const down = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (placing) return;
    const p = toSheet(e.clientX, e.clientY);
    moved.current = false;
    svg.current?.setPointerCapture(e.pointerId);
    if (e.button === 1 || space.current || !editing) {
      drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, view };
      return setPanning(true);
    }
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur();
    if (line) {
      const to = pinAt(p, line.pin === undefined ? 'in' : 'out');
      return to ? finish(line, to) : setLine(null);
    }
    const pin = pinAt(p);
    const block = blockAt(p);
    // a pin stands on the edge: deep inside the block it is the block that is meant
    if (pin && !(block && p.x > blockBox(block).x0 + 1.5 && p.x < blockBox(block).x1 - 1.5)) {
      setMouse(p);
      return setLine(pin);
    }
    const isMore = e.shiftKey || e.ctrlKey || e.metaKey;
    if (block) {
      const ids = chosen.includes(block.id) ? chosen : isMore ? [...chosen, block.id] : [block.id];
      choose(isMore && chosen.includes(block.id) ? chosen.filter((id) => id !== block.id) : ids);
      drag.current = { kind: 'move', from: circuit, start: p, ids: new Set(ids) };
      return;
    }
    // a comment is dragged to where it reads well, its block stays
    const written = commentAt(p);
    if (written?.comment?.at) {
      choose([written.id]);
      drag.current = { kind: 'comment', from: circuit, block: written.id, start: p, at: written.comment.at };
      return;
    }
    const wire = wireAt(p);
    if (wire) {
      choose([wire.id]);
      if (wire.isUpright) drag.current = { kind: 'column', from: circuit, wire: wire.id };
      return;
    }
    if (!isMore) choose([]);
    drag.current = { kind: 'frame', start: p };
  };

  const move = (e: ReactPointerEvent<SVGSVGElement>): void => {
    const p = toSheet(e.clientX, e.clientY);
    const d = drag.current;
    if (!placing) setMouse(p);
    if (line && Math.hypot(p.x - line.at.x, p.y - line.at.y) > near) moved.current = true;
    if (!d) return;
    if (d.kind === 'pan') return setView({ ...d.view, x: d.view.x + e.clientX - d.x, y: d.view.y + e.clientY - d.y });
    if (d.kind === 'frame') return setFrame({ a: d.start, b: p });
    if (d.kind === 'column')
      return preview(d.from, (s) => {
        moved.current = true;
        const w = s.parts.find((q) => q.id === module?.id)?.program?.wires.find((q) => q.id === d.wire);
        if (w) w.x = snap(p.x, LOGIC_GRID / 2);
      });
    if (d.kind === 'comment') {
      const at = { x: round(d.at.x + p.x - d.start.x), y: round(d.at.y + p.y - d.start.y) };
      if (!moved.current && Math.hypot(p.x - d.start.x, p.y - d.start.y) < 0.6) return;
      moved.current = true;
      return preview(d.from, (s) => {
        const b = s.parts.find((q) => q.id === module?.id)?.program?.blocks.find((q) => q.id === d.block);
        if (b?.comment) b.comment.at = at;
      });
    }
    const blocks = module?.program ? d.from.parts.find((q) => q.id === module.id)?.program?.blocks : undefined;
    const held = blocks?.filter((b) => d.ids.has(b.id)) ?? [];
    // nothing leaves the paper to the left or upwards
    const dx = Math.max(-Math.min(...held.map((b) => b.x)), snap(p.x - d.start.x, LOGIC_GRID));
    const dy = Math.max(-Math.min(...held.map((b) => b.y)), snap(p.y - d.start.y, LOGIC_GRID));
    if (dx === 0 && dy === 0 && !moved.current) return;
    moved.current = true;
    preview(d.from, (s) => {
      const own = s.parts.find((q) => q.id === module?.id)?.program;
      for (const b of own?.blocks ?? []) if (d.ids.has(b.id)) [b.x, b.y] = [b.x + dx, b.y + dy];
      // a line bends anew when one of its ends goes to another place
      for (const w of own?.wires ?? []) {
        if (w.x === undefined) continue;
        if (d.ids.has(w.from) && d.ids.has(w.to)) w.x += dx;
        else if (d.ids.has(w.from) || d.ids.has(w.to)) delete w.x;
      }
    });
  };

  const up = (e: ReactPointerEvent<SVGSVGElement>): void => {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (line && moved.current) {
      const p = toSheet(e.clientX, e.clientY);
      const to = pinAt(p, line.pin === undefined ? 'in' : 'out');
      if (to) finish(line, to);
      else setLine(null);
    }
    if (d?.kind === 'frame') {
      setFrame(null);
      if (frame) {
        const box = {
          x0: Math.min(frame.a.x, frame.b.x),
          y0: Math.min(frame.a.y, frame.b.y),
          x1: Math.max(frame.a.x, frame.b.x),
          y1: Math.max(frame.a.y, frame.b.y),
        };
        const inside = program.blocks.filter((b) => boxesTouch(blockBox(b), box)).map((b) => b.id);
        choose([...new Set([...(e.shiftKey ? chosen : []), ...inside])]);
      }
    }
    if (d && 'from' in d && moved.current) settle(d.from);
    moved.current = false;
  };

  const ghost = placing && mouse ? ghostOf(placing, mouse) : null;
  const target = line && mouse ? pinAt(mouse, line.pin === undefined ? 'in' : 'out') : undefined;
  const hovered = editing && !line && !placing && !drag.current && mouse ? pinAt(mouse) : undefined;
  const isChosen = (id: string): boolean => chosen.includes(id);

  return (
    <div className="stage">
      <svg
        ref={svg}
        className="sheet program"
        role="application"
        aria-label={t('programOf', module?.name ?? '')}
        style={{ cursor: panning ? 'grabbing' : placing || line || hovered ? 'crosshair' : 'default' }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          if (drag.current && 'from' in drag.current) useEditor.setState({ circuit: drag.current.from });
          drag.current = null;
          setLine(null);
          setFrame(null);
          setPanning(false);
        }}
        onDoubleClick={(e) => {
          if (!editing) return;
          const p = toSheet(e.clientX, e.clientY);
          setLine(null);
          const written = commentAt(p);
          if (written) {
            choose([written.id]);
            return setDialog('comment');
          }
          // on the edge it is the input that is meant, inside it is the block
          const inner = blockAt(p);
          if (inner && p.x > blockBox(inner).x0 + 1.5 && p.x < blockBox(inner).x1 - 1.5) {
            choose([inner.id]);
            return setDialog('block');
          }
          const pin = pinAt(p, 'in');
          const block = program.blocks.find((b) => b.id === pin?.block);
          if (pin?.pin && block && !takesNumber(block, pin.pin)) turnPin(pin.block, pin.pin);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          setLine(null);
          placeBlock(null);
        }}
      >
        <g
          transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <Paper sheet={sheet} dots={editing && grid} step={LOGIC_GRID} />
          {program.wires.map((w) => (
            <WirePath
              key={w.id}
              d={wayPath(ways.get(w.id) ?? [])}
              isNumber={carriesNumber(program, w)}
              ink={isChosen(w.id) ? ACCENT : INK}
              width={isChosen(w.id) ? 0.7 : LOGIC_LINE_MM}
            />
          ))}
          {dots.map((p) => (
            <path key={`${p.x}/${p.y}`} d={dotPath(p)} fill={INK} />
          ))}
          {program.blocks.map((b) => (
            <g key={b.id} data-block={b.id}>
              <Items
                items={blockItems(b, {
                  lang,
                  nameOf: namesIn(program),
                  wired: names.get(nameOfBlock(b)),
                  joined: new Set([
                    ...wiresTo(program, b.id).keys(),
                    ...(line?.block === b.id && line.pin ? [line.pin] : []),
                  ]),
                  ...(isChosen(b.id) ? { ink: ACCENT, fill: '#EAF1FC' } : {}),
                })}
              />
            </g>
          ))}
          <Items items={program.blocks.flatMap((b) => commentItems(b))} />
          <CommentSigns
            signs={blockSigns(program.blocks)}
            onOpen={
              editing && !placing && !line
                ? (id) => {
                    choose([id]);
                    setDialog('comment');
                  }
                : undefined
            }
          />
          {editing &&
            view.scale > 1.2 &&
            pins.map((p) => (
              <circle key={`${p.block}/${p.pin ?? ''}`} className="pin" cx={p.at.x} cy={p.at.y} r="0.75" />
            ))}
          {[hovered, line, target].map(
            (p, i) =>
              // biome-ignore lint/suspicious/noArrayIndexKey: three fixed places
              p && <circle key={i} className="glow" cx={p.at.x} cy={p.at.y} r="1.4" />,
          )}
          {line && mouse && <path className="wire" d={dragPath(line, target?.at ?? mouse)} />}
          {ghost && (
            <g opacity="0.6" pointerEvents="none">
              <Items items={blockItems(ghost, { lang, joined: new Set(pinPlaces(ghost).map((p) => p.id)) })} />
            </g>
          )}
          {frame && (
            <rect
              className="around"
              x={Math.min(frame.a.x, frame.b.x)}
              y={Math.min(frame.a.y, frame.b.y)}
              width={Math.abs(frame.a.x - frame.b.x)}
              height={Math.abs(frame.a.y - frame.b.y)}
            />
          )}
        </g>
      </svg>
      {program.blocks.length === 0 && !placing && editing && <p className="stage-empty">{t('logicStart')}</p>}
    </div>
  );
};

const ghostOf = (type: BlockType, at: Point): LogicBlock => ({ id: 'ghost', type, ...cornerAt(type, at), n: 1 });

/** Line under the mouse: straight pieces as it will stay */
const dragPath = (from: Pin, to: Point): string => {
  const middle = snap((from.at.x + to.x) / 2, LOGIC_GRID / 2);
  return `M${from.at.x} ${from.at.y}H${middle}V${to.y}H${to.x}`;
};

/** What a block is called by a screen reader and in the list of buttons */
export const blockTitle = (b: LogicBlock): string => nameOfBlock(b) || blockDef(b.type).code;
