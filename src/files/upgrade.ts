import { type Draft, produce } from 'immer';
import { findPart } from '../catalog/index.ts';
import type { ValveKind, ValveSpec } from '../catalog/types.ts';
import { bodyEdges, restPosition } from '../catalog/valve.ts';
import { followPorts } from '../circuit/edit.ts';
import { bodyOf, valveOf } from '../circuit/parts.ts';
import type { Circuit, PlacedPart } from '../circuit/types.ts';
import { type Point, transformPoint, UNIT_MM, UNITS_PER_GRID } from '../geometry.ts';

/** Version 1 drew the positions of these valves wider than high. Lengths are symbol units */
const WIDE: Readonly<
  Partial<Record<ValveKind, { readonly cell: number; readonly at: Readonly<Record<string, number>> }>>
> = {
  '5': { cell: 36, at: { 4: 12, 2: 24, 5: 6, 1: 18, 3: 30 } },
  '6': { cell: 36, at: { 4: 6, 2: 18, 6: 30, 3: 6, 1: 18, 5: 30 } },
  '8': { cell: 48, at: { a: 6, b: 18, c: 30, d: 42, e: 6, f: 18, g: 30, h: 42 } },
};

/** Where the ports of a valve were in version 1, and how far the valve moves so that the ports above stay in line */
const wideValve = (part: PlacedPart, spec: ValveSpec): { shift: number; ports: Map<string, Point> } | undefined => {
  const wide = WIDE[spec.ports];
  if (!wide) return undefined;
  const count = spec.cells.length;
  const rest = restPosition(spec);
  const edge = (count * wide.cell) / 2;
  const [left, right] = bodyEdges(spec);
  const cell = (right - left) / count;
  const start = rest * wide.cell - edge;
  const middle = left + (rest + 0.5) * cell;
  const shift = Math.floor((start + wide.cell / 2 - middle) / UNITS_PER_GRID) * UNITS_PER_GRID;
  const ports = new Map<string, Point>();
  for (const port of bodyOf(part)?.ports ?? []) {
    const at = wide.at[port.id];
    const x = port.x / UNIT_MM;
    const old = at !== undefined ? start + at : x < 0 ? x - left - edge : x - right + edge;
    ports.set(port.id, { x: old * UNIT_MM, y: port.y });
  }
  return { shift: shift * UNIT_MM, ports };
};

/** A circuit from an older version does not know values that were added later */
export const fillFields = (d: Draft<Circuit>): void => {
  for (const p of d.parts) if (p.type.startsWith('el.')) p.fields = { ...findPart(p.type)?.fields, ...p.fields };
};

/** Version 1 → 2: the positions of valves with five and more ports became squares, and the lines follow their ports */
export const upgrade = (circuit: Circuit): Circuit =>
  produce({ ...circuit, version: 2 }, (d: Draft<Circuit>) => {
    const old = new Map<string, Point>();
    for (const part of d.parts) {
      const spec = valveOf(part as PlacedPart);
      const was = spec && wideValve(part as PlacedPart, spec);
      if (!was) continue;
      const place = (p: Point): Point => {
        const q = transformPoint(p, part.rotation, part.mirrored);
        return { x: part.x + q.x, y: part.y + q.y };
      };
      for (const [id, p] of was.ports) old.set(`${part.id}/${id}`, place(p));
      Object.assign(part, place({ x: was.shift, y: 0 }));
    }
    if (old.size > 0) followPorts(d, (end) => ('part' in end ? old.get(`${end.part}/${end.port}`) : undefined));
  });
