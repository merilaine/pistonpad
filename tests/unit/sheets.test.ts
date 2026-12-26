import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { drawCircuit } from '../../src/circuit/draw.ts';
import { addDrive } from '../../src/circuit/drive.ts';
import { addPart, connect } from '../../src/circuit/edit.ts';
import { linkedParts, onOtherSheets } from '../../src/circuit/linked.ts';
import { portsOf } from '../../src/circuit/parts.ts';
import { pathItems } from '../../src/circuit/paths.ts';
import { addSheet, emptyCircuit, onSheet, removeSheet, sheetAt, sheetsOf } from '../../src/circuit/sheet.ts';
import type { Circuit } from '../../src/circuit/types.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { findProblems } from '../../src/simulation/problems.ts';
import { Simulation } from '../../src/simulation/simulation.ts';

const ids: Record<string, string> = {};

/** The cylinder with its valve on the first sheet, the electrical circuit on the second one */
const two = (): Circuit =>
  produce(emptyCircuit('pneumatic', 'Two sheets', 'en'), (s) => {
    addSheet(s, 'el', s.sheet);
    const x = s.moreSheets?.[0]?.x ?? 0;
    const put = (key: string, type: string, px: number, py: number): string => {
      ids[key] = addPart(s, type, { x: px, y: py });
      return ids[key];
    };
    const supply = put('supply', 'air.compressed-air-supply', 60, 150);
    const valve = put('valve', 'air.5-2-way-solenoid-valve-spring-return', 60, 100);
    const cylinder = put('cylinder', 'air.double-acting-cylinder', 60, 50);
    connect(s, { part: supply, port: '1' }, { part: valve, port: '1' });
    connect(s, { part: valve, port: '4' }, { part: cylinder, port: 'cap' });
    connect(s, { part: valve, port: '2' }, { part: cylinder, port: 'rod' });
    const plus = put('plus', 'el.electrical-connection-plus24-v', x + 40, 40);
    const button = put('button', 'el.pushbutton-make', x + 80, 70);
    const coil = put('coil', 'el.valve-solenoid', x + 80, 100);
    const zero = put('zero', 'el.electrical-connection-0-v', x + 40, 130);
    connect(s, { part: plus, port: '1' }, { part: button, port: '3' });
    connect(s, { part: button, port: '4' }, { part: coil, port: 'A1' });
    connect(s, { part: coil, port: 'A2' }, { part: zero, port: '1' });
  });

describe('several sheets', () => {
  it('a button on the second sheet moves the cylinder on the first one', () => {
    const circuit = two();
    expect(findProblems(circuit, (p) => p.name || p.type)).toEqual([]);
    const sim = new Simulation(circuit);
    sim.press(ids.button ?? '', 'main', true);
    sim.advance(2);
    expect(sim.frame().parts.get(ids.cylinder ?? '')?.stroke).toBe(1);
  });

  it('shows and draws only what is on the sheet', () => {
    const circuit = two();
    const [first, second] = sheetsOf(circuit);
    expect([onSheet(circuit, 'first').parts.length, onSheet(circuit, 'el').parts.length]).toEqual([3, 4]);
    expect(onSheet(circuit, 'el').lines).toHaveLength(3);
    const o = {
      lang: 'en',
      names: true,
      portLabels: true,
      paths: true,
      tables: true,
      frame: true,
      today: new Date(2026, 11, 26),
    } as const;
    const words = (sheet: typeof first): string[] =>
      drawCircuit(circuit, o, sheet).flatMap((i) => (i.kind === 'text' ? [i.text] : []));
    expect(words(first)).toContain('1V1');
    expect(words(first)).not.toContain('S1');
    expect(words(first)).toContain('1 / 2');
    expect(words(second)).toContain('S1');
    expect(words(second)).toContain('2 / 2');
    expect(pathItems(circuit, 'first')).toEqual([]);
    expect(pathItems(circuit, 'el').length).toBeGreaterThan(0);
    const count = (paths: boolean, tables: boolean): number => pathItems(circuit, 'el', { paths, tables }).length;
    expect(count(false, false)).toBe(0);
    expect(count(true, false)).toBeGreaterThan(0);
    expect(count(true, false) + count(false, true)).toBe(count(true, true));
  });

  it('comes back from a file without a change', () => {
    const circuit = two();
    const back = readText(writeCircuit(circuit));
    expect(back.ok && back.circuits[0]).toEqual(circuit);
  });

  it('removes a sheet with everything on it, the second one takes the place of the first', () => {
    const circuit = two();
    const without = produce(circuit, (s) => removeSheet(s, 'el'));
    expect([without.parts.length, without.lines.length, sheetsOf(without).length]).toEqual([3, 3, 1]);
    const only = produce(circuit, (s) => removeSheet(s, 'first'));
    expect([only.parts.length, only.lines.length, sheetsOf(only).length]).toEqual([4, 3, 1]);
    expect(only.parts.every((p) => sheetAt(only, p.x) === 'first' && p.x < 300)).toBe(true);
    expect(only.lines.every((l) => l.points.every((p) => p.x < 300))).toBe(true);
  });

  it('a relay, its contact and a limit switch work together on three different sheets', () => {
    const key: Record<string, string> = {};
    const circuit = produce(two(), (s) => {
      addSheet(s, 'third', s.sheet);
      const [second = 0, third = 0] = (s.moreSheets ?? []).map((m) => m.x);
      const put = (k: string, type: string, x: number, y: number, name = ''): string => {
        key[k] = addPart(s, type, { x, y });
        const p = s.parts.find((q) => q.id === key[k]);
        if (p && name) p.name = name;
        return key[k];
      };
      const wire = (a: string, p: string, b: string, q: string): void => {
        expect(connect(s, { part: a, port: p }, { part: b, port: q })).toBe('ok');
      };
      // the relay on the second sheet is switched by the limit switch of the cylinder on the first one
      const sensor = put('sensor', 'el.limit-switch-with-roller-make', second + 120, 70, '1B1');
      const relay = put('relay', 'el.relay', second + 120, 100, 'K1');
      wire(ids.plus ?? '', '1', sensor, '3');
      wire(sensor, '4', relay, 'A1');
      wire(relay, 'A2', ids.zero ?? '', '1');
      // its contact lights a lamp on the third
      const plus = put('plus', 'el.electrical-connection-plus24-v', third + 40, 40);
      const contact = put('contact', 'el.make-contact', third + 80, 70, 'K1');
      const lamp = put('lamp', 'el.indicator-light', third + 80, 100);
      const zero = put('zero', 'el.electrical-connection-0-v', third + 40, 130);
      wire(plus, '1', contact, '3');
      const [top = '', bottom = ''] = ['1', '2'].map(
        (_, i) => portsOf(s.parts.find((p) => p.id === lamp) as never)[i]?.id,
      );
      wire(contact, '4', lamp, top);
      wire(lamp, bottom, zero, '1');
    });
    const part = (k: string) => circuit.parts.find((p) => p.id === (key[k] ?? ids[k])) as never;
    const sheetsFrom = (k: string): string[] =>
      onOtherSheets(circuit, part(k), linkedParts(circuit.parts, part(k))).map((p) => sheetAt(circuit, p.x));
    expect(sheetsFrom('relay')).toEqual(['third']);
    expect(sheetsFrom('contact')).toEqual(['el']);
    expect(sheetsFrom('cylinder')).toEqual(['el']);
    expect(sheetsFrom('sensor')).toEqual(['first']);
    expect(sheetsFrom('valve')).toEqual(['el']);
    expect(sheetsFrom('coil')).toEqual(['first']);

    const sim = new Simulation(circuit);
    const lamp = (): number => sim.frame().parts.get(key.lamp ?? '')?.on ?? 0;
    sim.advance(0.5);
    expect(lamp()).toBe(0);
    sim.press(ids.button ?? '', 'main', true);
    sim.advance(2);
    expect(lamp()).toBeGreaterThan(0.5);
    sim.press(ids.button ?? '', 'main', false);
    sim.advance(1);
    expect(lamp()).toBe(0);
  });

  it('draws the coil a solenoid needs, with the contact of the relay that switches it', () => {
    const made = produce(emptyCircuit('pneumatic', '', 'en'), (s) => {
      const id = addPart(s, 'air.5-2-way-solenoid-valve-spring-return', { x: 60, y: 100 });
      const valve = s.parts.find((p) => p.id === id);
      if (valve) addDrive(s, sheetsOf(s as Circuit)[0] as never, valve as never, '1M1', 'K1');
    });
    expect(made.parts.map((p) => p.name)).toEqual(['1V1', '1M1', 'K1']);
    expect(made.lines).toHaveLength(1);
  });
});
