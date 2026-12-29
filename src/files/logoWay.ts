import type { Point } from '../geometry.ts';

/*
 * Finds ways for the lines of a drawing in LOGO!Soft Comfort. That program knows two shapes only: to the right with one
 * upright piece, and back with two. Any other line it makes simpler by itself, straight through the blocks. Where neither
 * has room, the line is cut into two pieces with an arrow at each.
 */

export interface Area {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
interface Piece extends Area {
  readonly from: unknown;
}

export const isOver = (a: Area, b: Area): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Longer lines are hard to follow, arrows with names are easier */
const FAR = { right: 700, back: 260, y: 300 };
/** Upright pieces of different lines stand so far from each other */
const APART = 4;
const ARROW = { w: 15 };
/** An arrow with its name above it */
const SPOT = { w: 62, up: 18, down: 7 };

const piecesOf = (way: readonly Point[], from: unknown): Piece[] =>
  way.slice(1).flatMap((p, i) => {
    const q = way[i];
    if (!q || (p.x === q.x && p.y === q.y)) return [];
    return [{ from, x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y) }];
  });

export class Ways {
  /** Bodies of the blocks: no line goes through them */
  private readonly bodies: Area[] = [];
  private readonly pieces: Piece[] = [];
  /** Arrows with their names */
  private readonly spots: Area[] = [];

  block(corner: Point, size: { readonly w: number; readonly h: number }): void {
    this.bodies.push({ x0: corner.x - 1, x1: corner.x + size.w + 1, y0: corner.y - 1, y1: corner.y + size.h + 1 });
  }
  /** Words that no arrow may cover */
  words(area: Area): void {
    this.spots.push(area);
  }
  line(way: readonly Point[], from: unknown): void {
    this.pieces.push(...piecesOf(way, from));
  }

  private isFree(way: readonly Point[], from: unknown): boolean {
    return piecesOf(way, from).every(
      (p) =>
        !this.bodies.some((b) => p.x0 < b.x1 && b.x0 < p.x1 + 0.1 && p.y0 < b.y1 && b.y0 < p.y1 + 0.1) &&
        !this.pieces.some((o) => {
          if (o.from === from) return false;
          const [isUpright, isOther] = [p.x0 === p.x1, o.x0 === o.x1];
          if (isUpright !== isOther) return false;
          return isUpright
            ? Math.abs(p.x0 - o.x0) < APART && p.y0 < o.y1 && o.y0 < p.y1
            : Math.abs(p.y0 - o.y0) < 2 && p.x0 < o.x1 && o.x0 < p.x1;
        }),
    );
  }

  /** The way from an output to an input, or nothing when it would be too long or has no room */
  find(a: Point, z: Point, from: unknown, isAnyLength = false): Point[] | undefined {
    if (!isAnyLength && Math.abs(a.y - z.y) > FAR.y) return undefined;
    if (z.x > a.x + 2) {
      if (!isAnyLength && z.x - a.x > FAR.right) return undefined;
      for (let x = z.x - 5; x > a.x; x -= APART) {
        const way = [a, { x, y: a.y }, { x, y: z.y }, z];
        if (this.isFree(way, from)) return way;
      }
      return undefined;
    }
    if (!isAnyLength && a.x - z.x > FAR.back) return undefined;
    const middle = (a.y + z.y) / 2;
    const levels = Array.from({ length: 40 }, (_, i) => Math.round(middle + (i % 2 ? 1 : -1) * 10 * Math.ceil(i / 2)));
    for (const y of levels)
      for (const right of [4, 8, 12, 16, 20])
        for (const left of [5, 9, 13, 17, 21]) {
          const [x1, x2] = [a.x + right, z.x - left];
          const way = [a, { x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: z.y }, z];
          if (y > 5 && this.isFree(way, from)) return way;
        }
    return undefined;
  }

  /** A free place for the arrow behind an output ("start") or before an input. The point is where its line ends */
  arrow(pin: Point, isStart: boolean, from: unknown): { readonly at: Point; readonly way: Point[] } {
    const spotOf = (at: Point): Area => ({
      x0: isStart ? at.x : at.x - ARROW.w - 4,
      x1: isStart ? at.x + SPOT.w : at.x - ARROW.w + SPOT.w - 8,
      y0: at.y - SPOT.up,
      y1: at.y + SPOT.down,
    });
    const wayTo = (at: Point): Point[] => {
      const [p, q] = isStart ? [pin, at] : [at, pin];
      const x = isStart ? p.x + 5 : q.x - 5;
      return [p, { x, y: p.y }, { x, y: q.y }, q];
    };
    const rows = Array.from({ length: 41 }, (_, i) => (i % 2 ? 1 : -1) * 5 * Math.ceil(i / 2));
    const columns = [12, 16, 24, 40, 75, 90];
    const places = columns.flatMap((dx) => rows.map((dy) => ({ dx, dy, cost: dx + 2 * Math.abs(dy) })));
    const free = places
      .toSorted((p, q) => p.cost - q.cost)
      .map(({ dx, dy }) => ({ x: pin.x + (isStart ? dx : -dx), y: pin.y + dy }))
      .find((at) => {
        const spot = spotOf(at);
        const isOn = (area: Area, p: Piece): boolean =>
          p.x0 < area.x1 && area.x0 < p.x1 + 0.1 && p.y0 < area.y1 && area.y0 < p.y1 + 0.1;
        // the arrow itself does not lie on a line, not even on one with the same signal
        const own = {
          x0: at.x + (isStart ? 1 : -ARROW.w),
          x1: at.x + (isStart ? ARROW.w : -1),
          y0: at.y - 5,
          y1: at.y + 5,
        };
        return (
          at.y > 20 &&
          at.x > 20 &&
          !this.bodies.some((b) => isOver(spot, b)) &&
          !this.spots.some((s) => isOver(spot, s)) &&
          !this.pieces.some((p) => isOn(p.from === from ? own : spot, p)) &&
          this.isFree(wayTo(at), from)
        );
      });
    const at = free ?? { x: pin.x + (isStart ? 12 : -12), y: pin.y };
    const way = wayTo(at);
    this.spots.push(spotOf(at));
    this.line(way, from);
    return { at, way };
  }
}
