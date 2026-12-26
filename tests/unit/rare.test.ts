import { describe, expect, it } from 'vitest';
import { allParts } from '../../src/catalog/index.ts';
import type { PlacedPart } from '../../src/circuit/types.ts';
import { isUnknownToAir } from '../../src/simulation/air.ts';
import { isUnknownToElectric } from '../../src/simulation/electric.ts';
import { isUnknownToOil } from '../../src/simulation/oil.ts';
import { Simulation } from '../../src/simulation/simulation.ts';
import { build } from './build.ts';

const SUPPLY = 'air.compressed-air-supply';
const GAUGE = 'air.pressure-gauge';
const PLUS = 'el.electrical-connection-plus24-v';
const ZERO = 'el.electrical-connection-0-v';
const run = (...args: Parameters<typeof build>) => {
  const { circuit, ids } = build(...args);
  const sim = new Simulation(circuit);
  const state = (key: string) => sim.frame().parts.get(ids[key] ?? '') ?? {};
  return {
    sim,
    ids,
    circuit,
    state,
    value: (key: string): number => state(key).value?.amount ?? Number.NaN,
    set: (key: string, fields: Record<string, number>): void =>
      sim.update({
        ...circuit,
        parts: circuit.parts.map((p) => (p.id === ids[key] ? { ...p, fields: { ...p.fields, ...fields } } : p)),
      }),
    hold: (key: string, down = true): void => sim.press(ids[key] ?? '', 'left', down),
  };
};

it('knows every part of the catalog', () => {
  const unknown = allParts.filter((d) => {
    const p = {
      id: 'x',
      type: d.id,
      x: 0,
      y: 0,
      rotation: 0,
      mirrored: false,
      name: '',
      fields: d.fields,
    } as PlacedPart;
    return isUnknownToAir(p) || isUnknownToOil(p) || isUnknownToElectric(p);
  });
  expect(unknown.map((p) => p.id)).toEqual([]);
});

const BUTTON = 'air.3-2-way-valve-pushbutton-normally-closed';

describe('air', () => {
  it('multiple-position cylinder stops in the middle, at the end and comes back', () => {
    const t = run(
      { s: SUPPLY, a: BUTTON, b: BUTTON, c: BUTTON, z: 'air.multiple-position-cylinder' },
      ['s.1 a.1', 's.1 b.1', 's.1 c.1', 'a.2 z.1', 'b.2 z.3', 'c.2 z.4'],
      (s, ids) => {
        for (const p of s.parts) if (p.id === ids.z) p.fields.loadKg = 1;
      },
    );
    t.sim.toggle(t.ids.a ?? '', 'left');
    t.sim.advance(2);
    expect(t.state('z').stroke).toBeCloseTo(0.5, 2);
    expect(t.state('z').first).toBeCloseTo(1, 2);
    t.sim.toggle(t.ids.b ?? '', 'left');
    t.sim.advance(2);
    expect(t.state('z').stroke).toBeCloseTo(1, 2);
    t.sim.toggle(t.ids.b ?? '', 'left');
    t.sim.toggle(t.ids.a ?? '', 'left');
    t.sim.toggle(t.ids.c ?? '', 'left');
    t.sim.advance(3);
    expect(t.state('z').stroke).toBeCloseTo(0, 2);
    expect(t.state('z').first).toBeCloseTo(0, 2);
  });

  it('semi-rotary actuator turns to one end and back', () => {
    const t = run({ s: SUPPLY, v: 'air.5-2-way-valve-selector-switch', r: 'air.semi-rotary-actuator' }, [
      's.1 v.1',
      'v.4 r.1',
      'v.2 r.2',
    ]);
    t.sim.advance(1.5);
    const rest = t.state('r').stroke ?? 0;
    t.sim.toggle(t.ids.v ?? '', 'left');
    t.sim.advance(1.5);
    const turned = t.state('r').stroke ?? 0;
    expect(Math.abs(turned - rest)).toBeCloseTo(1, 2);
  });

  it('closing compensator with 3 on its outlet is a regulator, opening one with 3 on its inlet a sequence valve', () => {
    const c = run({ s: SUPPLY, k: 'air.closing-pressure-compensator', g: GAUGE }, ['s.1 k.1', 'k.2 g.1', 'k.2 k.3']);
    c.sim.advance(3);
    expect(c.value('g')).toBeGreaterThan(3.6);
    expect(c.value('g')).toBeLessThan(4.1);
    const o = run(
      { s: SUPPLY, k: 'air.opening-pressure-compensator-adjustable', g: GAUGE },
      ['s.1 k.1', 'k.2 g.1', 'k.1 k.3'],
      (s, ids) => {
        for (const p of s.parts) if (p.id === ids.s) p.fields.pressureBar = 2;
      },
    );
    o.sim.advance(2);
    expect(o.value('g')).toBeLessThan(0.1);
    o.set('s', { pressureBar: 6 });
    o.sim.advance(2);
    expect(o.value('g')).toBeGreaterThan(5.5);
  });

  it('vacuum valve switches when the ejector has made its vacuum', () => {
    const t = run(
      {
        s: SUPPLY,
        b: BUTTON,
        e: 'air.vacuum-ejector',
        c: 'air.suction-cup',
        v: 'air.vacuum-actuator-adjustable',
        g: GAUGE,
      },
      ['s.1 b.1', 'b.2 e.1', 'e.2 c.1', 'e.2 v.1v', 's.1 v.1', 'v.2 g.1'],
    );
    t.sim.advance(1);
    expect(t.value('g')).toBeLessThan(0.1);
    t.hold('b');
    t.sim.advance(1);
    expect(t.value('v')).toBeLessThan(-0.4);
    expect(t.value('g')).toBeGreaterThan(5.5);
    t.hold('b', false);
    t.sim.advance(2);
    expect(t.value('g')).toBeLessThan(0.1);
  });

  it('ring sensor gives a signal only while the rod is at its place', () => {
    const t = run(
      { s: SUPPLY, b: BUTTON, z: 'air.single-acting-cylinder-spring-return', r: 'air.ring-sensor', g: GAUGE },
      ['s.1 b.1', 'b.2 z.cap', 's.1 r.1', 'r.2 g.1'],
    );
    t.sim.advance(1);
    expect(t.value('g')).toBeLessThan(0.2);
    t.hold('b');
    t.sim.advance(2);
    expect(t.value('g')).toBeGreaterThan(5);
    t.hold('b', false);
    t.sim.advance(2);
    expect(t.value('g')).toBeLessThan(0.2);
  });

  it('step modules pass the turn one to another and reset the one before', () => {
    const t = run(
      {
        s: SUPPLY,
        start: BUTTON,
        x1: BUTTON,
        x2: BUTTON,
        a: 'air.stepper-module-step',
        b: 'air.stepper-module-step',
        c: 'air.stepper-module-last-step',
      },
      [
        ...['a', 'b', 'c'].map((m) => `s.1 ${m}.4`),
        ...['start', 'x1', 'x2'].map((b) => `s.1 ${b}.1`),
        'start.2 c.X',
        'x1.2 a.X',
        'x2.2 b.X',
        'a.2 b.3',
        'b.2 c.3',
        'c.2 a.3',
        'b.Z a.1',
        'c.Z b.1',
        'a.Z c.1',
      ],
    );
    const active = (): string => ['a', 'b', 'c'].filter((m) => t.state(m).on).join('');
    const push = (button: string): void => {
      t.hold(button);
      t.sim.advance(0.5);
      t.hold(button, false);
      t.sim.advance(0.3);
    };
    t.sim.advance(0.5);
    expect(active()).toBe('c');
    push('x1');
    expect(active(), 'a confirmation that is not awaited changes nothing').toBe('c');
    push('start');
    expect(active()).toBe('a');
    push('x1');
    expect(active()).toBe('b');
    push('x2');
    expect(active()).toBe('c');
  });

  it('sequencer waits for the start, then for every confirmation', () => {
    const t = run(
      { s: SUPPLY, q: 'air.pneumatic-sequencer-12-steps', start: BUTTON, x: BUTTON },
      ['s.1 q.25', 's.1 start.1', 's.1 x.1', 'start.2 q.26', 'x.2 q.2', 'x.2 q.4'],
      (s, ids) => {
        for (const p of s.parts) if (p.id === ids.q) p.fields.count = 3;
      },
    );
    t.sim.advance(0.5);
    expect(t.value('q')).toBe(0);
    t.hold('start');
    t.sim.advance(0.3);
    t.hold('start', false);
    t.sim.advance(0.3);
    expect(t.value('q')).toBe(1);
    t.hold('x');
    t.sim.advance(0.3);
    expect(t.value('q')).toBe(3);
  });
});

describe('oil', () => {
  const PUMP = 'oil.pump-unit-simplified';
  it('compensators: regulator and sequence valve', () => {
    const c = run(
      { s: PUMP, k: 'oil.closing-pressure-compensator', g: 'oil.pressure-gauge' },
      ['s.P k.1', 'k.2 g.1', 'k.2 k.3'],
      undefined,
      'hydraulic',
    );
    c.sim.advance(3);
    expect(c.value('g')).toBeGreaterThan(20);
    expect(c.value('g')).toBeLessThan(36);
  });

  it('cartridge valves: a pressure at 3 keeps one closed and closes the other', () => {
    for (const type of ['oil.opening-cartridge-valve', 'oil.closing-cartridge-valve']) {
      const t = run(
        { s: PUMP, v: type, g: 'oil.pressure-gauge', t: 'oil.reservoir' },
        ['s.P v.1', 's.P g.1', 'v.2 t.1'],
        undefined,
        'hydraulic',
      );
      t.sim.advance(1);
      // without a pressure at 3 the oil runs through both to the tank
      expect(t.value('g'), type).toBeLessThan(6);
      const p = run(
        { s: PUMP, v: type, g: 'oil.pressure-gauge', t: 'oil.reservoir', x: PUMP },
        ['s.P v.1', 's.P g.1', 'x.P v.3', 'v.2 t.1'],
        undefined,
        'hydraulic',
      );
      p.sim.advance(1);
      expect(p.value('g'), type).toBeGreaterThan(45);
    }
  });

  it('warms up, and the tank gives oil to the cylinder', () => {
    const t = run(
      {
        s: PUMP,
        v: 'oil.4-2-way-solenoid-valve-spring-return',
        z: 'oil.double-acting-cylinder',
        w: 'oil.thermometer',
        l: 'oil.liquid-level-indicator',
        r: 'oil.reservoir',
      },
      ['s.P v.1', 'v.3 r.1', 'v.4 z.cap', 'v.2 z.rod', 'r.1 l.1', 'r.1 w.1'],
      undefined,
      'hydraulic',
    );
    t.sim.advance(1);
    const [cold, full] = [t.value('w'), t.value('l')];
    t.sim.toggle(t.ids.v ?? '', 'left');
    t.sim.advance(20);
    expect(t.value('w')).toBeGreaterThan(cold + 0.3);
    expect(t.value('w')).toBeLessThan(cold + 2);
    expect(Math.abs(t.value('l') - full)).toBeGreaterThan(0.002);
  });
});

describe('signals of 0…10 V', () => {
  it('sensor halves are joined by the name, the wire at the symbol has the same voltage', () => {
    const t = run(
      {
        s: SUPPLY,
        b: 'air.analog-pressure-sensor',
        h: 'el.analog-pressure-sensor-electrical-part',
        p: PLUS,
        z: ZERO,
        m: 'el.voltmeter',
        n: 'el.voltmeter',
      },
      ['s.1 b.1', 'p.1 h.1', 'h.2 z.1', 'h.3 m.1', 'm.2 z.1', 'b.2 n.1', 'n.2 z.1'],
    );
    t.sim.advance(1);
    expect(t.circuit.parts.find((q) => q.id === t.ids.h)?.name).toBe(
      t.circuit.parts.find((q) => q.id === t.ids.b)?.name,
    );
    expect(t.value('m')).toBeCloseTo(6, 1);
    expect(t.value('n')).toBeCloseTo(6, 1);
  });

  it('generator, setpoint card and encoder', () => {
    const g = run(
      { e: 'el.function-generator', z: ZERO, m: 'el.voltmeter' },
      ['e.1 m.1', 'm.2 z.1'],
      (s, ids) => {
        for (const p of s.parts)
          if (p.id === ids.e) Object.assign(p.fields, { wave: 1, freqHz: 1, ampV: 4, offsetV: 5 });
      },
      'electric',
    );
    g.sim.advance(0.25);
    expect(g.value('m')).toBeCloseTo(9, 1);
    g.sim.advance(0.5);
    expect(g.value('m')).toBeCloseTo(1, 1);
    const c = run(
      { e: 'el.setpoint-value-card', p: PLUS, z: ZERO, m: 'el.voltmeter', s: 'el.pushbutton-make' },
      ['p.1 e.1', 'e.2 z.1', 'p.1 s.3', 's.4 e.5', 'e.3 m.1', 'm.2 z.1'],
      undefined,
      'electric',
    );
    c.sim.advance(0.5);
    expect(c.value('m')).toBeCloseTo(0, 1);
    c.sim.press(c.ids.s ?? '', 'main', true);
    c.sim.advance(0.3);
    expect(c.value('m')).toBeCloseTo(3, 0);
    c.sim.advance(1);
    expect(c.value('m')).toBeCloseTo(6, 1);
  });

  it('amplifier opens a proportional valve as far as its input says', () => {
    const at = (volts: number): number => {
      const t = run(
        {
          s: 'oil.pump-unit-simplified',
          v: 'oil.proportional-4-3-way-valve',
          c: 'el.proportional-valve-solenoid',
          e: 'el.setpoint-value-card',
          a: 'el.proportional-amplifier-1-channel',
          p: PLUS,
          z: ZERO,
          y: 'oil.double-acting-cylinder',
          r: 'oil.reservoir',
        },
        [
          's.P v.1',
          'v.3 r.1',
          'v.4 y.cap',
          'v.2 y.rod',
          'p.1 e.1',
          'e.2 z.1',
          'p.1 e.4',
          'p.1 a.4',
          'a.5 z.1',
          'e.3 a.1',
          'a.2 z.1',
          'a.3 c.A1',
          'c.A2 z.1',
        ],
        (s, ids) => {
          for (const p of s.parts) if (p.id === ids.e) Object.assign(p.fields, { set1V: volts, rampS: 0 });
        },
        'hydraulic',
      );
      t.sim.advance(1);
      return t.state('v').slide ?? Number.NaN;
    };
    expect(at(0)).toBeCloseTo(1, 1);
    expect(Math.abs(at(5) - 1)).toBeCloseTo(0.5, 1);
    expect(Math.abs(at(10) - 1)).toBeCloseTo(1, 1);
  });
});
