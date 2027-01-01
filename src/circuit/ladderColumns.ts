import { elementBox, LADDER_EDGE, ladderSize, RAIL_X } from './ladder.ts';
import type { Ladder, LadderElement, LadderWire } from './types.ts';

/*
 * A ladder diagram of many metres in columns side by side, as on the pages of a newspaper. It is only another way to
 * look at it: the program and its diagram stay as they are.
 */

/** The rail of one column */
export interface LadderRail {
  readonly x: number;
  readonly y0: number;
  readonly y1: number;
}
export interface LadderPage extends Ladder {
  readonly rails: readonly LadderRail[];
}

/** Contacts and coils that are joined by lines. It is never cut */
interface Rung {
  top: number;
  bottom: number;
  right: number;
  readonly elements: LadderElement[];
  readonly wires: LadderWire[];
}

/** So many times higher than wide is a strip */
const STRIP = 3;
/** Words above a symbol and below the last one of a column */
const [ABOVE, BELOW] = [11, 24];
const GAP = 16;
/** Width to height of the whole picture: about that of a monitor */
const SHAPE = 1.6;
const MOST = 12;

const rungsOf = (ladder: Ladder): Rung[] => {
  const parent = new Map(ladder.elements.map((e) => [e.id, e.id]));
  const root = (id: string): string => {
    let k = id;
    for (let up = parent.get(k); up !== undefined && up !== k; up = parent.get(k)) k = up;
    return k;
  };
  for (const w of ladder.wires) if (parent.has(w.from) && parent.has(w.to)) parent.set(root(w.from), root(w.to));
  const groups = new Map<string, Rung>();
  const rungAt = (id: string): Rung => {
    const key = root(id);
    const rung = groups.get(key) ?? { top: Infinity, bottom: -Infinity, right: 0, elements: [], wires: [] };
    groups.set(key, rung);
    return rung;
  };
  const reach = (rung: Rung, x: number, y0: number, y1: number): void => {
    rung.top = Math.min(rung.top, y0);
    rung.bottom = Math.max(rung.bottom, y1);
    rung.right = Math.max(rung.right, x);
  };
  for (const e of ladder.elements) {
    const rung = rungAt(e.id);
    const box = elementBox(e);
    rung.elements.push(e);
    reach(rung, box.x1, box.y0, box.y1);
  }
  for (const w of ladder.wires) {
    const rung = rungAt(w.to);
    rung.wires.push(w);
    for (const p of w.points) reach(rung, p.x, p.y, p.y);
  }
  // rungs that stand in each other stay together
  const rungs: Rung[] = [];
  for (const r of [...groups.values()].toSorted((a, b) => a.top - b.top)) {
    const last = rungs.at(-1);
    if (last && r.top - ABOVE < last.bottom) {
      last.bottom = Math.max(last.bottom, r.bottom);
      last.right = Math.max(last.right, r.right);
      last.elements.push(...r.elements);
      last.wires.push(...r.wires);
    } else rungs.push(r);
  }
  return rungs;
};

/** Fills columns one after another, none higher than the given height unless one rung is */
const fill = (rungs: readonly Rung[], height: number): Rung[][] => {
  const columns: Rung[][] = [];
  for (const r of rungs) {
    const column = columns.at(-1);
    if (column?.[0] && r.bottom - column[0].top <= height) column.push(r);
    else columns.push([r]);
  }
  return columns;
};

/** The lowest columns, at most so many */
const inEqual = (rungs: readonly Rung[], count: number): Rung[][] => {
  let [low, high] = [0, (rungs.at(-1)?.bottom ?? 0) - (rungs[0]?.top ?? 0)];
  while (high - low > 1) {
    const middle = (low + high) / 2;
    if (fill(rungs, middle).length <= count) high = middle;
    else low = middle;
  }
  return fill(rungs, high);
};

const pageOf = (ladder: Ladder, rungs: readonly Rung[], count: number): LadderPage => {
  const top = rungs[0]?.top ?? 0;
  const elements: LadderElement[] = [];
  const wires: LadderWire[] = [];
  const rails: LadderRail[] = [];
  let left = 0;
  for (const column of inEqual(rungs, count)) {
    const up = (column[0]?.top ?? 0) - top;
    for (const rung of column) {
      elements.push(...rung.elements.map((e) => ({ ...e, x: e.x + left, y: e.y - up, outY: e.outY - up })));
      wires.push(...rung.wires.map((w) => ({ ...w, points: w.points.map((p) => ({ x: p.x + left, y: p.y - up })) })));
    }
    const bottom = Math.max(...column.map((r) => r.bottom)) - up;
    rails.push({ x: RAIL_X + left, y0: LADDER_EDGE / 2, y1: bottom + 6 });
    left += Math.max(...column.map((r) => r.right)) - RAIL_X + GAP;
  }
  return { of: ladder.of, elements, wires, rails };
};

const pages = new WeakMap<Ladder, Map<number, LadderPage>>();
/** The diagram in at most so many columns */
export const inColumns = (ladder: Ladder, count: number): LadderPage => {
  const known = pages.get(ladder) ?? new Map<number, LadderPage>();
  pages.set(ladder, known);
  const page = known.get(count) ?? pageOf(ladder, rungsOf(ladder), count);
  known.set(count, page);
  return page;
};

export const pageSize = (page: LadderPage): { readonly widthMm: number; readonly heightMm: number } => {
  const { widthMm } = ladderSize(page);
  return { widthMm, heightMm: Math.max(60, ...page.rails.map((r) => r.y1)) + BELOW };
};

/** true for a diagram that is much higher than wide */
export const isStrip = (ladder: Ladder): boolean => {
  const { widthMm, heightMm } = ladderSize(ladder);
  return heightMm > STRIP * widthMm;
};

/** As many columns as make the whole about as wide as a monitor */
export const wholePage = (ladder: Ladder): LadderPage => {
  let best = inColumns(ladder, 1);
  let off = Infinity;
  for (let n = 1; n <= MOST; n++) {
    const page = inColumns(ladder, n);
    const { widthMm, heightMm } = pageSize(page);
    const away = Math.abs(Math.log(widthMm / heightMm / SHAPE));
    if (away < off) [best, off] = [page, away];
  }
  return best;
};

/** As many columns as have room beside each other */
export const pageFor = (ladder: Ladder, widthMm: number): LadderPage => {
  for (let n = MOST; n > 1; n--) {
    const page = inColumns(ladder, n);
    if (pageSize(page).widthMm <= widthMm) return page;
  }
  return inColumns(ladder, 1);
};
