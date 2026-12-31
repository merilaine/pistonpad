import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { drawDiagram } from '../../src/circuit/diagram.ts';
import type { Circuit } from '../../src/circuit/types.ts';
import { readText } from '../../src/files/pstn.ts';
import { Recorder, SAMPLE_S, stepsOf } from '../../src/simulation/record.ts';
import { Simulation } from '../../src/simulation/simulation.ts';
import { build } from './build.ts';

const example = (name: string): Circuit => {
  const read = readText(readFileSync(`examples/${name}.pstn`, 'utf8'));
  if (!read.ok || !read.circuits[0]) throw new Error(name);
  return read.circuits[0];
};

/** Runs a circuit and writes down what its parts do. A button is held for the first half second */
const record = (circuit: Circuit, button: string, seconds: number) => {
  const sim = new Simulation(circuit);
  const recorder = new Recorder(circuit.parts);
  const id = circuit.parts.find((p) => p.name === button && p.type.includes('pushbutton'))?.id ?? '';
  sim.press(id, 'main', true);
  for (let t = 0; t < seconds; t += SAMPLE_S) {
    if (t > 0.5) sim.press(id, 'main', false);
    sim.advance(SAMPLE_S);
    recorder.add(sim.timeS, sim.states());
  }
  return recorder.recording;
};

describe('displacement-step diagram', () => {
  it('shows A+ B+ B− A− as four steps', () => {
    const r = record(example('two-cylinders'), 'S1', 4);
    const steps = stepsOf(r);
    expect(steps).toHaveLength(4);
    const valueAt = (name: string, timeS: number): number => {
      const track = r.tracks.find((t) => t.name === name && t.kind === 'path');
      const i = track?.times.findLastIndex((t) => t <= timeS + 1e-6) ?? 0;
      return Math.round(track?.values[i] ?? Number.NaN);
    };
    const ends = steps.map((s) => [valueAt('1A1', s.toS), valueAt('2A1', s.toS)]);
    expect(ends).toEqual([
      [1, 0],
      [1, 1],
      [1, 0],
      [0, 0],
    ]);
  });

  it('gives every step the same length and draws inside its own size', () => {
    const r = record(example('two-cylinders'), 'S1', 4);
    const d = drawDiagram(r, { mode: 'step', steps: stepsOf(r), lang: 'en', width: 100 });
    const numbers = d.items.flatMap((i) => (i.kind === 'text' ? [[i.text, Math.round(i.x)]] : []));
    expect(numbers).toEqual([
      ['1', 22],
      ['2', 47],
      ['3', 72],
      ['4', 97],
      ['5', 122],
    ]);
    for (const i of d.items) if (i.kind === 'path') expect(i.d).not.toContain('NaN');
  });
});

describe('limit switch for one direction', () => {
  it('works only while the rod goes the chosen way', () => {
    const passes = (actsOn: number): number[] => {
      const c = build(
        {
          p: 'air.compressed-air-supply',
          v: 'air.5-2-way-valve-selector-switch',
          a: 'air.double-acting-cylinder',
          b: 'el.limit-switch-with-roller-make',
        },
        ['p.1 v.1', 'v.4 a.cap', 'v.2 a.rod'],
        (s, ids) => {
          const b = s.parts.find((q) => q.id === ids.b);
          if (b) Object.assign(b.fields, { positionPct: 50, actsOn });
        },
      );
      const wasOn = (): number => {
        let on = 0;
        for (let i = 0; i < 100; i++) {
          c.sim.advance(0.01);
          on = Math.max(on, c.state('b').on ?? 0);
        }
        return on > 0 ? 1 : 0;
      };
      c.press('v', true, 'left');
      const out = wasOn();
      c.press('v', false, 'left');
      c.sim.toggle(c.ids.v ?? '', 'right', ['left']);
      return [out, wasOn()];
    };
    expect(passes(0)).toEqual([1, 1]);
    expect(passes(1)).toEqual([1, 0]);
    expect(passes(2)).toEqual([0, 1]);
  });
});

describe('sensor and its cylinder', () => {
  it('follows another cylinder as soon as it is chosen, while the circuit runs', () => {
    const c = example('two-cylinders');
    const [first, second] = c.parts.filter((p) => ['1A1', '2A1'].includes(p.name)).map((p) => p.id);
    const sensors = c.parts.filter((p) => p.fields.positionPct !== undefined);
    const sim = new Simulation(c);
    const at = (target: string | undefined, place: number): number[] => {
      sim.update({
        ...c,
        parts: c.parts.map((p) =>
          sensors.includes(p) ? { ...p, target, fields: { ...p.fields, positionPct: place } } : p,
        ),
      });
      sim.advance(0.001);
      const states = sim.states();
      return sensors.map((p) => Math.sign(states.get(p.id)?.on ?? 0));
    };
    sim.advance(0.5);
    // both rods are in: a sensor at 0 works, one at 100 does not, and a cylinder that is not there means the first one
    const all = (n: number): number[] => sensors.map(() => n);
    sim.advance(0.2);
    expect(at(first, 0)).toEqual(all(1));
    sim.update(c);
    const button = c.parts.find((p) => p.name === 'S1')?.id ?? '';
    sim.press(button, 'main', true);
    // now the first rod is out and the second one still on its way
    while ((sim.states().get(first ?? '')?.stroke ?? 0) < 1) sim.advance(0.01);
    expect(sim.states().get(second ?? '')?.stroke).toBeLessThan(0.5);
    at(first, 100);
    sim.advance(0.1);
    expect(at(first, 100)).toEqual(all(1));
    at(second, 100);
    sim.advance(0.1);
    expect(at(second, 100)).toEqual(all(0));
  });
});
