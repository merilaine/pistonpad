import type { Box, Point } from '../geometry.ts';
import { blockBox, LOGIC_GRID, outPlace, pinPlace, pinPlaces } from './logic.ts';
import { linesBelow } from './logicText.ts';
import { crossesBox, route, type Segment, segmentsOf, simplify } from './route.ts';
import type { LogicBlock, LogicProgram } from './types.ts';

/* Lines of a program are always straight: out to the right, one upright piece, and into the next block */

const HALF = LOGIC_GRID / 2;

const isFlat = ([a, b]: Segment): boolean => Math.abs(a.y - b.y) < 0.01;

/** Two lines of different blocks must not run on top of each other */
const covers = (s: Segment, t: Segment): boolean => {
  if (isFlat(s) !== isFlat(t)) return false;
  const [k, l] = isFlat(s) ? (['y', 'x'] as const) : (['x', 'y'] as const);
  if (Math.abs(s[0][k] - t[0][k]) > 0.1) return false;
  const from = Math.max(Math.min(s[0][l], s[1][l]), Math.min(t[0][l], t[1][l]));
  const to = Math.min(Math.max(s[0][l], s[1][l]), Math.max(t[0][l], t[1][l]));
  return to - from > 0.1;
};

/** Things in the way, sorted into stripes of the sheet, so that a line asks only those near it */
class Stripes<T> {
  readonly #size: number;
  readonly #stripes = new Map<number, T[]>();
  constructor(size: number) {
    this.#size = size;
  }
  add(from: number, to: number, thing: T): void {
    for (let i = Math.floor(from / this.#size); i <= Math.floor(to / this.#size); i++) {
      const stripe = this.#stripes.get(i);
      if (stripe) stripe.push(thing);
      else this.#stripes.set(i, [thing]);
    }
  }
  /** Is there one between these two places that says yes? */
  has(from: number, to: number, asks: (thing: T) => boolean): boolean {
    for (let i = Math.floor(from / this.#size); i <= Math.floor(to / this.#size); i++)
      if (this.#stripes.get(i)?.some(asks)) return true;
    return false;
  }
}

interface Obstacle {
  /** The block it belongs to. Its own lines may come closer */
  readonly id: string;
  readonly own: Box;
  readonly others: Box;
}

/** Place a block takes together with its name above and its settings below. Upright lines may stand close beside it */
const room = (b: LogicBlock): Box => {
  const { x0, y0, x1, y1 } = blockBox(b);
  return { x0, x1, y0: y0 - 4.5, y1: y1 + Math.max(1, 0.4 + 3.6 * linesBelow(b)) };
};
/** A line of other blocks does not run along the edge of this one: it would look like a part of it */
const aside = (b: Box): Box => ({ ...b, x0: b.x0 - 1, x1: b.x1 + 1, y1: b.y1 + 0.5 });
/** The small crosses at the inputs that have no line */
const crosses = (b: LogicBlock, joined: ReadonlySet<string>): Box[] =>
  pinPlaces(b)
    .filter((p) => !joined.has(`${b.id}/${p.id}`))
    .map((p) => ({ x0: p.x - 4.4, x1: p.x, y0: p.y - 1.4, y1: p.y + 1.4 }));

/** A line that cannot go straight on looks for a free way above or below the blocks, so far at most */
const CHANNELS = 80;
/** Upright pieces stand so many half steps beside a block. When it is crowded there, further away */
const NEAR = [1, 2, 3, 4];
const FAR = Array.from({ length: 12 }, (_, i) => i + 1);

/** Ways of all lines, with both ends, by the id of the line */
export const routeProgram = (program: LogicProgram): Map<string, Point[]> => {
  const blocks = new Map(program.blocks.map((b) => [b.id, b]));
  const joined = new Set(program.wires.map((w) => `${w.to}/${w.pin}`));
  const rooms = program.blocks.map((b) => ({ id: b.id, own: room(b), others: aside(room(b)) }));
  const marks = program.blocks.flatMap((b) => crosses(b, joined));
  const obstacles: Obstacle[] = [...rooms, ...marks.map((m) => ({ id: '', own: m, others: m }))];
  // a flat line meets what stands in its row, an upright one what stands in its column
  const rows = new Stripes<Obstacle>(20);
  const upright = new Stripes<Obstacle>(20);
  for (const o of obstacles) {
    rows.add(o.others.y0, o.others.y1, o);
    upright.add(o.others.x0, o.others.x1, o);
  }
  const flatLines = new Stripes<{ readonly source: string; readonly segment: Segment }>(2);
  const uprightLines = new Stripes<{ readonly source: string; readonly segment: Segment }>(2);
  const out = new Map<string, Point[]>();
  const columns = new Map<string, number[]>();
  // straight lines and those that the user has put himself come first, the others make room for them
  const rank = (w: LogicProgram['wires'][number]): number => {
    const [a, b] = [blocks.get(w.from), blocks.get(w.to)];
    const [from, to] = [a && outPlace(a), b && pinPlace(b, w.pin)];
    return from && to && from.y === to.y && to.x > from.x ? 0 : w.x === undefined ? 2 : 1;
  };
  for (const w of program.wires.toSorted((a, b) => rank(a) - rank(b))) {
    const [a, b] = [blocks.get(w.from), blocks.get(w.to)];
    const [from, to] = [a && outPlace(a), b && pinPlace(b, w.pin)];
    if (!from || !to) continue;
    const boxOf = (o: Obstacle): Box => (o.id === w.from || o.id === w.to ? o.own : o.others);
    const isFreeOf = (points: readonly Point[], hasLines: boolean): boolean =>
      segmentsOf(points).every((s) => {
        const at = isFlat(s) ? s[0].y : s[0].x;
        const [things, lines] = isFlat(s) ? [rows, flatLines] : [upright, uprightLines];
        return (
          !(hasLines && lines.has(at - 0.1, at + 0.1, (l) => l.source !== w.from && covers(s, l.segment))) &&
          !things.has(at, at, (o) => crossesBox(s, boxOf(o)))
        );
      });
    const isFree = (points: readonly Point[]): boolean => isFreeOf(points, true);
    const bent = (x: number): Point[] => simplify([from, { x, y: from.y }, { x, y: to.y }, to]);
    const own = columns.get(w.from) ?? [];
    const middle = (from.x + to.x) / 2;
    const candidates: number[] = [];
    for (let x = from.x + HALF; x <= to.x - HALF + 0.01; x += HALF) candidates.push(x);
    // branches of one signal bend at the same place, otherwise in the middle between the blocks
    candidates.sort((p, q) => Math.abs(p - middle) - Math.abs(q - middle) || p - q);
    const known = own.filter((x) => x > from.x && x < to.x);
    const isStraight = from.y === to.y && to.x > from.x && isFree([from, to]);
    const chosen =
      w.x !== undefined && w.x > from.x && w.x < to.x ? w.x : [...known, ...candidates].find((x) => isFree(bent(x)));
    const points = isStraight
      ? [from, to]
      : chosen !== undefined
        ? bent(chosen)
        : (around(from, to, own, NEAR, isFree) ??
          around(from, to, own, FAR, isFree) ??
          // so full that two lines have to share a piece: still not through a block
          around(from, to, own, FAR, (way) => isFreeOf(way, false)) ??
          simplify([from, ...route({ at: from, dir: 'r' }, { at: to, dir: 'l' }, obstacles.map(boxOf)), to]));
    const bend = points.length > 2 ? points[1] : undefined;
    if (bend) columns.set(w.from, [...own, bend.x]);
    for (const segment of segmentsOf(points)) {
      const [k, lines] = isFlat(segment) ? (['y', flatLines] as const) : (['x', uprightLines] as const);
      lines.add(segment[0][k], segment[0][k], { source: w.from, segment });
    }
    out.set(w.id, points);
  }
  return out;
};

/** Out, up or down, along a free row, up or down, and in: also back to a block that stands further left */
const around = (
  from: Point,
  to: Point,
  own: readonly number[],
  steps: readonly number[],
  isFree: (points: readonly Point[]) => boolean,
): Point[] | undefined => {
  const near = steps.map((i) => i * HALF);
  const starts = [...new Set([...own.filter((x) => x > from.x), ...near.map((d) => from.x + d)])].filter((x) =>
    isFree([from, { x, y: from.y }]),
  );
  const ends = near.map((d) => to.x - d).filter((x) => isFree([{ x, y: to.y }, to]));
  const middle = Math.round((from.y + to.y) / 2 / HALF) * HALF;
  for (let i = 0; i <= CHANNELS; i++)
    for (const y of i === 0 ? [middle] : [middle + i * HALF, middle - i * HALF]) {
      const last = ends.filter((x) =>
        isFree([
          { x, y },
          { x, y: to.y },
        ]),
      );
      if (last.length === 0) continue;
      for (const a of starts) {
        if (
          !isFree([
            { x: a, y: from.y },
            { x: a, y },
          ])
        )
          continue;
        const b = last.find((x) =>
          isFree([
            { x: a, y },
            { x, y },
          ]),
        );
        if (b !== undefined)
          return simplify([from, { x: a, y: from.y }, { x: a, y }, { x: b, y }, { x: b, y: to.y }, to]);
      }
    }
  return undefined;
};

/** Points where a signal branches: a bend of one line lies on another one of the same block */
export const branchPoints = (program: LogicProgram, ways: ReadonlyMap<string, readonly Point[]>): Point[] => {
  const found = new Map<string, Point>();
  for (const source of new Set(program.wires.map((w) => w.from))) {
    const all = program.wires.filter((w) => w.from === source).map((w) => ways.get(w.id) ?? []);
    const points = all.flatMap((p) => p.slice(1, -1));
    const segments = all.flatMap(segmentsOf);
    for (const p of points) {
      // directions in which a line leaves this point
      const sides = new Set<string>();
      for (const [a, b] of segments) {
        const onIt =
          Math.min(a.x, b.x) - 0.01 <= p.x &&
          p.x <= Math.max(a.x, b.x) + 0.01 &&
          Math.min(a.y, b.y) - 0.01 <= p.y &&
          p.y <= Math.max(a.y, b.y) + 0.01;
        if (!onIt) continue;
        for (const q of [a, b]) {
          if (q.x > p.x + 0.01) sides.add('r');
          if (q.x < p.x - 0.01) sides.add('l');
          if (q.y > p.y + 0.01) sides.add('d');
          if (q.y < p.y - 0.01) sides.add('u');
        }
      }
      if (sides.size > 2) found.set(`${p.x}/${p.y}`, p);
    }
  }
  return [...found.values()];
};
