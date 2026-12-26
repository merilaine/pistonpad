import type { Draft } from 'immer';
import { findPart } from '../catalog/index.ts';
import { type Actuator, MECHANICAL, type ValveSpec } from '../catalog/types.ts';
import { valveOf } from './parts.ts';
import type { Circuit, CoilNames, PlacedPart } from './types.ts';

/*
 * Links between parts that are not drawn as lines:
 * - a solenoid on a valve and the coil in the electrical circuit have the same name, 1M1;
 * - a pressure switch and its electrical part have the same name, 1B1;
 * - a limit switch or a roller valve stands at some place of the rod of a cylinder.
 */

export type Side = keyof CoilNames;
const SIDES: readonly Side[] = ['left', 'right'];
const ELECTRIC: readonly Actuator[] = ['sol', 'prop'];

/** Sides of a valve that are moved by a solenoid */
export const coilSides = (spec: ValveSpec): Side[] =>
  SIDES.filter((side) => spec[side].some((k) => ELECTRIC.includes(k)));

/** The same for any part: a proportional pump has a solenoid too */
export const solenoidSides = (part: Pick<PlacedPart, 'type' | 'valve'>): Side[] => {
  const spec = valveOf(part);
  return spec ? coilSides(spec) : part.type === 'oil.proportional-variable-pump' ? ['left'] : [];
};

/** Coil that is drawn for a solenoid of this part */
export const coilTypeFor = (part: Pick<PlacedPart, 'type' | 'valve'>): string =>
  !valveOf(part) || valveOf(part)?.proportional ? 'el.proportional-valve-solenoid' : 'el.valve-solenoid';

/** true when a cylinder can operate the valve */
export const isMechanical = (spec: ValveSpec): boolean =>
  SIDES.some((side) => spec[side].some((k) => (MECHANICAL as readonly Actuator[]).includes(k)));

export const isCylinder = (part: Pick<PlacedPart, 'type'>): boolean => findPart(part.type)?.moves?.kind === 'cylinder';

/** Limit switches, sensors and roller valves: they work when a rod comes to their place */
export const isSensor = (part: PlacedPart): boolean => part.fields.positionPct !== undefined;
/** All that watch a rod: those, and the encoder that follows it over the whole stroke */
export const watchesRod = (part: PlacedPart): boolean => isSensor(part) || part.type === 'el.displacement-encoder';

/** The cylinder a sensor belongs to: the chosen one, or the first on the sheet */
export const cylinderOf = (parts: readonly PlacedPart[], sensor: PlacedPart): PlacedPart | undefined => {
  const all = parts.filter(isCylinder);
  return all.find((p) => p.id === sensor.target) ?? all[0];
};

export const sensorsOf = (parts: readonly PlacedPart[], cylinder: PlacedPart): readonly PlacedPart[] =>
  parts.filter((p) => isSensor(p) && cylinderOf(parts, p)?.id === cylinder.id);

const COILS = ['el.valve-solenoid', 'el.proportional-valve-solenoid', 'el.solenoid'];
export const isCoilOfValve = (type: string): boolean => COILS.includes(type);

const freeName = (used: ReadonlySet<string>, code: string): string => {
  for (let i = 1; ; i++) {
    const name = code.replace('#', String(i));
    if (!used.has(name)) return name;
  }
};

const valveCoils = (parts: readonly PlacedPart[]): string[] =>
  parts.flatMap((p) => Object.values(p.coils ?? {}).filter((n) => n !== undefined));

/** Name for a new coil in the electrical circuit: a solenoid of a valve that has no coil yet comes first */
export const nextCoilName = (parts: readonly PlacedPart[]): string => {
  const drawn = new Set(parts.filter((p) => isCoilOfValve(p.type)).map((p) => p.name));
  const solenoids = valveCoils(parts);
  return solenoids.find((n) => !drawn.has(n)) ?? freeName(new Set([...drawn, ...solenoids]), '1M#');
};

/** Name for a solenoid of a valve: a coil that is already drawn and waits for its valve comes first */
const nextSolenoidName = (parts: readonly PlacedPart[], own: readonly string[]): string => {
  const taken = new Set([...valveCoils(parts), ...own]);
  const drawn = parts.filter((p) => isCoilOfValve(p.type)).map((p) => p.name);
  return drawn.find((n) => n && !taken.has(n)) ?? freeName(new Set([...drawn, ...taken]), '1M#');
};

/** Gives names to new solenoids of a valve, forgets removed ones, adds the place of a roller */
export const fillLinks = (parts: Draft<PlacedPart>[], part: Draft<PlacedPart>): void => {
  const sides = solenoidSides(part as PlacedPart);
  const spec = valveOf(part as PlacedPart);
  if (!spec && sides.length === 0) return;
  const old = { ...part.coils };
  const names: { left?: string; right?: string } = {};
  for (const side of sides) names[side] = old[side] ?? nextSolenoidName(parts as PlacedPart[], Object.values(names));
  if (Object.keys(names).length === 0) delete part.coils;
  else if (names.left !== old.left || names.right !== old.right) part.coils = names;
  if (!spec) return;
  if (!isMechanical(spec)) delete part.fields.positionPct;
  else part.fields.positionPct ??= nextPosition(parts as PlacedPart[], part as PlacedPart);
};

/** The first sensor of a cylinder stands at the end of the stroke, the second one at the beginning */
export const nextPosition = (parts: readonly PlacedPart[], part: PlacedPart): number => {
  const cylinder = cylinderOf(parts, part);
  if (!cylinder) return 100;
  const taken = sensorsOf(parts, cylinder)
    .filter((p) => p.id !== part.id)
    .map((p) => p.fields.positionPct);
  return taken.includes(100) && !taken.includes(0) ? 0 : 100;
};

/** Gives a sensor to a cylinder and puts it at the end of the stroke that is still free */
export const joinCylinder = (d: Draft<Circuit>, sensor: string, cylinder: string): void => {
  const part = d.parts.find((p) => p.id === sensor);
  if (!part) return;
  part.target = cylinder;
  part.fields.positionPct = nextPosition(d.parts as PlacedPart[], part as PlacedPart);
};

/** Circuits from older versions have valves without names of solenoids */
export const completeLinks = (d: Draft<Circuit>): void => {
  for (const part of d.parts)
    if (solenoidSides(part as PlacedPart).length || valveOf(part as PlacedPart)) fillLinks(d.parts, part);
};
