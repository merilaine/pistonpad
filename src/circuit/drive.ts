import type { Draft } from 'immer';
import { freeShift } from './arrange.ts';
import { addPart, connect } from './edit.ts';
import { coilTypeFor } from './links.ts';
import { emptyCircuit, type PlacedSheet } from './sheet.ts';
import type { Circuit, PlacedPart } from './types.ts';

/** Relays and contactors whose contacts can switch something */
export const RELAY = /^el\.(relay|contactor-coil)/;

/** Names of the relays on the sheets, each one once */
export const relayNames = (parts: readonly PlacedPart[]): string[] =>
  [...new Set(parts.filter((p) => RELAY.test(p.type) && p.name).map((p) => p.name))].toSorted((a, b) =>
    a.localeCompare(b, 'en', { numeric: true }),
  );

/** From a contact to the coil under it, millimetres */
const APART_MM = 25;

/**
 * Draws what a solenoid needs in the electrical circuit: its coil, and with a relay also the contact that switches it.
 * They come to a free place of the sheet
 */
export const addDrive = (
  d: Draft<Circuit>,
  sheet: PlacedSheet,
  valve: Pick<PlacedPart, 'type' | 'valve'>,
  coil: string,
  relay?: string,
): void => {
  const type = coilTypeFor(valve);
  const at = { x: sheet.widthMm * 0.75, y: sheet.heightMm / 3 };
  const part = (id: string, y: number): PlacedPart => ({
    id: String(y),
    type: id,
    x: at.x,
    y,
    rotation: 0,
    mirrored: false,
    name: '1M1',
    fields: {},
  });
  const sample: Circuit = {
    ...emptyCircuit(d.domain, '', 'en'),
    parts: [...(relay ? [part('el.make-contact', at.y)] : []), part(type, at.y + APART_MM)],
  };
  const shift = freeShift(d as Circuit, sheet, sample) ?? { x: sheet.x, y: 0 };
  const put = (id: string, y: number, name: string): string => {
    const made = addPart(d, id, { x: at.x + shift.x, y: y + shift.y });
    const p = d.parts.find((q) => q.id === made);
    if (p) p.name = name;
    return made;
  };
  const below = put(type, at.y + APART_MM, coil);
  if (relay) connect(d, { part: put('el.make-contact', at.y, relay), port: '4' }, { part: below, port: 'A1' });
};
