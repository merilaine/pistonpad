/** Grid step of the sheet in millimetres. ISO 1219 calls it the module. */
export const GRID_MM = 2.5;
/** Symbols are drawn in units of 1/6 of the grid step. */
export const UNITS_PER_GRID = 6;
export const UNIT_MM = GRID_MM / UNITS_PER_GRID;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Side a port looks to: up, right, down, left */
export type Dir = 'u' | 'r' | 'd' | 'l';
export type Rotation = 0 | 90 | 180 | 270;

const DIRS: readonly Dir[] = ['u', 'r', 'd', 'l'];

export const dirVector = (dir: Dir): Point =>
  ({ u: { x: 0, y: -1 }, r: { x: 1, y: 0 }, d: { x: 0, y: 1 }, l: { x: -1, y: 0 } })[dir];

export const samePoint = (a: Point, b: Point): boolean => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;

export const snap = (value: number, step: number): number =>
  step > 0 ? round(Math.round(value / step) * step) : round(value);

export const round = (value: number): number => {
  const r = Math.round(value * 1000) / 1000;
  return r === 0 ? 0 : r;
};

/** Mirror first (left to right), then rotate clockwise around the origin */
export const transformPoint = (p: Point, rotation: Rotation, mirrored: boolean): Point => {
  const x = mirrored ? -p.x : p.x;
  const { y } = p;
  if (rotation === 90) return { x: round(-y), y: round(x) };
  if (rotation === 180) return { x: round(-x), y: round(-y) };
  if (rotation === 270) return { x: round(y), y: round(-x) };
  return { x: round(x), y: round(y) };
};

export const transformDir = (dir: Dir, rotation: Rotation, mirrored: boolean): Dir => {
  const m = mirrored && dir === 'l' ? 'r' : mirrored && dir === 'r' ? 'l' : dir;
  return DIRS[(DIRS.indexOf(m) + rotation / 90) % 4] ?? m;
};

export const transformBox = (b: Box, rotation: Rotation, mirrored: boolean): Box => {
  const a = transformPoint({ x: b.x0, y: b.y0 }, rotation, mirrored);
  const c = transformPoint({ x: b.x1, y: b.y1 }, rotation, mirrored);
  return boxOf([a, c]);
};

export const boxOf = (points: readonly Point[]): Box => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
};

export const moveBox = (b: Box, p: Point): Box => ({ x0: b.x0 + p.x, y0: b.y0 + p.y, x1: b.x1 + p.x, y1: b.y1 + p.y });

export const joinBoxes = (boxes: readonly Box[]): Box | undefined =>
  boxes.length === 0
    ? undefined
    : boxOf(
        boxes.flatMap((b) => [
          { x: b.x0, y: b.y0 },
          { x: b.x1, y: b.y1 },
        ]),
      );

export const boxesTouch = (a: Box, b: Box): boolean => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
