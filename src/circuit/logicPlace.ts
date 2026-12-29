import { type Box, snap } from '../geometry.ts';
import { blockBox, LOGIC_GRID, outRow } from './logic.ts';
import { linesBelow } from './logicText.ts';
import { sheetOf } from './sheet.ts';
import type { LogicBlock, Sheet, SheetFormat } from './types.ts';

/* Finds room for a program that was drawn somewhere else, with blocks of another size */

/** Free place on every side of the paper */
const EDGE_MM = 15;
/** Between two blocks in one row, so that lines can turn between them */
const GAP_X = 10;
const GAP_Y = 2.5;
/** Each round moves one pair apart */
const ROUNDS = 3000;
/** The longest sheet of a program */
export const PROGRAM_MOST_MM = 20_000;

/** A block with its name above and its settings below */
const areaOf = (b: LogicBlock): Box => {
  const box = blockBox(b);
  return { ...box, y0: box.y0 - 5, y1: box.y1 + 3.6 * linesBelow(b) };
};

const up = (v: number): number => Math.ceil(v / LOGIC_GRID - 1e-6) * LOGIC_GRID;

/** Moves blocks apart that lie on each other. Whole rows and columns move, so blocks that stood in line stay in line */
const spread = (blocks: readonly LogicBlock[]): LogicBlock[] => {
  let now = [...blocks];
  for (let round = 0; round < ROUNDS; round++) {
    const areas = now.map(areaOf);
    let step:
      | { readonly axis: 'x' | 'y'; readonly from: number; readonly by: number; readonly only?: string }
      | undefined;
    for (let i = 0; i < now.length && !step; i++)
      for (let j = i + 1; j < now.length && !step; j++) {
        const [p, q, a, b] = [now[i], now[j], areas[i], areas[j]];
        if (!p || !q || !a || !b) continue;
        const right = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + GAP_X;
        const down = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + GAP_Y;
        if (right <= 0 || down <= 0) continue;
        const [x, y] = [p.x !== q.x, p.y !== q.y];
        if (x && (right <= down || !y)) step = { axis: 'x', from: Math.max(p.x, q.x), by: up(right) };
        else if (y) step = { axis: 'y', from: Math.max(p.y, q.y), by: up(down) };
        else step = { axis: 'y', from: q.y, by: up(down), only: q.id };
      }
    if (!step) break;
    const { axis, from, by, only } = step;
    now = now.map((b) => ((only ? b.id === only : b[axis] >= from) ? { ...b, [axis]: b[axis] + by } : b));
  }
  return now;
};

const FORMATS: readonly Exclude<SheetFormat, 'custom' | 'Letter'>[] = ['A4', 'A3', 'A2', 'A1', 'A0'];

/** The smallest sheet of paper on which so much has room. Above "most" the sheet is just as large as needed */
export const paperFor = (widthMm: number, heightMm: number, most: (typeof FORMATS)[number] = 'A0'): Sheet =>
  FORMATS.slice(0, FORMATS.indexOf(most) + 1)
    .map((f) => sheetOf(f, true))
    .find((s) => s.widthMm >= widthMm && s.heightMm >= heightMm) ??
  sheetOf('custom', true, Math.min(5000, up(widthMm)), Math.min(PROGRAM_MOST_MM, up(heightMm)));

/**
 * x and y of the blocks are here the place of the output, in the units of the other program.
 * Afterwards they are upper left corners on the grid, and nothing lies on something else.
 */
export const placeBlocks = (
  blocks: readonly LogicBlock[],
  scale: { readonly x: number; readonly y: number },
): { readonly blocks: LogicBlock[]; readonly sheet: Sheet } => {
  const spaced = spread(
    blocks.map((b) => ({
      ...b,
      x: snap(b.x * scale.x, LOGIC_GRID),
      y: snap(b.y * scale.y, LOGIC_GRID) - outRow(b) * LOGIC_GRID,
    })),
  );
  const areas = spaced.map(areaOf);
  const left = up(EDGE_MM + LOGIC_GRID) - Math.min(...areas.map((a) => a.x0));
  const top = up(EDGE_MM) - Math.min(...spaced.map((b) => b.y - 5));
  return {
    blocks: spaced.map((b) => ({ ...b, x: b.x + left, y: b.y + top })),
    sheet: paperFor(
      Math.max(0, ...areas.map((a) => a.x1)) + left + EDGE_MM,
      Math.max(0, ...areas.map((a) => a.y1)) + top + EDGE_MM,
      'A3',
    ),
  };
};
