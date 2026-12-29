import { LADDER_EDGE, LADDER_MM, RAIL_X } from '../circuit/ladder.ts';
import type { LadderElement, LadderWire } from '../circuit/types.ts';
import { type Point, round } from '../geometry.ts';
import type { JavaObject } from './javaStream.ts';
import { at, listOf, numberOf, objectOf, wordsOf } from './javaValues.ts';
import type { Cell, Rung } from './logoNet.ts';

/* Where the symbols and lines of a ladder diagram stand in the file */

/** The symbol of LOGO!Soft Comfort stands 101 dots from the left edge, its rail at 24 */
const RAIL_DOTS = 24;
const SYMBOL_DOTS = 34;
/** A contact has its line so far below the upper edge */
const LINE_DOWN = 15;
/** Length of the short lines at a symbol */
const LEAD_DOTS = 6;

const pointsOf = (figure: JavaObject | undefined): Point[] =>
  listOf(figure?.get('fPoints')).flatMap((p) => {
    const [x, y] = [numberOf(p.get('x')), numberOf(p.get('y'))];
    return x === undefined || y === undefined ? [] : [{ x, y }];
  });

/** Upright in the middle between two points */
const straight = (a: Point, b: Point): Point[] => {
  const x = (a.x + b.x) / 2;
  return [a, { x, y: a.y }, { x, y: b.y }, b];
};
/** Without points that lie on the way anyway */
const simple = (points: readonly Point[]): Point[] =>
  points.filter((p, i) => {
    const [a, b] = [points[i - 1], points[i + 1]];
    return !a || !b || !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
  });

const nameOf = (rung: Rung): string => {
  const { source } = rung.cell;
  if (!source) return '';
  const n = numberOf(source.get('fBlockNumber')) ?? '';
  const letters: Readonly<Record<string, string>> = {
    InputBlock: 'I',
    OutputBlock: 'Q',
    MarkerBlock: 'M',
    AnalogInputBlock: 'AI',
    AnalogOutputBlock: 'AQ',
    AnalogMarkerBlock: 'AM',
    VirtualOutputBlock: 'X',
    KeyInputBlock: 'C',
    TDFunctionKeyInputBlock: 'F',
    ShiftRegisterInputBlock: 'S',
    NetworkNodeBlock: 'NI',
    AnalogNetworkNodeBlock: 'NAI',
    SOutputBlock: 'NQ',
    SAnalogOutputBlock: 'NAQ',
  };
  if (source.name === 'HighBlock') return 'hi';
  if (source.name === 'LowBlock') return 'lo';
  return `${letters[source.name] ?? wordsOf(source.get('fBlockNumberPrefix'))}${n}`;
};

export const ladderFrom = (
  rungs: readonly Rung[],
  figures: readonly JavaObject[],
  idOf: (cell: Cell) => string | undefined,
): { readonly elements: LadderElement[]; readonly wires: LadderWire[] } | undefined => {
  const boxes = new Map<JavaObject, JavaObject>();
  /** The lines that are drawn to an input, and the blocks they come from */
  const lines = new Map<JavaObject, { readonly from: JavaObject | undefined; readonly figure: JavaObject }[]>();
  for (const f of figures) {
    const block = objectOf(f.get('fBlock'));
    if (f.name === 'BlockFigure' && block) boxes.set(block, f);
    const input = objectOf(at(f, 'fEnd', 'fOwner', 'fBlockConnector'));
    if (!input || !f.fields.has('fStart')) continue;
    const from = objectOf(at(f, 'fStart', 'fOwner', 'fBlockConnector', 'fOwner'));
    lines.set(input, [...(lines.get(input) ?? []), { from, figure: f }]);
  }
  const places = rungs.flatMap((r) => {
    const figure = boxes.get(r.source);
    const [x, y] = [numberOf(at(figure, 'fDisplayBox', 'x')), numberOf(at(figure, 'fDisplayBox', 'y'))];
    return x === undefined || y === undefined ? [] : [{ x, y }];
  });
  if (places.length === 0) return undefined;
  const top = Math.min(...places.map((p) => p.y)) - 45;
  const toSheet = (p: Point): Point => ({
    x: round(RAIL_X + (p.x - RAIL_DOTS) * LADDER_MM),
    y: round(LADDER_EDGE + (p.y - top) * LADDER_MM),
  });

  const ids = new Map(rungs.map((r, i) => [r.source, `e${i + 1}`]));
  const inputY = new Map<JavaObject, Point>();
  const outputs = new Map<JavaObject, Point>();
  const elements = rungs.flatMap((r): LadderElement[] => {
    const figure = boxes.get(r.source);
    const [x, y] = [numberOf(at(figure, 'fDisplayBox', 'x')), numberOf(at(figure, 'fDisplayBox', 'y'))];
    const block = idOf(r.cell);
    if (x === undefined || y === undefined || !block) return [];
    const inner = listOf(figure?.get('fFigures'));
    const image = inner.find((f) => f.name === 'PrintImageFigure');
    for (const f of inner) {
      const [first] = pointsOf(f);
      const last = pointsOf(f).at(-1);
      const connector = objectOf(f.get('fBlockConnector'));
      if (f.name === 'InputIfcFigure' && connector && first) inputY.set(connector, first);
      if (f.name === 'OutputIfcFigure' && last) outputs.set(r.source, last);
    }
    // without a drawing of its connectors: where they usually are
    if (!outputs.has(r.source)) outputs.set(r.source, { x: x + 31, y: y + LINE_DOWN });
    for (const { input } of r.inputs) if (!inputY.has(input)) inputY.set(input, { x: x - LEAD_DOTS, y: y + LINE_DOWN });
    const isBox = r.kind === 'box';
    const height = isBox ? (numberOf(at(image, 'fDisplayBox', 'height')) ?? SYMBOL_DOTS) : SYMBOL_DOTS - 4;
    const corner = toSheet({ x, y });
    return [
      {
        id: ids.get(r.source) ?? '',
        kind: r.kind,
        block,
        name: nameOf(r),
        ...(r.not ? { not: true } : {}),
        ...corner,
        height: round(height * LADDER_MM),
        outY: toSheet({ x, y: outputs.get(r.source)?.y ?? y + LINE_DOWN }).y,
      },
    ];
  });
  const known = new Set(elements.map((e) => e.id));
  const wires = rungs.flatMap((r) =>
    r.inputs.flatMap(({ pin, input, from }) =>
      from.flatMap((source): LadderWire[] => {
        const [start, to] = [source ? (ids.get(source) ?? '') : '', ids.get(r.source) ?? ''];
        if (!known.has(to) || (source && !known.has(start))) return [];
        const figure = lines
          .get(input)
          ?.find((l) => (source ? l.from === source : l.from === undefined || !ids.has(l.from)));
        const end = inputY.get(input);
        const begin = source ? outputs.get(source) : end && { x: RAIL_DOTS, y: end.y };
        const own = figure ? pointsOf(figure.figure) : [];
        const points = own.length > 1 ? own : begin && end ? straight(begin, end) : [];
        // the short lines of the symbols belong to the line here
        const all = [...points, ...(end ? [{ x: end.x + LEAD_DOTS, y: end.y }] : [])];
        const first = all[0];
        const whole = source && first ? [{ x: first.x - LEAD_DOTS, y: first.y }, ...all] : all;
        return [{ from: start, to, pin, points: simple(whole.map(toSheet)) }];
      }),
    ),
  );
  return { elements, wires };
};
