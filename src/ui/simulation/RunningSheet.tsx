import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useMemo, useRef, useState } from 'react';
import type { Medium } from '../../catalog/types.ts';
import { commentItems } from '../../circuit/comments.ts';
import { figureItems, frameItems, pathOf } from '../../circuit/draw.ts';
import { linePoints } from '../../circuit/edit.ts';
import { coilTexts, markItems, partTexts, portTexts, textScale } from '../../circuit/labels.ts';
import { bodyOf, partBox } from '../../circuit/parts.ts';
import { pathItems } from '../../circuit/paths.ts';
import { onSheet, sheetOfId } from '../../circuit/sheet.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import { type Box, type Point, transformPoint, UNIT_MM } from '../../geometry.ts';
import type { Lang } from '../../i18n/lang.ts';
import { pressOf } from '../../simulation/press.ts';
import type { LineState, PartState } from '../../simulation/types.ts';
import { CommentSigns } from '../comments/CommentSigns.tsx';
import { signsOf } from '../comments/signs.ts';
import { Items } from '../common/Items.tsx';
import { Jumps } from '../sheet/Jumps.tsx';
import { Paper } from '../sheet/Paper.tsx';
import { MAIN_VIEW, useSheetView, type ViewPlace } from '../sheet/view.ts';
import { useEditor, type View } from '../state/editor.ts';
import { usePrefs } from '../state/prefs.ts';
import { problemText } from '../state/problemText.ts';
import { useRun } from '../state/run.ts';
import { type T, useLang, useT } from '../state/text.ts';
import { Reading, readingText } from './Reading.tsx';
import { RunningLine } from './RunningLine.tsx';
import { RunningPart } from './RunningPart.tsx';

const NO_STATE: PartState = {};

/** How far the body of a valve stands from its drawn place, millimetres on the sheet */
const bodyShift = (part: PlacedPart, state: PartState): Point => {
  const moves = bodyOf(part)?.moves;
  if (moves?.kind !== 'valve' || state.slide === undefined) return { x: 0, y: 0 };
  return transformPoint({ x: (moves.rest - state.slide) * moves.cell * UNIT_MM, y: 0 }, part.rotation, part.mirrored);
};

/** The darkest blue: a relief valve does not let the pump go higher, the other settings are not more than the supply */
const highestPressure = (parts: readonly PlacedPart[]): number => {
  const of = (list: readonly PlacedPart[]): number => Math.max(0, ...list.map((p) => p.fields.pressureBar ?? 0));
  const relief = of(parts.filter((p) => p.type.startsWith('oil.pressure-relief')));
  return Math.max(1, relief || of(parts));
};

/** "229,1 В ~, 3,42 А ~, 41 °C, падение 1,2 В" */
const lineReading = (medium: Medium, line: LineState, lang: Lang, t: T): string => {
  const flow = Math.abs(line.flow);
  if (medium !== 'electric')
    return `${readingText({ amount: line.level, unit: 'bar' }, lang)}, ${readingText({ amount: flow * 60, unit: 'lpm' }, lang)}`;
  const ac = line.ac ?? false;
  const current =
    flow < 1 ? ({ amount: flow * 1000, unit: 'mA', ac } as const) : ({ amount: flow, unit: 'A', ac } as const);
  return [
    readingText({ amount: line.level, unit: 'V', ac }, lang),
    readingText(current, lang),
    ...(line.tempC === undefined ? [] : [`${Math.round(line.tempC)} °C`]),
    ...(line.dropV === undefined ? [] : [`${t('drop')} ${readingText({ amount: line.dropV, unit: 'V' }, lang)}`]),
  ].join(', ');
};

/** The sheet while the simulation runs: nothing can be moved, but everything can be pressed */
export const RunningSheet = ({
  page,
  view,
  fit,
  place = MAIN_VIEW,
  onJump,
}: {
  readonly page: string;
  readonly view: View;
  /** Another number fits the sheet into its window */
  readonly fit: number;
  readonly place?: ViewPlace;
  readonly onJump?: (to: PlacedPart) => void;
}) => {
  const pan = useRef<{ readonly x: number; readonly y: number; readonly view: View } | null>(null);
  const circuit = useEditor((s) => s.circuit);
  const sheet = useMemo(() => sheetOfId(circuit, page), [circuit, page]);
  const here = useMemo(() => onSheet(circuit, sheet.id), [circuit, sheet.id]);
  const { simulation, frame, dashes, problems } = useRun();
  const shown = useEditor((s) => s.shown);
  const found = here.parts.find((p) => p.id === shown);
  const lit = found && partBox(found);
  const prefs = usePrefs();
  const lang = useLang();
  const t = useT();
  const { svg, panning, setPanning } = useSheetView(place, fit);
  const [over, setOver] = useState<{ readonly line: string; readonly x: number; readonly y: number } | null>(null);

  // ---- what does not change while the circuit works -------------------------
  const drawn = useMemo(
    () => ({
      below: here.figures.filter((f) => f.below).flatMap(figureItems),
      above: here.figures.filter((f) => !f.below).flatMap(figureItems),
      frame: circuit.stamp.visible ? frameItems(circuit, new Date(), lang, sheet) : [],
      paths: pathItems(circuit, sheet.id, { paths: prefs.pathNumbers, tables: prefs.contactTables }),
      lines: here.lines.map((line) => ({ line, points: linePoints(circuit, line) })),
      // numbers of ports lie under the parts: the body of a valve can slide over them
      ports: prefs.portNumbers ? here.parts.flatMap((p) => portTexts(circuit, p)) : [],
      names: prefs.partNames
        ? here.parts.flatMap((p) => [
            ...partTexts(circuit, p, { lang, unit: prefs.pressureUnit, links: true, names: true, portLabels: false }),
            ...markItems(circuit, p),
          ])
        : [],
      comments: here.parts.flatMap((p) => commentItems(p, textScale(circuit, p))),
      signs: signsOf(here.parts),
      supply: highestPressure(circuit.parts),
    }),
    [
      circuit,
      here,
      sheet,
      lang,
      prefs.pressureUnit,
      prefs.partNames,
      prefs.portNumbers,
      prefs.pathNumbers,
      prefs.contactTables,
    ],
  );

  const share = (medium: Medium, level: number): number =>
    Math.max(0, Math.min(1, level / (medium === 'electric' ? circuit.settings.voltageV : drawn.supply)));

  // ---- pressing -------------------------------------------------------------
  const stateOf = (id: string): PartState => frame?.parts.get(id) ?? NO_STATE;

  const press = (part: PlacedPart, x: number, stay: boolean): (() => void) => {
    const what = pressOf(part, x);
    if (!what || !simulation) return () => undefined;
    if (what.stays || stay || simulation.isLatched(part.id, what.side)) {
      simulation.toggle(part.id, what.side, what.others);
      return () => undefined;
    }
    simulation.press(part.id, what.side, true);
    return () => simulation.press(part.id, what.side, false);
  };
  const release = useRef<() => void>(() => undefined);
  const held = useRef('');
  const letGo = (): void => {
    release.current();
    release.current = () => undefined;
  };
  /** A click on the next button takes the focus from the last one: that must not let go of the new one */
  const leave = (id: string): void => {
    if (held.current === id) letGo();
  };

  const localX = (part: PlacedPart, e: ReactPointerEvent): number => {
    const r = svg.current?.getBoundingClientRect();
    const shift = bodyShift(part, stateOf(part.id));
    const dx = (e.clientX - (r?.left ?? 0) - view.x) / view.scale - part.x - shift.x;
    const dy = (e.clientY - (r?.top ?? 0) - view.y) / view.scale - part.y - shift.y;
    const angle = (part.rotation * Math.PI) / 180;
    return (dx * Math.cos(angle) + dy * Math.sin(angle)) * (part.mirrored ? -1 : 1);
  };

  /** Place that can be pressed. The body of a valve takes its place with it */
  const targetBox = (part: PlacedPart): Box => {
    const box = partBox(part);
    const shift = bodyShift(part, stateOf(part.id));
    return {
      x0: box.x0 + Math.min(0, shift.x) - 1,
      y0: box.y0 + Math.min(0, shift.y) - 1,
      x1: box.x1 + Math.max(0, shift.x) + 1,
      y1: box.y1 + Math.max(0, shift.y) + 1,
    };
  };

  const pressable = here.parts.filter((p) => pressOf(p, 0));
  const hovered = over && circuit.lines.find((l) => l.id === over.line);
  const reading = hovered && frame?.lines.get(hovered.id);

  return (
    <div className="stage">
      <svg
        ref={svg}
        className="sheet running"
        role="application"
        aria-label={t('simulation')}
        style={{ cursor: panning ? 'grabbing' : 'default' }}
        onPointerDown={(e) => {
          if (e.button > 1) return;
          pan.current = { x: e.clientX, y: e.clientY, view };
          svg.current?.setPointerCapture(e.pointerId);
          setPanning(true);
        }}
        onPointerMove={(e) => {
          const p = pan.current;
          if (p) place.set({ ...p.view, x: p.view.x + e.clientX - p.x, y: p.view.y + e.clientY - p.y });
        }}
        onPointerUp={() => {
          pan.current = null;
          setPanning(false);
        }}
        onPointerCancel={() => {
          pan.current = null;
          setPanning(false);
          letGo();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <g
          transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <Paper sheet={sheet} dots={false} />
          <Items items={drawn.below} />
          <Items items={drawn.frame} />
          {drawn.lines.map(({ line, points }) => {
            const now = frame?.lines.get(line.id);
            const dash = dashes.get(line.id) ?? 0;
            return (
              <RunningLine
                key={line.id}
                points={points}
                medium={line.medium}
                pilot={line.pilot}
                colour={line.colour}
                hot={(now?.tempC ?? 0) > 73}
                share={Math.round(share(line.medium, now?.level ?? 0) * 100) / 100}
                dash={Math.round((dash % 4.1) * 50) / 50}
                flows={Math.abs(now?.flow ?? 0) > (line.medium === 'electric' ? 0.0005 : 0.004)}
              />
            );
          })}
          <Items items={drawn.ports} />
          {here.nodes.map((n) => (
            <circle key={n.id} cx={n.x} cy={n.y} r="0.9" fill="#17242B" />
          ))}
          {here.parts.map((p) => (
            <RunningPart key={p.id} part={p} state={stateOf(p.id)} />
          ))}
          <Items items={drawn.names} />
          <Items items={drawn.comments} />
          {prefs.partNames &&
            here.parts
              .filter((p) => p.coils)
              .map((p) => {
                const shift = bodyShift(p, stateOf(p.id));
                return (
                  <g key={p.id} transform={`translate(${shift.x} ${shift.y})`}>
                    <Items items={coilTexts(circuit, p)} />
                  </g>
                );
              })}
          <Items items={drawn.paths} />
          <Items items={drawn.above} />
          {here.parts.map((p) => {
            const { value } = stateOf(p.id);
            return value ? <Reading key={p.id} part={p} text={readingText(value, lang)} /> : null;
          })}
          {here.parts.map((p) => {
            const wrong = problems.filter((q) => q.parts.includes(p.id));
            if (wrong.length === 0) return null;
            const b = partBox(p);
            return (
              <g key={p.id} className="fault">
                <circle cx={b.x0 - 1} cy={b.y0 - 1} r="2">
                  <title>{wrong.map((q) => problemText(q, t)).join('\n')}</title>
                </circle>
                <path d={`M${b.x0 - 1} ${b.y0 - 2.1}v1.3M${b.x0 - 1} ${b.y0 - 0.1}v0.05`} />
              </g>
            );
          })}
          {lit && (
            <rect
              className="found-part"
              x={lit.x0 - 1.5}
              y={lit.y0 - 1.5}
              width={lit.x1 - lit.x0 + 3}
              height={lit.y1 - lit.y0 + 3}
              rx="1.5"
            />
          )}
          {drawn.lines.map(({ line, points }) => (
            <path
              key={line.id}
              className="line-area"
              d={pathOf(points)}
              onPointerMove={(e) => {
                const r = svg.current?.getBoundingClientRect();
                setOver({ line: line.id, x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) });
              }}
              onPointerLeave={() => setOver(null)}
            />
          ))}
          {prefs.partNames && <Jumps circuit={circuit} parts={here.parts} onJump={onJump} />}
          {pressable.map((p) => {
            const b = targetBox(p);
            return (
              // biome-ignore lint/a11y/useSemanticElements: a button element cannot live inside SVG
              <rect
                key={p.id}
                className="press"
                role="button"
                tabIndex={0}
                aria-label={p.name}
                data-press={p.name}
                x={b.x0}
                y={b.y0}
                width={b.x1 - b.x0}
                height={b.y1 - b.y0}
                rx="1"
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  held.current = p.id;
                  release.current = press(p, localX(p, e), e.shiftKey);
                }}
                onPointerUp={letGo}
                onPointerCancel={letGo}
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
                  e.preventDefault();
                  e.stopPropagation();
                  held.current = p.id;
                  release.current = press(p, -1, e.shiftKey);
                }}
                onKeyUp={letGo}
                onBlur={() => leave(p.id)}
              />
            );
          })}
          <CommentSigns signs={drawn.signs} />
        </g>
      </svg>
      {over && hovered && reading && (
        <p className="reading" style={{ left: over.x + 14, top: over.y + 14 }}>
          {lineReading(hovered.medium, reading, lang, t)}
        </p>
      )}
    </div>
  );
};

/** The sheet in the main window */
export const MainSheet = () => {
  const page = useEditor((s) => s.page);
  const view = useEditor((s) => s.view);
  const fit = useEditor((s) => s.fit);
  return <RunningSheet page={page} view={view} fit={fit} />;
};
