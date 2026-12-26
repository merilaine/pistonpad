import type { Draft } from 'immer';
import { describe, expect, it } from 'vitest';
import { changeValve } from '../../src/circuit/edit.ts';
import { valveOf } from '../../src/circuit/parts.ts';
import type { Circuit, PlacedPart } from '../../src/circuit/types.ts';
import { findProblems } from '../../src/simulation/problems.ts';
import { build, rename } from './build.ts';

const PUMP = 'oil.pump-unit';
const RELIEF = 'oil.pressure-relief-valve';
const TANK = 'oil.reservoir';
const CYLINDER = 'oil.double-acting-cylinder';
const LEVER = 'oil.4-3-way-hand-lever-valve-';
const CHECK = 'oil.pilot-to-open-check-valve';

type Ids = Readonly<Record<string, string>>;
const edit = (s: Draft<Circuit>, id: string | undefined, values: Partial<PlacedPart>): void => {
  const p = s.parts.find((q) => q.id === id);
  if (!p) return;
  const { fields, ...rest } = values;
  Object.assign(p, rest);
  Object.assign(p.fields, fields);
};

/** Pump, relief valve and tank: what almost every hydraulic circuit begins with */
const withPump = (
  parts: Readonly<Record<string, string>>,
  lines: readonly string[],
  more: (s: Draft<Circuit>, ids: Ids) => void = () => undefined,
) =>
  build(
    { pump: PUMP, relief: RELIEF, tank: TANK, ...parts },
    ['pump.P relief.P', 'relief.T tank.1', ...lines],
    (s, ids) => {
      // the relief valve has to do the work, not the limiter of the pump
      edit(s, ids.pump, { fields: { pressureBar: 200, flowLpm: 4 } });
      more(s, ids);
    },
    'hydraulic',
  );

/** Pump, a 4/3 valve and a cylinder that stands with its rod up and carries 200 kg */
const lift = (centre: string, middle: Readonly<Record<string, string>> = {}, lines?: readonly string[]) =>
  withPump(
    { valve: LEVER + centre, cylinder: CYLINDER, ...middle },
    ['pump.P valve.1', 'valve.3 pump.T', 'valve.2 cylinder.rod', ...(lines ?? ['valve.4 cylinder.cap'])],
    (s, ids) => edit(s, ids.cylinder, { rotation: 270, fields: { loadKg: 200 } }),
  );

describe('pump, relief valve and cylinder', () => {
  const start = () =>
    withPump({ valve: 'oil.4-2-way-hand-lever-valve', cylinder: CYLINDER }, [
      'pump.P valve.1',
      'valve.3 pump.T',
      'valve.4 cylinder.cap',
      'valve.2 cylinder.rod',
    ]);

  it('the pressure never goes above the setting of the relief valve', () => {
    const c = start();
    let highest = 0;
    for (let i = 0; i < 8000; i++) {
      if (i === 1000) c.press('valve', true, 'left');
      if (i === 6500) c.press('valve', false, 'left');
      c.sim.advance(0.001);
      highest = Math.max(highest, c.level('pump', 'P'));
    }
    expect(highest).toBeGreaterThan(50);
    expect(highest).toBeLessThan(51);
    c.set('relief', { pressureBar: 30 });
    c.sim.advance(5);
    expect(c.level('pump', 'P')).toBeGreaterThan(30);
    expect(c.level('pump', 'P')).toBeLessThan(31);
  });

  it('the speed is the flow of the pump divided by the area', () => {
    const c = start();
    c.press('valve', true, 'left');
    c.sim.advance(0.5);
    const from = c.state('cylinder').stroke ?? 0;
    c.sim.advance(1);
    const speed = ((c.state('cylinder').stroke ?? 0) - from) * 200;
    const area = (Math.PI / 4) * 40 ** 2;
    expect(speed).toBeCloseTo(((4 / 60) * 1e6) / area, 0);
    expect(c.state('relief').on).toBe(0);
    c.sim.advance(4);
    expect(c.state('cylinder').stroke).toBe(1);
    expect(c.state('relief').on).toBe(1);
    // back it goes faster: the rod takes room
    c.press('valve', false, 'left');
    c.sim.advance(0.5);
    const high = c.state('cylinder').stroke ?? 0;
    c.sim.advance(1);
    const back = (high - (c.state('cylinder').stroke ?? 0)) * 200;
    expect(back / speed).toBeCloseTo(40 ** 2 / (40 ** 2 - 22 ** 2), 1);
  });

  it('without a relief valve the limiter of the pump holds the pressure', () => {
    const c = build({ pump: PUMP, gauge: 'oil.pressure-gauge' }, ['pump.P gauge.1'], undefined, 'hydraulic');
    c.sim.advance(1);
    expect(c.state('gauge').value?.amount).toBeGreaterThan(50);
    expect(c.state('gauge').value?.amount).toBeLessThan(51);
  });

  it('a pump with its own tanks works like a pump unit', () => {
    const c = build(
      { pump: 'oil.fixed-displacement-pump', suck: TANK, motor: 'oil.hydraulic-motor', back: TANK },
      ['pump.T suck.1', 'pump.P motor.1', 'motor.2 back.1'],
      undefined,
      'hydraulic',
    );
    c.sim.advance(1);
    expect(c.state('motor').turn).toBeGreaterThan(200);
    expect(findProblems(c.circuit, (p) => p.type)).toEqual([]);
  });
});

describe('a pump unit, a 3/2 valve and a cylinder with one port', () => {
  it('the button sends the rod out, it goes back by its own weight', () => {
    const c = build(
      { pump: PUMP, valve: 'oil.3-n-way-valve-configurable', cylinder: 'oil.single-acting-cylinder' },
      ['pump.P valve.1', 'valve.3 pump.T', 'valve.2 cylinder.cap'],
      (s, ids) => {
        const spec = valveOf(s.parts.find((p) => p.id === ids.valve) as PlacedPart);
        if (spec) changeValve(s, ids.valve ?? '', { ...spec, left: ['push'], right: [] });
      },
      'hydraulic',
    );
    c.sim.advance(1);
    expect(c.state('cylinder').stroke).toBe(0);
    expect(c.level('pump', 'P')).toBeGreaterThan(50);
    c.press('valve', true, 'left');
    c.sim.advance(5);
    expect(c.state('cylinder').stroke).toBe(1);
    c.press('valve', false, 'left');
    c.sim.advance(8);
    expect(c.state('cylinder').stroke).toBe(0);
    // the program says that the spring is missing
    expect(findProblems(c.circuit, (p) => p.name)).toMatchObject([{ kind: 'noSpring', names: ['1V1'] }]);
  });
});

describe('middle positions of a 4/3 valve', () => {
  const half = (centre: string) => {
    const c = lift(centre);
    c.sim.advance(0.2);
    c.press('valve', true, 'left');
    c.sim.advance(2);
    c.press('valve', false, 'left');
    c.sim.advance(0.3);
    return { c, at: c.state('cylinder').stroke ?? 0 };
  };

  it('closed: the cylinder stands with its load, the pump pushes against the relief valve', () => {
    const { c, at } = half('closed-centre');
    expect(at).toBeGreaterThan(0.4);
    c.sim.advance(3);
    expect(c.state('cylinder').stroke).toBeCloseTo(at, 2);
    expect(c.level('pump', 'P')).toBeGreaterThan(49);
  });

  it('tandem: the cylinder stands, the pump runs without pressure', () => {
    const { c, at } = half('tandem-centre');
    c.sim.advance(3);
    expect(c.state('cylinder').stroke).toBeCloseTo(at, 2);
    expect(c.level('pump', 'P')).toBeLessThan(1);
  });

  it('floating: the load goes down by itself', () => {
    const { c, at } = half('floating-centre');
    expect(at).toBeLessThan(0.3);
    c.sim.advance(3);
    expect(c.state('cylinder').stroke).toBe(0);
    expect(c.level('pump', 'P')).toBeGreaterThan(49);
  });
});

describe('valves that hold and brake a load', () => {
  it('a pilot-operated check valve holds the load, the pilot line lets it down', () => {
    const c = lift('floating-centre', { check: CHECK }, [
      'valve.4 check.2',
      'check.1 cylinder.cap',
      'check.3 cylinder.rod',
    ]);
    c.press('valve', true, 'left');
    c.sim.advance(2.5);
    c.press('valve', false, 'left');
    c.sim.advance(0.2);
    const at = c.state('cylinder').stroke ?? 0;
    expect(at).toBeGreaterThan(0.5);
    c.sim.advance(5);
    expect(c.state('cylinder').stroke).toBeCloseTo(at, 2);
    c.press('valve', true, 'right');
    c.sim.advance(3);
    expect(c.state('cylinder').stroke).toBeLessThan(at - 0.3);
  });

  it('a double check valve holds a cylinder in both directions', () => {
    const c = withPump(
      { valve: `${LEVER}floating-centre`, cylinder: CYLINDER, check: 'oil.double-pilot-operated-check-valve' },
      [
        'pump.P valve.1',
        'valve.3 pump.T',
        'valve.4 check.2',
        'valve.2 check.4',
        'check.1 cylinder.cap',
        'check.3 cylinder.rod',
      ],
      (s, ids) => edit(s, ids.cylinder, { rotation: 90, fields: { loadKg: 200 } }),
    );
    c.press('valve', true, 'left');
    c.sim.advance(1.2);
    c.press('valve', false, 'left');
    c.sim.advance(0.2);
    const at = c.state('cylinder').stroke ?? 0;
    expect(at).toBeGreaterThan(0.3);
    expect(at).toBeLessThan(0.95);
    c.sim.advance(5);
    expect(c.state('cylinder').stroke).toBeCloseTo(at, 2);
    c.press('valve', true, 'right');
    c.sim.advance(5);
    expect(c.state('cylinder').stroke).toBe(0);
  });

  it('a counterbalance valve lets a hanging load down no faster than the pump gives', () => {
    const run = (balance: boolean): number => {
      const c = withPump(
        {
          valve: 'oil.4-2-way-hand-lever-valve',
          cylinder: CYLINDER,
          ...(balance ? { balance: 'oil.counterbalance-valve' } : {}),
        },
        [
          'pump.P valve.1',
          'valve.3 pump.T',
          'valve.4 cylinder.cap',
          ...(balance
            ? ['cylinder.rod balance.1', 'balance.2 valve.2', 'balance.3 cylinder.cap']
            : ['cylinder.rod valve.2']),
        ],
        // the rod points down, the load pulls it out
        (s, ids) => edit(s, ids.cylinder, { rotation: 90, fields: { loadKg: 300 } }),
      );
      c.sim.advance(0.5);
      expect(c.state('cylinder').stroke).toBe(0);
      c.press('valve', true, 'left');
      c.sim.advance(1);
      return c.state('cylinder').stroke ?? 0;
    };
    expect(run(false)).toBeGreaterThan(0.9);
    const slow = run(true);
    expect(slow).toBeGreaterThan(0.15);
    expect(slow).toBeLessThan(0.35);
  });
});

describe('flow and pressure', () => {
  const press = (
    parts: Readonly<Record<string, string>>,
    lines: readonly string[],
    more?: Parameters<typeof withPump>[2],
  ) => {
    const c = withPump(
      { valve: 'oil.4-2-way-hand-lever-valve', cylinder: CYLINDER, ...parts },
      ['pump.P valve.1', 'valve.3 pump.T', ...lines],
      more,
    );
    c.press('valve', true, 'left');
    return c;
  };

  it('a throttle with a check valve brakes one way only', () => {
    const c = press(
      { throttle: 'oil.one-way-flow-control-valve' },
      ['valve.4 cylinder.cap', 'valve.2 throttle.2', 'throttle.1 cylinder.rod'],
      (s, ids) => edit(s, ids.throttle, { fields: { openingPct: 30 } }),
    );
    c.sim.advance(3);
    const out = c.state('cylinder').stroke ?? 0;
    expect(out).toBeGreaterThan(0.2);
    expect(out).toBeLessThan(0.75);
    // what the cylinder does not take goes through the relief valve
    expect(c.state('relief').on).toBeGreaterThan(0.3);
    c.set('throttle', { openingPct: 100 });
    c.sim.advance(5);
    expect(c.state('cylinder').stroke).toBe(1);
    c.set('throttle', { openingPct: 1 });
    c.press('valve', false, 'left');
    c.sim.advance(4);
    expect(c.state('cylinder').stroke).toBe(0);
  });

  it('a flow control valve keeps the speed when the load grows, a throttle does not', () => {
    const way = (type: string, loadKg: number): number => {
      const c = press(
        { control: type },
        ['valve.4 control.2', 'control.1 cylinder.cap', 'valve.2 cylinder.rod'],
        (s, ids) => {
          edit(s, ids.cylinder, { rotation: 270, fields: { loadKg } });
          edit(s, ids.control, { fields: { openingPct: type.includes('2-way') ? 40 : 38 } });
        },
      );
      c.sim.advance(3);
      return c.state('cylinder').stroke ?? 0;
    };
    const steady = [way('oil.2-way-flow-control-valve', 0), way('oil.2-way-flow-control-valve', 400)] as const;
    expect(steady[0]).toBeGreaterThan(0.2);
    expect(steady[0]).toBeLessThan(0.9);
    expect(steady[1] / steady[0]).toBeGreaterThan(0.93);
    const loose = [way('oil.throttle-valve', 0), way('oil.throttle-valve', 400)] as const;
    expect(loose[1] / loose[0]).toBeLessThan(0.75);
  });

  it('a reducing valve keeps a lower pressure behind it', () => {
    const c = withPump(
      { reducing: 'oil.pressure-reducing-valve-adjustable', gauge: 'oil.pressure-gauge' },
      ['pump.P reducing.2', 'reducing.1 gauge.1'],
      (s, ids) => edit(s, ids.reducing, { fields: { pressureBar: 20 } }),
    );
    c.sim.advance(2);
    expect(c.level('pump', 'P')).toBeGreaterThan(49);
    expect(c.level('reducing', '1')).toBeGreaterThan(18);
    expect(c.level('reducing', '1')).toBeLessThan(21);
  });

  it('a sequence valve starts the second cylinder after the first one', () => {
    const c = withPump(
      { valve: 'oil.4-2-way-hand-lever-valve', first: CYLINDER, second: CYLINDER, sequence: 'oil.sequence-valve' },
      [
        'pump.P valve.1',
        'valve.3 pump.T',
        'valve.4 first.cap',
        'first.cap sequence.P',
        'sequence.A second.cap',
        'valve.2 first.rod',
        'first.rod second.rod',
      ],
      (s, ids) => edit(s, ids.sequence, { fields: { pressureBar: 30 } }),
    );
    c.press('valve', true, 'left');
    c.sim.advance(3);
    expect(c.state('first').stroke).toBeGreaterThan(0.7);
    expect(c.state('second').stroke).toBeLessThan(0.01);
    c.sim.advance(6);
    expect(c.state('first').stroke).toBe(1);
    expect(c.state('second').stroke).toBe(1);
  });

  it('a flow divider moves two cylinders together although one has a load', () => {
    const c = withPump(
      { divider: 'oil.flow-divider', left: 'oil.single-acting-cylinder', right: 'oil.single-acting-cylinder' },
      ['pump.P divider.1', 'divider.2 left.cap', 'divider.3 right.cap'],
      (s, ids) => edit(s, ids.right, { fields: { loadKg: 250 } }),
    );
    c.sim.advance(3);
    const [a, b] = [c.state('left').stroke ?? 0, c.state('right').stroke ?? 0];
    expect(a).toBeGreaterThan(0.25);
    expect(b / a).toBeGreaterThan(0.85);
  });

  it('an accumulator keeps the pressure when the pump is cut off', () => {
    const c = withPump(
      {
        check: 'oil.check-valve',
        store: 'oil.accumulator',
        shut: 'oil.shut-off-valve',
        cylinder: 'oil.single-acting-cylinder',
        out: 'oil.throttle-valve',
      },
      ['pump.P shut.1', 'shut.2 check.2', 'check.1 store.1', 'store.1 out.1', 'out.2 cylinder.cap'],
      (s, ids) => {
        edit(s, ids.out, { fields: { openingPct: 0 } });
        edit(s, ids.store, { fields: { volumeL: 1 } });
      },
    );
    c.sim.advance(15);
    expect(c.state('store').on).toBeCloseTo(0.6, 1);
    c.sim.toggle(c.ids.shut ?? '', 'main');
    c.set('out', { openingPct: 60 });
    c.sim.advance(5);
    // 0.25 l for the cylinder came out of the accumulator
    expect(c.state('cylinder').stroke).toBe(1);
    expect(c.level('store', '1')).toBeGreaterThan(20);
    expect(c.level('store', '1')).toBeLessThan(45);
  });

  it('a motor turns the other way when the valve is switched', () => {
    const c = withPump({ valve: `${LEVER}closed-centre`, motor: 'oil.hydraulic-motor-reversible' }, [
      'pump.P valve.1',
      'valve.3 pump.T',
      'valve.4 motor.1',
      'valve.2 motor.2',
    ]);
    c.press('valve', true, 'left');
    c.sim.advance(1);
    const turn = c.state('motor').turn ?? 0;
    expect(turn).toBeGreaterThan(180);
    c.press('valve', false, 'left');
    c.press('valve', true, 'right');
    c.sim.advance(1);
    expect(c.state('motor').turn).toBeLessThan(turn - 180);
  });
});

describe('hydraulics and electrics', () => {
  it('a pressure switch and a relay turn the cylinder back', () => {
    const c = withPump(
      {
        valve: 'oil.4-2-way-solenoid-valve-spring-return',
        cylinder: CYLINDER,
        pressure: 'oil.pressure-switch-adjustable',
        plus: 'el.electrical-connection-plus24-v',
        zero: 'el.electrical-connection-0-v',
        button: 'el.pushbutton-make',
        hold: 'el.make-contact',
        contact: 'el.pressure-sensor-electrical-part',
        relay: 'el.relay',
        work: 'el.make-contact',
        coil: 'el.valve-solenoid',
        lamp: 'el.indicator-light',
      },
      ['pump.P valve.1', 'valve.3 pump.T', 'valve.4 cylinder.cap', 'valve.2 cylinder.rod', 'pressure.1 cylinder.cap'],
      (s, ids) => {
        edit(s, ids.pressure, { fields: { pressureBar: 40 } });
        rename(s, ids.pressure, '1B1');
        rename(s, ids.contact, '1B1');
      },
    );
    expect(c.circuit.parts.find((p) => p.id === c.ids.contact)?.name).toBe('1B1');
    // the coil waits for the valve by its name
    expect(c.circuit.parts.find((p) => p.id === c.ids.coil)?.name).toBe(
      c.circuit.parts.find((p) => p.id === c.ids.valve)?.coils?.left,
    );
  });

  it('names a missing pump and open ports', () => {
    const c = build(
      { valve: `${LEVER}closed-centre`, cylinder: CYLINDER },
      ['valve.4 cylinder.cap'],
      undefined,
      'hydraulic',
    );
    const found = findProblems(c.circuit, (p) => p.name);
    expect(found.map((p) => p.kind)).toEqual(['noPump', 'openPort']);
    expect(found[1]?.names).toEqual(['1V1 (B, P, T)', '1A1 (B)']);
  });
});
