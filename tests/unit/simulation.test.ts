import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { addPart, changeValve } from '../../src/circuit/edit.ts';
import { valveOf } from '../../src/circuit/parts.ts';
import { emptyCircuit } from '../../src/circuit/sheet.ts';
import type { Circuit } from '../../src/circuit/types.ts';
import { findProblems, type ProblemKind } from '../../src/simulation/problems.ts';
import { Simulation } from '../../src/simulation/simulation.ts';
import { build, rename } from './build.ts';
import { check1 } from './circuits/check1.ts';

const PLUS = 'el.electrical-connection-plus24-v';
const ZERO = 'el.electrical-connection-0-v';
const CYLINDER = 'air.double-acting-cylinder';
const SUPPLY = 'air.compressed-air-supply';

describe('the first circuit from FluidSIM', () => {
  const start = () => {
    const { circuit, ids } = check1();
    const sim = new Simulation(circuit);
    const line = (a: string, b: string) => {
      const [p, q] = [ids[a], ids[b]];
      const found = circuit.lines.find((l) => {
        const ends = [l.a, l.b].map((e) => ('part' in e ? e.part : ''));
        return ends.includes(p ?? '') && ends.includes(q ?? '');
      });
      return sim.frame().lines.get(found?.id ?? '');
    };
    return {
      sim,
      line,
      stroke: () => sim.frame().parts.get(ids.cylinder ?? '')?.stroke ?? -1,
      on: (key: string) => sim.frame().parts.get(ids[key] ?? '')?.on,
      jet: (key: string) => sim.frame().parts.get(ids[key] ?? '')?.jets?.['3'] ?? 0,
      press: (key: string, side: 'left' | 'main', down: boolean) => sim.press(ids[key] ?? '', side, down),
    };
  };

  it('rests with air only up to the valves', () => {
    const c = start();
    c.sim.advance(0.5);
    expect(c.line('air1', 'left')?.level).toBeCloseTo(6);
    expect(c.line('left', 'cylinder')?.level).toBeCloseTo(0);
    expect(c.stroke()).toBe(0);
  });

  it('goes out and back with the two valves, the other chamber blows out', () => {
    const c = start();
    c.press('left', 'left', true);
    c.sim.advance(0.3);
    expect(c.stroke()).toBeGreaterThan(0.2);
    expect(c.stroke()).toBeLessThan(1);
    expect(c.jet('right')).toBeGreaterThan(0.02);
    c.sim.advance(1);
    expect(c.stroke()).toBe(1);
    expect(c.line('left', 'cylinder')?.level).toBeGreaterThan(5.8);
    // both buttons are up: nothing pushes the piston, it stays
    c.press('left', 'left', false);
    c.sim.advance(1);
    expect(c.line('left', 'cylinder')?.level).toBeCloseTo(0, 1);
    expect(c.stroke()).toBe(1);
    c.press('right', 'left', true);
    c.sim.advance(1.3);
    expect(c.stroke()).toBe(0);
  });

  it('switches K1, and its contact switches K2', () => {
    const c = start();
    c.sim.advance(0.1);
    expect([c.on('k1'), c.on('k2')]).toEqual([0, 0]);
    c.press('button', 'main', true);
    c.sim.advance(0.1);
    expect([c.on('k1'), c.on('k2'), c.on('contact')]).toEqual([1, 1, 1]);
    c.press('button', 'main', false);
    c.sim.advance(0.1);
    expect([c.on('k1'), c.on('k2')]).toEqual([0, 0]);
  });
});

describe('pneumatics', () => {
  it('a spring brings a single-acting cylinder back', () => {
    const c = build(
      { a: 'air.single-acting-cylinder-spring-return', v: 'air.3-2-way-valve-pushbutton-normally-closed', p: SUPPLY },
      ['p.1 v.1', 'v.2 a.cap'],
    );
    c.press('v', true, 'left');
    c.sim.advance(1);
    expect(c.state('a').stroke).toBe(1);
    c.press('v', false, 'left');
    c.sim.advance(2);
    expect(c.state('a').stroke).toBe(0);
  });

  it('an impulse valve remembers the last signal', () => {
    const c = build(
      {
        a: CYLINDER,
        v: 'air.5-2-way-impulse-valve-pneumatic',
        s1: 'air.3-2-way-valve-pushbutton-normally-closed',
        s2: 'air.3-2-way-valve-pushbutton-normally-closed',
        p: SUPPLY,
      },
      ['p.1 v.1', 'v.4 a.cap', 'v.2 a.rod', 's1.2 v.L', 's2.2 v.R', 'p.1 s1.1', 'p.1 s2.1'],
    );
    c.sim.advance(0.5);
    expect(c.state('a').stroke).toBe(0);
    c.press('s1', true, 'left');
    c.sim.advance(0.2);
    c.press('s1', false, 'left');
    c.sim.advance(1);
    expect(c.state('a').stroke).toBe(1);
    c.press('s2', true, 'left');
    c.sim.advance(0.2);
    c.press('s2', false, 'left');
    c.sim.advance(1);
    expect(c.state('a').stroke).toBe(0);
  });

  it('two roller valves make the cylinder go to and fro', () => {
    const c = build(
      {
        a: CYLINDER,
        v: 'air.5-2-way-impulse-valve-pneumatic',
        s1: 'air.3-2-way-roller-lever-valve-normally-closed',
        s2: 'air.3-2-way-roller-lever-valve-normally-closed',
        p: SUPPLY,
      },
      ['p.1 v.1', 'v.4 a.cap', 'v.2 a.rod', 's2.2 v.L', 's1.2 v.R', 'p.1 s1.1', 'p.1 s2.1'],
    );
    const places = ['s1', 's2'].map((k) => c.circuit.parts.find((p) => p.id === c.ids[k])?.fields.positionPct);
    expect(places).toEqual([100, 0]);
    let turns = 0;
    let was = 0;
    for (let i = 0; i < 1000; i++) {
      c.sim.advance(0.01);
      const now = c.state('a').stroke ?? 0;
      if (now === 1 && was < 1) turns++;
      was = now;
    }
    expect(turns).toBeGreaterThan(5);
  });

  it('a side of a valve can have several controls, any of them works', () => {
    const c = build(
      {
        v: 'air.5-2-way-solenoid-valve-spring-return',
        a: CYLINDER,
        p: SUPPLY,
        plus: PLUS,
        zero: ZERO,
        s: 'el.pushbutton-make',
        m: 'el.valve-solenoid',
      },
      ['p.1 v.1', 'v.4 a.cap', 'v.2 a.rod', 'plus.1 s.3', 's.4 m.A1', 'm.A2 zero.1'],
      (s, ids) => {
        const spec = valveOf(s.parts.find((p) => p.id === ids.v) as never);
        if (spec) changeValve(s, ids.v ?? '', { ...spec, left: ['sel', 'idr', 'int', 'sol'] });
        const v = s.parts.find((p) => p.id === ids.v);
        if (v) v.fields.positionPct = 50;
      },
    );
    c.sim.advance(0.5);
    expect(c.state('a').stroke).toBe(0);
    c.press('s', true);
    c.sim.advance(0.15);
    expect(c.state('v').by).toBe('left/sol');
    c.sim.advance(1);
    expect(c.state('a').stroke).toBe(1);
    c.press('s', false);
    // on the way back the roller catches the rod in the middle and sends it out again
    let caught = false;
    for (let i = 0; i < 200; i++) {
      c.sim.advance(0.005);
      if (c.state('v').by === 'left/idr') caught = true;
    }
    expect(caught).toBe(true);
    // a button with a detent stays
    c.sim.toggle(c.ids.v ?? '', 'left', ['right']);
    c.sim.advance(1.5);
    expect(c.state('v').by).toContain('left/sel');
    expect(c.state('a').stroke).toBe(1);
  });

  it('OR needs one signal, AND needs both', () => {
    for (const [type, one, both] of [
      ['air.shuttle-valve-or', 6, 6],
      ['air.two-pressure-valve-and', 0, 6],
    ] as const) {
      const c = build(
        {
          x: type,
          s1: 'air.3-2-way-valve-pushbutton-normally-closed',
          s2: 'air.3-2-way-valve-pushbutton-normally-closed',
          p: SUPPLY,
          g: 'air.pressure-gauge',
        },
        ['p.1 s1.1', 'p.1 s2.1', 's1.2 x.1', 's2.2 x.1b', 'x.2 g.1'],
      );
      for (const [first, second] of [
        ['s1', 's2'],
        ['s2', 's1'],
      ] as const) {
        c.press(first, true, 'left');
        c.sim.advance(0.5);
        expect(c.state('g').value?.amount).toBeCloseTo(one, 1);
        c.press(second, true, 'left');
        c.sim.advance(0.5);
        expect(c.state('g').value?.amount).toBeCloseTo(both, 1);
        c.press(first, false, 'left');
        c.press(second, false, 'left');
        c.sim.advance(0.5);
        expect(c.state('g').value?.amount).toBeCloseTo(0, 1);
      }
    }
  });

  it('a throttle with a check valve brakes one way only', () => {
    const c = build(
      { a: CYLINDER, v: 'air.5-2-way-valve-selector-switch', t: 'air.one-way-flow-control-valve', p: SUPPLY },
      ['p.1 v.1', 'v.4 a.cap', 'v.2 t.1', 't.2 a.rod'],
      (s, ids) => {
        const t = s.parts.find((p) => p.id === ids.t);
        if (t) t.fields.openingPct = 8;
      },
    );
    const time = (goal: number): number => {
      for (let i = 0; i < 2000; i++) {
        c.sim.advance(0.01);
        if (c.state('a').stroke === goal) return i / 100;
      }
      return Infinity;
    };
    // the other chamber has to be full first: it is the air in it that brakes
    c.sim.advance(1);
    c.press('v', true, 'left');
    const out = time(1);
    c.press('v', false, 'left');
    const back = time(0);
    expect(out).toBeGreaterThan(2 * back);
    expect(out).toBeLessThan(20);
  });

  it('a regulator holds its pressure and follows a new value', () => {
    const c = build({ r: 'air.pressure-regulator-with-gauge', p: SUPPLY, g: 'air.pressure-gauge' }, [
      'p.1 r.1',
      'r.2 g.1',
    ]);
    c.sim.advance(1);
    expect(c.state('g').value?.amount).toBeCloseTo(4, 0);
    c.set('r', { pressureBar: 2 });
    c.sim.advance(1);
    expect(c.state('g').value?.amount).toBeCloseTo(2, 0);
  });

  it('a pneumatic timer waits', () => {
    const c = build(
      { d: 'air.time-delay-valve-normally-closed', s: 'air.3-2-way-valve-selector-or-mushroom-button', p: SUPPLY },
      ['p.1 s.1', 's.2 d.12', 'p.1 d.1'],
    );
    c.press('s', true, 'left');
    c.sim.advance(1.8);
    expect(c.state('d').on).toBe(0);
    c.sim.advance(0.5);
    expect(c.state('d').on).toBe(1);
  });

  it('a 5/3 valve with springs stops the cylinder on the way', () => {
    const c = build({ a: CYLINDER, v: 'air.5-3-way-solenoid-valve-mid-position-closed', p: SUPPLY }, [
      'p.1 v.1',
      'v.4 a.cap',
      'v.2 a.rod',
    ]);
    c.press('v', true, 'left');
    c.sim.advance(1.5);
    c.press('v', false, 'left');
    c.sim.advance(0.2);
    c.press('v', true, 'right');
    c.sim.advance(0.3);
    c.press('v', false, 'right');
    c.sim.advance(1);
    const place = c.state('a').stroke ?? 0;
    expect(place).toBeGreaterThan(0.05);
    expect(place).toBeLessThan(0.95);
    expect(c.state('v').slide).toBe(1);
    c.sim.advance(1);
    expect(c.state('a').stroke).toBeCloseTo(place, 2);
  });
});

describe('electrics', () => {
  const HOLD: Readonly<Record<string, string>> = {
    plus: PLUS,
    zero: ZERO,
    on: 'el.pushbutton-make',
    off: 'el.pushbutton-break',
    k: 'el.relay',
    c1: 'el.make-contact',
    c2: 'el.make-contact',
    m: 'el.valve-solenoid',
    v: 'air.5-2-way-solenoid-valve-spring-return',
    a: CYLINDER,
    p: SUPPLY,
  };
  const HOLD_LINES = [
    'plus.1 off.1',
    'off.2 on.3',
    'on.4 k.A1',
    'k.A2 zero.1',
    'off.2 c1.3',
    'c1.4 k.A1',
    'plus.1 c2.3',
    'c2.4 m.A1',
    'm.A2 zero.1',
    'p.1 v.1',
    'v.4 a.cap',
    'v.2 a.rod',
  ];

  it('a relay holds itself, its contact switches the valve and the cylinder moves', () => {
    const c = build(HOLD, HOLD_LINES);
    c.press('on', true);
    c.sim.advance(0.1);
    c.press('on', false);
    c.sim.advance(1);
    expect(c.state('k').on).toBe(1);
    expect(c.state('v').left).toBe(true);
    expect(c.state('a').stroke).toBe(1);
    c.press('off', true);
    c.sim.advance(0.1);
    c.press('off', false);
    c.sim.advance(1);
    expect(c.state('k').on).toBe(0);
    expect(c.state('a').stroke).toBe(0);
  });

  it('time relays switch on later and switch off later', () => {
    for (const [type, on, off] of [
      ['el.relay-with-switch-on-delay', [0, 1], [0]],
      ['el.relay-with-switch-off-delay', [1, 1], [1, 0]],
    ] as const) {
      const c = build(
        { plus: PLUS, zero: ZERO, s: 'el.pushbutton-make', k: type, c: 'el.make-contact', h: 'el.indicator-light' },
        ['plus.1 s.3', 's.4 k.A1', 'k.A2 zero.1', 'plus.1 c.3', 'c.4 h.1', 'h.2 zero.1'],
      );
      const lamp = (): number => Math.round(c.state('h').on ?? 0);
      c.press('s', true);
      c.sim.advance(1);
      const first = lamp();
      c.sim.advance(1.5);
      expect([first, lamp()]).toEqual(on);
      c.press('s', false);
      const after = off.map((_, i) => {
        c.sim.advance(i === 0 ? 1 : 1.5);
        return lamp();
      });
      expect(after).toEqual(off);
    }
  });

  it('limit switches and a pressure switch follow the pneumatic side', () => {
    const c = build(
      {
        plus: PLUS,
        zero: ZERO,
        b: 'el.limit-switch-with-roller-make',
        h: 'el.indicator-light',
        a: CYLINDER,
        v: 'air.5-2-way-valve-selector-switch',
        p: SUPPLY,
        w: 'air.pressure-switch-adjustable',
        e: 'el.pressure-sensor-electrical-part',
        g: 'el.indicator-light',
      },
      [
        'plus.1 b.3',
        'b.4 h.1',
        'h.2 zero.1',
        'p.1 v.1',
        'v.4 a.cap',
        'v.2 a.rod',
        'a.cap w.1',
        'plus.1 e.+',
        'e.- zero.1',
        'e.n3 g.1',
        'g.2 zero.1',
      ],
    );
    c.sim.advance(0.3);
    expect([c.state('h').on, Math.round(c.state('g').on ?? 0)]).toEqual([0, 0]);
    c.press('v', true, 'left');
    c.sim.advance(1.5);
    expect([Math.round(c.state('h').on ?? 0), Math.round(c.state('g').on ?? 0)]).toEqual([1, 1]);
    // the rod leaves the switch and it lets go
    c.press('v', false, 'left');
    c.sim.toggle(c.ids.v ?? '', 'right', ['left']);
    c.sim.advance(1.5);
    expect(c.state('a').stroke).toBe(0);
    expect(c.state('h').on).toBeLessThan(0.01);
  });

  it('two cylinders go A+ B+ B− A− after one press of the button', () => {
    const IMPULSE = 'air.5-2-way-solenoid-impulse-valve';
    const LIMIT = 'el.limit-switch-with-roller-make';
    const c = build(
      {
        p: SUPPLY,
        a: CYLINDER,
        b: CYLINDER,
        va: IMPULSE,
        vb: IMPULSE,
        plus: PLUS,
        zero: ZERO,
        start: 'el.pushbutton-make',
        a0: LIMIT,
        a1: LIMIT,
        b0: LIMIT,
        b1: 'el.limit-switch-with-roller-break',
        k: 'el.relay',
        hold: 'el.make-contact',
        kA: 'el.make-contact',
        kB: 'el.make-contact',
        backB: 'el.break-contact',
        backA: 'el.break-contact',
        m1: 'el.valve-solenoid',
        m2: 'el.valve-solenoid',
        m3: 'el.valve-solenoid',
        m4: 'el.valve-solenoid',
      },
      [
        'p.1 va.1',
        'p.1 vb.1',
        'va.4 a.cap',
        'va.2 a.rod',
        'vb.4 b.cap',
        'vb.2 b.rod',
        // K1 = (start · a0 + K1) · not b1
        'plus.1 start.3',
        'start.4 a0.3',
        'a0.4 b1.1',
        'plus.1 hold.3',
        'hold.4 b1.1',
        'b1.2 k.A1',
        'k.A2 zero.1',
        // A+ = K1, B+ = K1 · a1, B− = not K1, A− = not K1 · b0
        'plus.1 kA.3',
        'kA.4 m1.A1',
        'plus.1 kB.3',
        'kB.4 a1.3',
        'a1.4 m3.A1',
        'plus.1 backB.1',
        'backB.2 m4.A1',
        'plus.1 backA.1',
        'backA.2 b0.3',
        'b0.4 m2.A1',
        ...['m1', 'm2', 'm3', 'm4'].map((m) => `${m}.A2 zero.1`),
      ],
      (s, ids) => {
        const set = (key: string, target: string, positionPct: number): void => {
          const p = s.parts.find((q) => q.id === ids[key]);
          if (p) Object.assign(p, { target: ids[target], fields: { ...p.fields, positionPct } });
        };
        set('a0', 'a', 0);
        set('a1', 'a', 100);
        set('b0', 'b', 0);
        set('b1', 'b', 100);
        for (const [valve, left, right] of [
          ['va', 'A+', 'A-'],
          ['vb', 'B+', 'B-'],
        ] as const) {
          const p = s.parts.find((q) => q.id === ids[valve]);
          if (p) p.coils = { left, right };
        }
        for (const [key, name] of [
          ['m1', 'A+'],
          ['m2', 'A-'],
          ['m3', 'B+'],
          ['m4', 'B-'],
        ] as const)
          rename(s, ids[key], name);
      },
    );
    const steps: string[] = [];
    const was = { a: 0, b: 0 };
    const run = (seconds: number): void => {
      for (let i = 0; i < seconds * 100; i++) {
        c.sim.advance(0.01);
        for (const key of ['a', 'b'] as const) {
          const now = c.state(key).stroke ?? 0;
          if (now === 1 && was[key] < 1) steps.push(`${key.toUpperCase()}+`);
          if (now === 0 && was[key] > 0) steps.push(`${key.toUpperCase()}-`);
          was[key] = now;
        }
      }
    };
    run(0.5);
    expect(steps).toEqual([]);
    for (let cycle = 0; cycle < 3; cycle++) {
      steps.length = 0;
      c.press('start', true);
      run(0.05);
      c.press('start', false);
      run(4);
      expect(steps).toEqual(['A+', 'B+', 'B-', 'A-']);
    }
    expect(findProblems(c.circuit, (p) => p.name || p.type).map((p) => p.kind)).toEqual([]);
  });

  it('two lamps in a row get half of the voltage each', () => {
    const c = build({ plus: PLUS, zero: ZERO, a: 'el.indicator-light', b: 'el.indicator-light', v: 'el.voltmeter' }, [
      'plus.1 a.1',
      'a.2 b.1',
      'b.2 zero.1',
      'v.1 b.1',
      'v.2 zero.1',
    ]);
    c.sim.advance(0.01);
    expect(c.state('v').value?.amount).toBeCloseTo(12, 0);
  });

  it('sees a short circuit', () => {
    const c = build({ plus: PLUS, zero: ZERO, s: 'el.pushbutton-make' }, ['plus.1 s.3', 's.4 zero.1']);
    expect(c.sim.short).toBeUndefined();
    c.press('s', true);
    c.sim.advance(0.01);
    expect(c.sim.short).toBe('direct');
  });
});

describe('forgotten things', () => {
  const kinds = (c: Circuit): ProblemKind[] => findProblems(c, (p) => p.name || p.type).map((p) => p.kind);

  it('finds nothing in a finished circuit', () => {
    expect(kinds(check1().circuit)).toEqual([]);
  });

  it('names open ports, missing supply, coils and relays', () => {
    const c = produce(emptyCircuit('pneumatic', '', 'en'), (s) => {
      addPart(s, 'air.5-2-way-solenoid-valve-spring-return', { x: 50, y: 50 });
      addPart(s, 'el.make-contact', { x: 100, y: 50 });
      addPart(s, 'el.limit-switch-with-roller-make', { x: 120, y: 50 });
    });
    expect(kinds(c)).toEqual([
      'noAir',
      'openPort',
      'noPlus',
      'noZero',
      'openWire',
      'solenoidWithoutCoil',
      'contactWithoutRelay',
      'sensorWithoutCylinder',
    ]);
  });
});

describe('names that join two circuits', () => {
  it('gives a coil the name of the solenoid that waits for it', () => {
    const c = produce(emptyCircuit('pneumatic', '', 'en'), (s) => {
      const v = addPart(s, 'air.3-n-way-valve-configurable', { x: 50, y: 50 });
      const part = s.parts.find((p) => p.id === v);
      const spec = part && valveOf(part);
      if (spec) changeValve(s, v, { ...spec, left: ['sol'], right: ['sol'] });
      addPart(s, 'el.valve-solenoid', { x: 100, y: 50 });
      addPart(s, 'el.valve-solenoid', { x: 120, y: 50 });
      rename(s, s.parts[2]?.id, '1M2');
    });
    expect(c.parts[0]?.coils).toEqual({ left: '1M1', right: '1M2' });
    expect(c.parts.slice(1).map((p) => p.name)).toEqual(['1M1', '1M2']);
  });
});
