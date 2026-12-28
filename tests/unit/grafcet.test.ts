import { readFileSync } from 'node:fs';
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { addPart } from '../../src/circuit/edit.ts';
import {
  addGrafcet,
  addStep,
  buttonPart,
  coilNote,
  coilsOf,
  grafcetItems,
  layoutGrafcet,
  moveStep,
  ownButtons,
  removeStep,
} from '../../src/circuit/grafcet.ts';
import type { Circuit, Grafcet, GrafcetStep, GrafcetTerm } from '../../src/circuit/types.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { findProblems } from '../../src/simulation/problems.ts';
import { Simulation } from '../../src/simulation/simulation.ts';
import { buttonsOf } from '../../src/study/bench.ts';

const read = (name: string): Circuit => {
  const result = readText(readFileSync(`examples/${name}.pstn`, 'utf8'));
  if (!result.ok || !result.circuits[0]) throw new Error(name);
  return result.circuits[0];
};
/** Two cylinders with their valves and nothing electrical */
const machine = (): Circuit =>
  produce(read('two-cylinders'), (d) => {
    const gone = new Set(d.parts.filter((p) => p.type.startsWith('el.')).map((p) => p.id));
    d.parts = d.parts.filter((p) => !gone.has(p.id));
    d.lines = d.lines.filter((l) => l.medium !== 'electric');
    d.nodes = d.nodes.filter((n) => n.medium !== 'electric');
  });
const idOf = (c: Circuit, name: string): string => c.parts.find((p) => p.name === name)?.id ?? '';
const input = (name: string): GrafcetTerm => ({ kind: 'input', name });
const rod = (c: Circuit, name: string, out: boolean): GrafcetTerm => ({ kind: 'rod', cylinder: idOf(c, name), out });
const step = (id: string, coil: string, ...terms: GrafcetTerm[]): GrafcetStep => ({
  id,
  actions: coil ? [{ coil, mode: 'while' }] : [],
  when: { join: 'and', terms },
});
const sequence = (c: Circuit): Grafcet => ({
  back: '1',
  steps: [
    step('1', '', input('S1'), rod(c, '1A1', false)),
    step('2', '1M1', rod(c, '1A1', true)),
    step('3', '2M1', rod(c, '2A1', true)),
    step('4', '2M2', rod(c, '2A1', false)),
    step('5', '1M2', rod(c, '1A1', false)),
  ],
});
const withChart = (c: Circuit, grafcet = sequence(c)): Circuit => ({ ...c, grafcet });

describe('GRAFCET', () => {
  it('runs A+ B+ B- A- without a single relay, once for every press', () => {
    const c = withChart(machine());
    const sim = new Simulation(c);
    const seen: number[] = [];
    const run = (s: number): void => {
      for (let i = 0; i < s * 100; i++) {
        sim.advance(0.01);
        const now = sim.frame().grafcet?.active ?? -1;
        if (seen.at(-1) !== now) seen.push(now);
      }
    };
    run(1);
    expect(seen).toEqual([0]);
    const s1 = buttonPart('S1').id;
    sim.press(s1, 'main', true);
    run(0.1);
    sim.press(s1, 'main', false);
    run(12);
    expect(seen).toEqual([0, 1, 2, 3, 4, 0]);
    expect(sim.frame().parts.get(idOf(c, '1A1'))?.stroke).toBeLessThan(0.03);
  });

  it('moves the cylinders one after another', () => {
    const c = withChart(machine());
    const sim = new Simulation(c);
    const strokes = (): readonly number[] =>
      ['1A1', '2A1'].map((n) => Math.round(sim.frame().parts.get(idOf(c, n))?.stroke ?? 0));
    sim.press(buttonPart('S1').id, 'main', true);
    const seen: string[] = [];
    let last = -1;
    for (let i = 0; i < 1500 && seen.length < 5; i++) {
      sim.advance(0.01);
      const now = sim.frame().grafcet?.active ?? 0;
      if (now !== last) seen.push(strokes().join());
      last = now;
    }
    expect(seen).toEqual(['0,0', '1,0', '1,1', '1,0', '0,0']);
  });

  it('waits for a time, keeps what was set and takes any of several conditions', () => {
    const c = machine();
    const chart: Grafcet = {
      back: 'a',
      steps: [
        {
          id: 'a',
          actions: [{ coil: '1M1', mode: 'set' }],
          when: { join: 'and', terms: [{ kind: 'time', seconds: 2 }] },
        },
        { id: 'b', actions: [], when: { join: 'or', terms: [input('S1'), input('S2')] } },
        { id: 'c', actions: [{ coil: '1M1', mode: 'reset' }], when: { join: 'and', terms: [] } },
      ],
    };
    const sim = new Simulation(withChart(c, chart));
    const isOn = (): boolean => sim.states().get(c.parts.find((p) => p.coils?.left === '1M1')?.id ?? '')?.left ?? false;
    sim.advance(1.9);
    expect(sim.frame().grafcet?.active).toBe(0);
    sim.advance(0.2);
    expect(sim.frame().grafcet?.active).toBe(1);
    expect(isOn()).toBe(true);
    sim.press(buttonPart('S2').id, 'main', true);
    sim.advance(0.1);
    expect(sim.frame().grafcet?.active).toBe(2);
    expect(isOn()).toBe(false);
  });

  it('takes buttons and limit switches that are drawn, without any wire at them', () => {
    const full = read('two-cylinders');
    const chart: Grafcet = {
      back: '1',
      steps: [step('1', '', input('S1')), step('2', '1M1', input('1B2')), step('3', '2M1')],
    };
    const c = withChart(full, chart);
    expect(ownButtons(c)).toEqual([]);
    const sim = new Simulation(c);
    sim.advance(0.2);
    sim.press(idOf(c, 'S1'), 'main', true);
    sim.advance(0.05);
    expect(sim.frame().grafcet?.active).toBe(1);
    sim.advance(4);
    expect(sim.frame().grafcet?.active).toBe(2);
    // the relays of the example want to switch the same solenoids: the chart wins, and the program says so
    const kinds = findProblems(c, (p) => p.name).map((p) => p.kind);
    expect(kinds).toContain('grafcetAndCoil');
    expect(kinds).toContain('grafcetStays');
  });

  it('knows what a solenoid does with a cylinder', () => {
    const c = machine();
    expect(coilsOf(c)).toEqual(['1M1', '1M2', '2M1', '2M2']);
    expect(['1M1', '1M2', '2M1', '2M2'].map((coil) => coilNote(c, coil, 'en'))).toEqual([
      '1A1 extends',
      '1A1 retracts',
      '2A1 extends',
      '2A1 retracts',
    ]);
    expect(findProblems(withChart(c), (p) => p.name)).toEqual([]);
    expect(buttonsOf(withChart(c)).map((b) => b.part.name)).toEqual(['S1']);
  });

  it('is saved in the file and comes back the same', () => {
    const c = withChart(machine());
    const result = readText(writeCircuit(c));
    expect(result.ok && result.circuits[0]?.grafcet).toEqual(c.grafcet);
  });

  it('steps are added, moved and removed; the way back stays right', () => {
    const c = produce(machine(), (d) => {
      addPart(d, 'el.pushbutton-make', { x: 20, y: 20 });
      addGrafcet(d);
    });
    expect(c.grafcet?.steps[0]?.when.terms).toEqual([input('S1')]);
    expect(c.grafcet?.steps[1]?.actions[0]?.coil).toBe('1M1');
    const [first = '', second = ''] = c.grafcet?.steps.map((s) => s.id) ?? [];
    let added = '';
    const more = produce(c, (d) => {
      added = addStep(d, first);
      moveStep(d, added, 1);
    });
    expect(more.grafcet?.steps.map((s) => s.id)).toEqual([first, second, added]);
    const less = produce(more, (d) => removeStep(d, first));
    expect(less.grafcet?.back).toBe(second);
  });

  it('a long chart goes on in the next column and nothing leaves the sheet', () => {
    const c = machine();
    const steps = Array.from({ length: 19 }, (_, i) => step(String(i), '1M1', input('S1')));
    const chart = withChart(c, { steps, back: '0' });
    const { widthMm, heightMm, places } = layoutGrafcet({ steps, back: '0' });
    expect(new Set(places.map((p) => p.at.x)).size).toBe(3);
    for (const item of grafcetItems(chart, { lang: 'en' }))
      if (item.kind === 'text') {
        expect(item.x).toBeLessThan(widthMm);
        expect(item.y).toBeLessThan(heightMm);
      }
  });
});
