import type { Draft } from 'immer';
import { isWireMark, WIRE_MARK } from '../catalog/links.ts';
import { type Point, round } from '../geometry.ts';
import { addPart, linePoints, nearestOnPath } from './edit.ts';
import { netsOf } from './nets.ts';
import { segmentsOf } from './route.ts';
import type { Circuit, PlacedPart } from './types.ts';
import { wireUnder } from './wires.ts';

/* Marks "BN 1,5" that lie on wires */

/** Marks on the wires with these lines */
export const marksOn = (circuit: Circuit, lines: ReadonlySet<string>): readonly PlacedPart[] =>
  circuit.parts.filter((p) => isWireMark(p.type) && lines.has(wireUnder(circuit, p)?.line.id ?? ''));

/** Longest straight piece of a line, its smaller end first */
const longest = (points: readonly Point[]) => {
  const pieces = segmentsOf(points).map(([a, b]) => {
    const isUpright = Math.abs(a.x - b.x) < 0.01;
    const [from, to] = isUpright ? [a.y, b.y] : [a.x, b.x];
    return { a, isUpright, from: Math.min(from, to), to: Math.max(from, to) };
  });
  return pieces.toSorted((p, q) => q.to - q.from - (p.to - p.from))[0];
};

/** Puts a mark on every wire that has none. Marks of wires that run side by side stand in one row */
export const addMarks = (d: Draft<Circuit>, lines: ReadonlySet<string>): number => {
  const circuit = d as Circuit;
  const pieces = netsOf(circuit).flatMap((net) => {
    const own = net.lines.filter((l) => l.medium === 'electric' && lines.has(l.id));
    if (own.length === 0 || marksOn(circuit, new Set(net.lines.map((l) => l.id))).length > 0) return [];
    // one mark is enough for a wire of several lines
    return longest(own.flatMap((l) => [linePoints(circuit, l)]).toSorted((a, b) => size(b) - size(a))[0] ?? []) ?? [];
  });
  for (const isUpright of [true, false]) {
    const row = pieces.filter((p) => p.isUpright === isUpright);
    const from = Math.max(...row.map((p) => p.from));
    const to = Math.min(...row.map((p) => p.to));
    const isRow = to - from > 4;
    for (const p of row) {
      const middle = isRow ? (from + to) / 2 : (p.from + p.to) / 2;
      addPart(d, WIRE_MARK, isUpright ? { x: p.a.x, y: middle } : { x: middle, y: p.a.y });
    }
  }
  return pieces.length;
};

const size = (points: readonly Point[]): number => {
  const piece = longest(points);
  return piece ? piece.to - piece.from : 0;
};

/** A wire that has moved takes its marks along */
export const keepMarks = (before: Circuit, d: Draft<Circuit>): void => {
  const marks = d.parts.filter((p) => isWireMark(p.type));
  if (marks.length === 0 || (before.lines === d.lines && before.nodes === d.nodes && before.parts === d.parts)) return;
  for (const mark of marks) {
    const old = before.parts.find((p) => p.id === mark.id);
    // a mark the user has moved goes where he wants
    if (!old || old.x !== mark.x || old.y !== mark.y) continue;
    const id = wireUnder(before, old)?.line.id;
    const line = d.lines.find((l) => l.id === id);
    if (!line || wireUnder(d as Circuit, mark as PlacedPart)?.line.id === id) continue;
    const at = nearestOnPath(linePoints(d as Circuit, line), mark)?.at;
    if (at) Object.assign(mark, { x: round(at.x), y: round(at.y) });
  }
};

/** A mark dragged with the mouse stays on a wire: on the one it comes near to, otherwise on its own */
export const holdMark = (before: Circuit, d: Draft<Circuit>, id: string): void => {
  const mark = d.parts.find((p) => p.id === id);
  const old = before.parts.find((p) => p.id === id);
  if (!mark || !old || !isWireMark(mark.type)) return;
  const own = wireUnder(before, old)?.line;
  const at = wireUnder(before, mark, 4)?.at ?? (own && nearestOnPath(linePoints(before, own), mark)?.at);
  if (at) Object.assign(mark, { x: round(at.x), y: round(at.y) });
};
