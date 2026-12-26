import { findPart } from '../catalog/index.ts';
import { isContinuation } from '../catalog/links.ts';
import { isCoilOfValve, nextCoilName, solenoidSides } from './links.ts';
import { portsOf } from './parts.ts';
import type { Circuit, PlacedPart } from './types.ts';

/** A pressure switch on the tube and its contact in the electrical circuit: one device drawn in two places */
const HALVES: readonly (readonly [string, string])[] = [
  ['air.pressure-switch-adjustable', 'el.pressure-sensor-electrical-part'],
  ['air.differential-pressure-switch-adjustable', 'el.pressure-sensor-electrical-part'],
  ['oil.pressure-switch-adjustable', 'el.pressure-sensor-electrical-part'],
  ['air.analog-pressure-sensor', 'el.analog-pressure-sensor-electrical-part'],
  ['oil.analog-pressure-sensor', 'el.analog-pressure-sensor-electrical-part'],
  ['air.analog-flow-meter', 'el.analog-flow-meter-electrical-part'],
  ['oil.analog-flow-meter', 'el.analog-flow-meter-electrical-part'],
];

const otherHalf = (parts: readonly PlacedPart[], type: string): string | undefined => {
  const others = HALVES.flatMap(([a, b]) => (a === type ? [b] : b === type ? [a] : []));
  if (others.length === 0) return undefined;
  const same = new Set(HALVES.flat().filter((t) => !others.includes(t)));
  const taken = new Set(parts.filter((p) => same.has(p.type)).map((p) => p.name));
  return parts.find((p) => others.includes(p.type) && !taken.has(p.name))?.name;
};

/** First free name for a part: 1A1, 2A1… for "#A1", 1V1, 1V2… for "1V#" */
export const nextName = (parts: readonly PlacedPart[], type: string): string => {
  const code = findPart(type)?.code ?? '';
  if (!code) return '';
  if (isCoilOfValve(type) && code.includes('M')) return nextCoilName(parts);
  if (isContinuation(type)) {
    // a line that has no other end yet comes first
    const own = parts.filter((p) => p.type === type);
    const open = own.find((p) => p.name && own.filter((q) => q.name === p.name).length === 1);
    if (open) return open.name;
  }
  const half = otherHalf(parts, type);
  if (half) return half;
  if (code.startsWith('=')) {
    // a contact belongs to a relay: take the newest relay name, or the first one
    const relay = parts.filter((p) => findPart(p.type)?.code === code.slice(1) && p.name).at(-1);
    return relay?.name ?? code.slice(1).replace('#', '1');
  }
  // contacts carry the name of their relay, so they do not take it away from the relay itself
  const used = new Set(parts.filter((p) => !findPart(p.type)?.code.startsWith('=')).map((p) => p.name));
  for (let i = 1; ; i++) {
    const name = code.replace('#', String(i));
    if (!used.has(name)) return name;
  }
};

/** Switches can be drawn as several contacts, and halves of one device share a name on purpose */
const SHARES = /^el\.(pushbutton|detent-switch|emergency-stop|limit-switch|reed-contact)|line-continuation$/;

/** Other parts that have the same name by mistake */
export const sameNamed = (parts: readonly PlacedPart[], part: PlacedPart): PlacedPart[] => {
  const code = findPart(part.type)?.code ?? '';
  if (!part.name || !code || code.startsWith('=') || SHARES.test(part.type)) return [];
  const partners = HALVES.flatMap(([a, b]) => (a === part.type ? [b] : b === part.type ? [a] : []));
  return parts.filter(
    (p) =>
      p.id !== part.id &&
      p.name === part.name &&
      !findPart(p.type)?.code.startsWith('=') &&
      !partners.includes(p.type) &&
      !SHARES.test(p.type),
  );
};

/**
 * New names for devices that are drawn in two places of a pasted piece, a coil and its valve, a pressure switch and
 * its contact, when the open circuit has these names already. Both places get the same new one.
 */
export const pairNames = (there: readonly PlacedPart[], piece: readonly PlacedPart[]): Map<string, string> => {
  const isDevice = (p: PlacedPart): boolean => !!p.name && !findPart(p.type)?.code.startsWith('=');
  const namesOf = (parts: readonly PlacedPart[]): string[] => [
    ...parts.filter(isDevice).map((p) => p.name),
    ...parts.flatMap((p) => Object.values(p.coils ?? {}).filter((n) => n !== undefined)),
  ];
  const [used, own] = [new Set(namesOf(there)), namesOf(piece)];
  const all = new Set([...used, ...own]);
  const found = new Map<string, string>();
  for (const name of own) {
    if (!used.has(name) || found.has(name) || own.filter((n) => n === name).length < 2) continue;
    const start = name.replace(/\d+$/, '');
    for (let i = 1; !found.has(name); i++) {
      if (all.has(start + i)) continue;
      found.set(name, start + i);
      all.add(start + i);
    }
  }
  return found;
};

/** 1B1 of cylinder 1A1 becomes 2B1 when the cylinder becomes 2A1 */
export const sensorName = (name: string, cylinder: string, now: string | undefined): string | undefined => {
  const [old, next] = [/^\d+(?=A)/.exec(cylinder)?.[0], /^\d+(?=A)/.exec(now ?? '')?.[0]];
  return old && next && old !== next && name.startsWith(`${old}B`) ? next + name.slice(old.length) : undefined;
};

/** A name that is already on the sheet, and the part that has it */
export interface KnownName {
  readonly name: string;
  readonly part: PlacedPart;
}

/** One line for every name, in the order 1M1, 1M2, 1M10 */
const listed = (names: readonly KnownName[]): KnownName[] =>
  [...new Map(names.filter((n) => n.name).map((n) => [n.name, n])).values()].toSorted((a, b) =>
    a.name.localeCompare(b.name, 'en', { numeric: true }),
  );

const solenoidNames = (parts: readonly PlacedPart[]): KnownName[] =>
  parts.flatMap((part) => {
    return solenoidSides(part).map((side) => ({ name: part.coils?.[side] ?? '', part }));
  });

/** Coils of the electrical circuit a solenoid of "valve" can belong to, with the other valve they move already */
export const coilsForValve = (
  parts: readonly PlacedPart[],
  valve: PlacedPart,
): (KnownName & { readonly usedBy: string })[] => {
  const others = solenoidNames(parts).filter((s) => s.part.id !== valve.id);
  return listed(parts.filter((p) => isCoilOfValve(p.type)).map((part) => ({ name: part.name, part }))).map((n) => ({
    ...n,
    usedBy: others.find((s) => s.name === n.name)?.part.name ?? '',
  }));
};

/** Devices a contact can belong to: an ordinary contact also shows whether a contactor or a breaker is on */
const CONTACT_OF: Readonly<Record<string, readonly string[]>> = {
  '=K#': ['K#', 'KM#', 'QF#', 'QM#', 'FI#', 'FR#'],
  '=KM#': ['KM#', 'K#'],
};

/**
 * Names a part can take over because it is a half of something: a contact of a relay,
 * a coil of a valve, the electrical part of a pressure switch. undefined for all the others.
 */
export const namesToJoin = (parts: readonly PlacedPart[], part: PlacedPart): KnownName[] | undefined => {
  const code = findPart(part.type)?.code ?? '';
  if (isContinuation(part.type))
    return listed(
      parts.filter((p) => p.type === part.type && p.id !== part.id).map((p) => ({ name: p.name, part: p })),
    );
  if (code.startsWith('=')) {
    const codes = CONTACT_OF[code] ?? [code.slice(1)];
    return listed(
      parts.filter((p) => codes.includes(findPart(p.type)?.code ?? '')).map((p) => ({ name: p.name, part: p })),
    );
  }
  if (isCoilOfValve(part.type)) return listed(solenoidNames(parts));
  const others = HALVES.flatMap(([a, b]) => (a === part.type ? [b] : b === part.type ? [a] : []));
  if (others.length === 0) return undefined;
  return listed(parts.filter((p) => others.includes(p.type)).map((p) => ({ name: p.name, part: p })));
};

const CONTACT = /^[1-8]$/;
/** Main contacts and breakers have their own numbers, 1-2, 3-4, 5-6 */
const POWER = /^el\.(mains|protection|power-switching|motors)$/;
const isNumbered = (part: PlacedPart): boolean => {
  const def = findPart(part.type);
  return (
    !!def && part.type.startsWith('el.') && !POWER.test(def.group) && def.ports.every((p) => CONTACT.test(p.label))
  );
};

/**
 * Contacts of one relay are numbered 13-14, 23-24, 31-32: the first digit counts the contacts,
 * the second one shows what the contact does.
 */
const contactPrefix = (circuit: Circuit, part: PlacedPart): string => {
  if (!isNumbered(part)) return '';
  const same = circuit.parts
    .filter((p) => p.name === part.name && isNumbered(p))
    .toSorted((p, q) => p.x - q.x || p.y - q.y || p.id.localeCompare(q.id));
  return String(same.findIndex((p) => p.id === part.id) + 1);
};

/** Numbers at the ports of a part by id of the port: the ones the user has written, the rest are automatic */
export const portLabels = (circuit: Circuit, part: PlacedPart): Readonly<Record<string, string>> => {
  const prefix = contactPrefix(circuit, part);
  return Object.fromEntries(portsOf(part).map((p) => [p.id, part.labels?.[p.id] || (p.label ? prefix + p.label : '')]));
};
