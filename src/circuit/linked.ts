import { isContinuation } from '../catalog/links.ts';
import { cylinderOf, isCoilOfValve, isCylinder, isSensor, sensorsOf, solenoidSides } from './links.ts';
import { sheetAt } from './sheet.ts';
import type { Circuit, PlacedPart } from './types.ts';

/**
 * Other places of the same device, wherever they are drawn: the contacts of a relay, the coil of a solenoid,
 * the limit switches of a cylinder and the other way round
 */
export const linkedParts = (parts: readonly PlacedPart[], part: PlacedPart): PlacedPart[] => {
  const coils = solenoidSides(part).map((side) => part.coils?.[side]);
  const found = new Set<PlacedPart>();
  if (isCylinder(part)) for (const s of sensorsOf(parts, part)) found.add(s);
  if (isSensor(part)) {
    const cylinder = cylinderOf(parts, part);
    if (cylinder) found.add(cylinder);
  }
  for (const other of parts) {
    // an arrow of a line leads to its other end only, not to something that happens to have its name
    const isArrow = isContinuation(part.type) || isContinuation(other.type);
    if (part.name && other.name === part.name && (!isArrow || other.type === part.type)) found.add(other);
    if (isCoilOfValve(other.type) && other.name && coils.includes(other.name)) found.add(other);
    if (isCoilOfValve(part.type) && part.name && solenoidSides(other).some((s) => other.coils?.[s] === part.name))
      found.add(other);
  }
  found.delete(part);
  return [...found];
};

/** One place on every other sheet where the given parts go on: the first of them there */
export const onOtherSheets = (circuit: Circuit, from: PlacedPart, linked: readonly PlacedPart[]): PlacedPart[] => {
  const own = sheetAt(circuit, from.x);
  const first = new Map<string, PlacedPart>();
  for (const p of linked) {
    const id = sheetAt(circuit, p.x);
    if (id !== own && !first.has(id)) first.set(id, p);
  }
  return [...first.values()];
};
