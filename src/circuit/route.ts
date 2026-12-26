import { type Box, type Dir, dirVector, GRID_MM, type Point, round, samePoint, snap } from '../geometry.ts';

export interface RouteEnd {
  readonly at: Point;
  /** undefined: the line may leave in any direction, as from a point on another line */
  readonly dir?: Dir | undefined;
}

export type Segment = readonly [Point, Point];

const ALL: readonly Dir[] = ['u', 'r', 'd', 'l'];
const BEND_COST = 9;
const HIT_COST = 400;
const OVERLAP_COST = 60;

/** Removes doubled points and points in the middle of a straight piece */
export const simplify = (points: readonly Point[]): Point[] => {
  const out: Point[] = [];
  for (const raw of points) {
    const p = { x: round(raw.x), y: round(raw.y) };
    const last = out[out.length - 1];
    if (last && samePoint(last, p)) continue;
    const before = out[out.length - 2];
    if (last && before) {
      const vertical = Math.abs(before.x - last.x) < 0.01 && Math.abs(last.x - p.x) < 0.01;
      const horizontal = Math.abs(before.y - last.y) < 0.01 && Math.abs(last.y - p.y) < 0.01;
      if (vertical || horizontal) out.pop();
      if (out.length === 1 && samePoint(before, p)) continue;
    }
    out.push(p);
  }
  return out;
};

export const segmentsOf = (points: readonly Point[]): Segment[] =>
  points.slice(1).map((p, i) => [points[i] ?? p, p] as const);

export const crossesBox = ([a, b]: Segment, box: Box): boolean => {
  const k = 0.35;
  return (
    Math.max(a.x, b.x) > box.x0 + k &&
    Math.min(a.x, b.x) < box.x1 - k &&
    Math.max(a.y, b.y) > box.y0 + k &&
    Math.min(a.y, b.y) < box.y1 - k
  );
};

const overlapLength = ([a, b]: Segment, [c, d]: Segment): number => {
  const flat = (p: Point, q: Point): boolean => Math.abs(p.y - q.y) < 0.01;
  if (flat(a, b) && flat(c, d) && Math.abs(a.y - c.y) < 0.6) {
    return Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x));
  }
  if (!flat(a, b) && !flat(c, d) && Math.abs(a.x - c.x) < 0.6) {
    return Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
  }
  return 0;
};

/**
 * Finds a right-angled way between two ends: short, with few bends, around parts and not on top of other lines.
 * Returns only the bends, without the ends themselves.
 */
export const route = (
  a: RouteEnd,
  b: RouteEnd,
  parts: readonly Box[] = [],
  lines: readonly Segment[] = [],
): Point[] => {
  let best: Point[] = [];
  let bestCost = Infinity;
  const near = parts.filter((p) => {
    const pad = 15;
    return (
      p.x1 > Math.min(a.at.x, b.at.x) - pad &&
      p.x0 < Math.max(a.at.x, b.at.x) + pad &&
      p.y1 > Math.min(a.at.y, b.at.y) - pad &&
      p.y0 < Math.max(a.at.y, b.at.y) + pad
    );
  });

  const consider = (points: readonly Point[], da: Dir, db: Dir): void => {
    const full = [a.at, ...points, b.at];
    const way = simplify(full);
    let cost = 0;
    const segs = segmentsOf(way);
    if (segs.some(([p, q]) => Math.abs(p.x - q.x) > 0.01 && Math.abs(p.y - q.y) > 0.01)) return;
    for (const s of segs) cost += Math.abs(s[0].x - s[1].x) + Math.abs(s[0].y - s[1].y);
    cost += BEND_COST * Math.max(0, way.length - 2);
    // a bend looks better away from the port
    const [first, last] = [segs[0], segs[segs.length - 1]];
    if (segs.length > 1)
      for (const s of [first, last])
        if (s && Math.abs(s[0].x - s[1].x) + Math.abs(s[0].y - s[1].y) < 2 * GRID_MM - 0.01) cost += 2;
    if (cost >= bestCost) return;
    // the line must leave and enter in the direction of the ports and never turn back over itself
    const goes = (p: Point | undefined, q: Point | undefined, d: Dir): boolean => {
      if (!p || !q) return true;
      const v = dirVector(d);
      return (q.x - p.x) * v.x + (q.y - p.y) * v.y > 0;
    };
    if (!goes(way[0], way[1], da)) cost += 300;
    if (!goes(way[way.length - 1], way[way.length - 2], db)) cost += 300;
    for (let i = 2; i < full.length; i++) {
      const [p, q, r] = [full[i - 2], full[i - 1], full[i]];
      if (p && q && r && (q.x - p.x) * (r.x - q.x) + (q.y - p.y) * (r.y - q.y) < -0.01) cost += 300;
    }
    for (const s of segs) {
      for (const box of near) if (crossesBox(s, box)) cost += HIT_COST;
      for (const l of lines) if (overlapLength(s, l) > 0.5) cost += OVERLAP_COST;
      if (cost >= bestCost) return;
    }
    bestCost = cost;
    best = way.slice(1, -1);
  };

  for (const da of a.dir ? [a.dir] : ALL) {
    for (const db of b.dir ? [b.dir] : ALL) {
      const va = dirVector(da);
      const vb = dirVector(db);
      const pa = { x: a.at.x + va.x * GRID_MM, y: a.at.y + va.y * GRID_MM };
      const pb = { x: b.at.x + vb.x * GRID_MM, y: b.at.y + vb.y * GRID_MM };
      const xs = new Set([pa.x, pb.x, snap((pa.x + pb.x) / 2, GRID_MM)]);
      const ys = new Set([pa.y, pb.y, snap((pa.y + pb.y) / 2, GRID_MM)]);
      for (const p of near) {
        xs.add(snap(p.x0 - GRID_MM, GRID_MM)).add(snap(p.x1 + GRID_MM, GRID_MM));
        ys.add(snap(p.y0 - GRID_MM, GRID_MM)).add(snap(p.y1 + GRID_MM, GRID_MM));
      }
      consider([], da, db);
      consider([pa, { x: pb.x, y: pa.y }, pb], da, db);
      consider([pa, { x: pa.x, y: pb.y }, pb], da, db);
      for (const x of xs) consider([pa, { x, y: pa.y }, { x, y: pb.y }, pb], da, db);
      for (const y of ys) consider([pa, { x: pa.x, y }, { x: pb.x, y }, pb], da, db);
      for (const x of xs) {
        for (const y of ys) {
          consider([pa, { x, y: pa.y }, { x, y }, { x: pb.x, y }, pb], da, db);
          consider([pa, { x: pa.x, y }, { x, y }, { x, y: pb.y }, pb], da, db);
        }
      }
    }
  }
  // a straight line between ends that are not on one axis is never right-angled
  if (best.length === 0 && Math.abs(a.at.x - b.at.x) > 0.01 && Math.abs(a.at.y - b.at.y) > 0.01) {
    return [{ x: a.at.x, y: b.at.y }];
  }
  return best;
};

/** Keeps a hand-made line right-angled after one of its ends has moved */
export const followEnds = (
  from: Point,
  points: readonly Point[],
  to: Point,
  oldFrom: Point,
  oldTo: Point,
): Point[] | null => {
  if (points.length === 0) {
    return Math.abs(from.x - to.x) < 0.01 || Math.abs(from.y - to.y) < 0.01 ? [] : null;
  }
  const next = points.map((p) => ({ x: p.x, y: p.y }));
  const first = next[0];
  const last = next[next.length - 1];
  const firstOld = points[0];
  const lastOld = points[points.length - 1];
  if (!first || !last || !firstOld || !lastOld) return null;
  if (Math.abs(oldFrom.x - firstOld.x) < 0.01) first.x = from.x;
  else first.y = from.y;
  if (Math.abs(oldTo.x - lastOld.x) < 0.01) last.x = to.x;
  else last.y = to.y;
  return next;
};
