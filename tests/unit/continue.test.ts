import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { continueOn, renameArrow, type Start } from '../../src/circuit/continue.ts';
import { addPart, connect } from '../../src/circuit/edit.ts';
import { partTexts } from '../../src/circuit/labels.ts';
import { partBox } from '../../src/circuit/parts.ts';
import { addSheet, emptyCircuit, sheetAt, sheetOf, sheetsOf } from '../../src/circuit/sheet.ts';
import type { Circuit, PlacedPart } from '../../src/circuit/types.ts';
import { boxesTouch } from '../../src/geometry.ts';
import { Simulation } from '../../src/simulation/simulation.ts';

/** +24 V, a button and a lamp on the first sheet, two more sheets that are empty */
const circuit = () => {
  let [button, lamp, wire] = ['', '', ''];
  const c = produce(emptyCircuit('electric', '', 'en'), (s) => {
    addSheet(s, 's2', sheetOf('A4', true));
    addSheet(s, 's3', sheetOf('A4', true));
    const plus = addPart(s, 'el.electrical-connection-plus24-v', { x: 60, y: 30 });
    button = addPart(s, 'el.pushbutton-make', { x: 80, y: 50 });
    lamp = addPart(s, 'el.indicator-light', { x: 80, y: 90 });
    connect(s, { part: plus, port: '1' }, { part: button, port: '3' });
    connect(s, { part: button, port: '4' }, { part: lamp, port: '1' });
    wire = s.lines[1]?.id ?? '';
  });
  return { c, button, lamp, wire };
};
const on = (c: Circuit, from: Start, sheet: string): Circuit =>
  produce(c, (s) => {
    continueOn(s, from, sheet);
  });
const arrows = (c: Circuit): PlacedPart[] => c.parts.filter((p) => p.type.endsWith('line-continuation'));

describe('a line continued at another sheet', () => {
  it('gets an arrow with the same name on both sheets', () => {
    const { c, wire } = circuit();
    const after = on(c, { line: wire, at: { x: 80, y: 70 } }, 's2');
    const [a, b] = arrows(after);
    expect([a?.name, b?.name]).toEqual(['L1', 'L1']);
    expect([sheetAt(after, a?.x ?? 0), sheetAt(after, b?.x ?? 0)]).toEqual(['first', 's2']);
    if (!a) throw new Error();
    // the arrow stands clear of the other parts
    const others = c.parts.filter((p) => boxesTouch(partBox(p), partBox(a)));
    expect(others).toEqual([]);
  });

  it('carries the signal of a button', () => {
    const { c, button, wire } = circuit();
    let there = '';
    const whole = produce(c, (s) => {
      there = continueOn(s, { line: wire, at: { x: 80, y: 70 } }, 's2')?.there ?? '';
      const x = sheetsOf(s as Circuit)[1]?.x ?? 0;
      const lamp = addPart(s, 'el.indicator-light', { x: x + 90, y: 100 });
      const zero = addPart(s, 'el.electrical-connection-0-v', { x: x + 90, y: 130 });
      connect(s, { part: there, port: '1' }, { part: lamp, port: '1' });
      connect(s, { part: lamp, port: '2' }, { part: zero, port: '1' });
    });
    const lamp = whole.parts.at(-2)?.id ?? '';
    const sim = new Simulation(whole);
    sim.advance(0.1);
    expect(sim.frame().parts.get(lamp)?.on ?? 0).toBeLessThan(0.1);
    sim.press(button, 'main', true);
    sim.advance(0.1);
    expect(sim.frame().parts.get(lamp)?.on).toBeGreaterThan(0.9);
  });

  it('starts at a free end too, and keeps the arrow it has for one more sheet', () => {
    const { c, lamp } = circuit();
    const two = on(c, { part: lamp, port: '2' }, 's2');
    const three = on(two, { part: lamp, port: '2' }, 's3');
    expect(arrows(three).map((p) => sheetAt(three, p.x))).toEqual(['first', 's2', 's3']);
    expect(new Set(arrows(three).map((p) => p.name)).size).toBe(1);
    expect(arrows(on(three, { part: lamp, port: '2' }, 's3'))).toHaveLength(3);
    const own = arrows(three)[0];
    if (!own) throw new Error();
    const texts = (links: boolean) =>
      partTexts(three, own, { lang: 'en', names: true, portLabels: false, links }).map((t) => t.text);
    expect(texts(false)).toEqual(['L1', '→ Sheet 2, → Sheet 3']);
    expect(texts(true)).toEqual(['L1']);
  });

  it('gives a new line a new name, and a new name to both ends', () => {
    const { c, lamp, wire } = circuit();
    const two = on(on(c, { line: wire, at: { x: 80, y: 70 } }, 's2'), { part: lamp, port: '2' }, 's2');
    expect(arrows(two).map((p) => p.name)).toEqual(['L1', 'L1', 'L2', 'L2']);
    const [a, b, d, e] = arrows(two);
    if (!a || !b || !d || !e) throw new Error();
    expect(boxesTouch(partBox(b), partBox(e))).toBe(false);
    const named = produce(two, (s) => renameArrow(s, a.id, 'S1'));
    expect(arrows(named).map((p) => p.name)).toEqual(['S1', 'S1', 'L2', 'L2']);
    // a name that is there already takes only this arrow
    const joined = produce(named, (s) => renameArrow(s, e.id, 'S1'));
    expect(arrows(joined).map((p) => p.name)).toEqual(['S1', 'S1', 'L2', 'S1']);
  });
});
