import type { Draft } from 'immer';
import { type Box, boxesTouch, boxOf, GRID_MM, joinBoxes, moveBox, type Point, snap } from '../geometry.ts';
import { linePoints, moveItems, newId } from './edit.ts';
import { partBox } from './parts.ts';
import { MARGIN_MM, onSheet, type PlacedSheet, stampBox } from './sheet.ts';
import type { Circuit } from './types.ts';

/** Several things at once: one under another, with equal gaps, joined into a group */

export const ARRANGEMENTS = ['left', 'centre', 'right', 'top', 'middle', 'bottom', 'gapsAcross', 'gapsDown'] as const;
export type Arrangement = (typeof ARRANGEMENTS)[number];

interface Item {
  readonly id: string;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  /** Point the symbol is drawn around: its ports are on the grid when this one is */
  readonly at: Point;
}

const itemsOf = (circuit: Circuit, ids: ReadonlySet<string>): Item[] => [
  ...circuit.parts.filter((p) => ids.has(p.id)).map((p) => ({ id: p.id, ...partBox(p), at: { x: p.x, y: p.y } })),
  ...circuit.figures
    .filter((f) => ids.has(f.id))
    .map((f) => ({
      id: f.id,
      x0: f.x,
      y0: f.y,
      x1: f.x + f.w,
      y1: f.y + f.h,
      at: { x: f.x + f.w / 2, y: f.y + f.h / 2 },
    })),
];

/** The first selected thing stays, the others come to its line */
export const arrange = (d: Draft<Circuit>, selection: readonly string[], how: Arrangement): void => {
  const items = itemsOf(d as Circuit, new Set(selection));
  const first = items.find((i) => i.id === selection[0]) ?? items[0];
  if (!first || items.length < 2) return;
  const go = (item: Item, dx: number, dy: number): void =>
    moveItems(d, new Set([item.id]), snap(dx, GRID_MM), snap(dy, GRID_MM));
  if (how === 'gapsAcross' || how === 'gapsDown') {
    const axis = how === 'gapsAcross' ? 'x' : 'y';
    const sorted = items.toSorted((a, b) => a.at[axis] - b.at[axis]);
    const [start, end] = [sorted[0]?.at[axis] ?? 0, sorted.at(-1)?.at[axis] ?? 0];
    sorted.forEach((item, i) => {
      const shift = start + ((end - start) * i) / (sorted.length - 1) - item.at[axis];
      go(item, axis === 'x' ? shift : 0, axis === 'y' ? shift : 0);
    });
    return;
  }
  for (const item of items) {
    if (item === first) continue;
    if (how === 'left') go(item, first.x0 - item.x0, 0);
    else if (how === 'centre') go(item, first.at.x - item.at.x, 0);
    else if (how === 'right') go(item, first.x1 - item.x1, 0);
    else if (how === 'top') go(item, 0, first.y0 - item.y0);
    else if (how === 'middle') go(item, 0, first.at.y - item.at.y);
    else go(item, 0, first.y1 - item.y1);
  }
};

const members = (d: Draft<Circuit>): { id: string; group?: string | undefined }[] => [...d.parts, ...d.figures];

/** Things of one group are selected, moved and copied together */
export const group = (d: Draft<Circuit>, ids: ReadonlySet<string>): void => {
  const id = newId('g');
  for (const item of members(d)) if (ids.has(item.id)) item.group = id;
};

export const ungroup = (d: Draft<Circuit>, ids: ReadonlySet<string>): void => {
  for (const item of members(d)) if (ids.has(item.id)) delete item.group;
};

/** The chosen things with everything that is in a group with them */
export const withGroups = (circuit: Circuit, ids: readonly string[]): string[] => {
  const all = [...circuit.parts, ...circuit.figures];
  const chosen = new Set(ids);
  const groups = new Set(all.flatMap((i) => (i.group && chosen.has(i.id) ? [i.group] : [])));
  if (groups.size === 0) return [...ids];
  return [...new Set([...ids, ...all.filter((i) => i.group && groups.has(i.group)).map((i) => i.id)])];
};

export const boundsOf = (circuit: Circuit) =>
  boxOf(
    itemsOf(circuit, new Set([...circuit.parts, ...circuit.figures].map((i) => i.id))).flatMap((b) => [
      { x: b.x0, y: b.y0 },
      { x: b.x1, y: b.y1 },
    ]),
  );

/** Room for names between a piece that is put in and what is already there */
const GAP_MM = 7.5;

const taken = (circuit: Circuit): Box[] => [
  ...circuit.parts.map(partBox),
  ...circuit.figures.map((f) => ({ x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.h })),
  ...circuit.lines.flatMap((l) => {
    const points = linePoints(circuit, l);
    return points.slice(1).map((p, i) => boxOf([points[i] ?? p, p]));
  }),
];

/** Tells whether a piece, shifted by so much, stands on the sheet and touches nothing */
export const roomFor = (circuit: Circuit, sheet: PlacedSheet, piece: Circuit): ((by: Point) => boolean) => {
  const own = joinBoxes(taken(piece));
  const there = taken(onSheet(circuit, sheet.id));
  if (circuit.stamp.visible) there.push(stampBox(circuit, sheet));
  return (by) => {
    if (!own) return true;
    const b = moveBox(own, by);
    const isInside =
      b.x0 >= sheet.x + MARGIN_MM &&
      b.y0 >= MARGIN_MM &&
      b.x1 <= sheet.x + sheet.widthMm - MARGIN_MM &&
      b.y1 <= sheet.heightMm - MARGIN_MM;
    const wide = { x0: b.x0 - GAP_MM, y0: b.y0 - GAP_MM, x1: b.x1 + GAP_MM, y1: b.y1 + GAP_MM };
    return isInside && !there.some((t) => boxesTouch(wide, t));
  };
};

/**
 * How far a piece must be shifted to stand on a sheet and touch nothing. It stays where it was drawn when that place
 * is free. Without an answer the sheet has no room.
 */
export const freeShift = (circuit: Circuit, sheet: PlacedSheet, piece: Circuit): Point | undefined => {
  const own = joinBoxes(taken(piece));
  if (!own) return { x: sheet.x, y: 0 };
  const isFree = roomFor(circuit, sheet, piece);
  const asDrawn = { x: sheet.x, y: 0 };
  if (isFree(asDrawn)) return asDrawn;
  const step = 2 * GRID_MM;
  for (let y = MARGIN_MM + step; y < sheet.heightMm; y += step)
    for (let x = sheet.x + MARGIN_MM + step; x < sheet.x + sheet.widthMm; x += step) {
      const by = { x: snap(x - own.x0, GRID_MM), y: snap(y - own.y0, GRID_MM) };
      if (isFree(by)) return by;
    }
  return undefined;
};
