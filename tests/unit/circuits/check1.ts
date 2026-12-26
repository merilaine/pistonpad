import { produce } from 'immer';
import { addPart, connect } from '../../../src/circuit/edit.ts';
import { emptyCircuit } from '../../../src/circuit/sheet.ts';
import type { Circuit } from '../../../src/circuit/types.ts';

/** The first circuit drawn and tried in FluidSIM: a cylinder with two 3/2 valves, and a button with two relays */
export const check1 = (): { readonly circuit: Circuit; readonly ids: Readonly<Record<string, string>> } => {
  const ids: Record<string, string> = {};
  const circuit = produce(emptyCircuit('pneumatic', 'FluidSIM check 1', 'en'), (s) => {
    const add = (key: string, type: string, x: number, y: number): string => {
      ids[key] = addPart(s, type, { x, y });
      return ids[key];
    };
    const join = (a: string, p: string, b: string, q: string): void => {
      connect(s, { part: ids[a] ?? '', port: p }, { part: ids[b] ?? '', port: q });
    };
    add('cylinder', 'air.double-acting-cylinder-adjustable-cushioning', 70, 40);
    add('left', 'air.3-2-way-valve-pushbutton-normally-closed', 45, 90);
    add('right', 'air.3-2-way-valve-pushbutton-normally-closed', 85, 90);
    add('air1', 'air.compressed-air-supply', 47.5, 115);
    add('air2', 'air.compressed-air-supply', 87.5, 115);
    join('left', '2', 'cylinder', 'cap');
    join('right', '2', 'cylinder', 'rod');
    join('air1', '1', 'left', '1');
    join('air2', '1', 'right', '1');
    add('plus', 'el.electrical-connection-plus24-v', 145, 40);
    add('zero', 'el.electrical-connection-0-v', 145, 120);
    add('button', 'el.pushbutton-make', 180, 62.5);
    add('k1', 'el.relay', 180, 95);
    add('k2', 'el.relay', 215, 95);
    add('contact', 'el.make-contact', 215, 62.5);
    const contact = s.parts.find((p) => p.id === ids.contact);
    if (contact) contact.name = 'K1';
    join('plus', '1', 'button', '3');
    join('button', '4', 'k1', 'A1');
    join('k1', 'A2', 'zero', '1');
    join('contact', '4', 'k2', 'A1');
    join('contact', '3', 'plus', '1');
    join('k2', 'A2', 'zero', '1');
  });
  return { circuit, ids };
};
