import type { ValveSpec } from '../catalog/types.ts';
import { isCylinder } from '../circuit/links.ts';
import { valveOf } from '../circuit/parts.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { ringSensor, SIGNAL_BAR, sequencer, stepModule, vacuumValve } from './airLogic.ts';
import { AirNetwork } from './airNetwork.ts';
import { analogSensor, compensator, multiplePosition, semiRotary } from './fluidMore.ts';
import {
  cylinder,
  type FluidContext,
  type FluidPart,
  gaugeAt,
  gaugePart,
  type Maker,
  NOTHING,
  opened,
  Passages,
  pressureSwitch,
  through,
  twoInlets,
  valve,
} from './fluidParts.ts';
import type { FluidKind } from './fluidSystem.ts';
import type { PartState } from './types.ts';

/* What every pneumatic part does with the air. Sonic conductances are in litres per second and bar */

const VALVE_C = 0.1;
const BIG_VALVE_C = 0.16;
const TUBE_C = 0.6;
const SILENCER_C = 0.35;
const LEAK_C = 0.15;
const THROTTLE_C = 0.12;

/** A regulator closes little by little when the pressure comes near to the set one */
const regulated = (set: number, now: number, c: number): number => c * Math.min(1, Math.max(0, (set - now) / 0.15));

const source =
  (port: string): Maker =>
  (part, at) => {
    const own = at.netOf(part.id, port);
    at.network.keep(own);
    return {
      before: (_, p) => at.network.hold(own, p.fields.pressureBar ?? 6),
      flows: () => ({ [port]: at.network.supplied(own) }),
    };
  };

const serviceUnit: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const way = ways.add('1', '2');
  // drawn alone, the unit stands for the whole supply
  const alone = !at.isJoined(part.id, '1');
  if (alone) at.network.keep(at.netOf(part.id, '1'));
  return {
    before: (_, p) => {
      const set = p.fields.pressureBar ?? 6;
      if (alone) at.network.hold(at.netOf(part.id, '1'), set + 1);
      way.c = regulated(set, at.network.gauge(way.b), TUBE_C);
    },
    flows: ways.flows,
  };
};

const regulator =
  (relieving: boolean): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = ways.add('1', '2');
    const relief = ways.add('2', 'out');
    const gauge = gaugeAt(part, at);
    return {
      before: (_, p) => {
        const set = p.fields.pressureBar ?? 4;
        way.c = regulated(set, gauge('2'), BIG_VALVE_C);
        relief.c = relieving ? regulated(gauge('2'), set + 0.1, VALVE_C) : 0;
      },
      state: (p) => ({
        // the arrow leaves its place when the pressure is reached
        on: Math.min(1, Math.max(0, ((p.fields.pressureBar ?? 4) - gauge('2')) / 0.5)),
        ...(part.type.includes('gauge') ? { value: { amount: gauge('2'), unit: 'bar' as const } } : {}),
      }),
      flows: ways.flows,
    };
  };

/** Free from "from" to "to", the other way it closes. "opening" is the throttle beside it */
const oneWay =
  (from: string, to: string, springBar = 0, throttle?: (p: PlacedPart) => number): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = ways.add(from, to);
    const gauge = gaugeAt(part, at);
    return {
      before: (_, p) => {
        const free = gauge(from) > gauge(to) + springBar;
        way.c = free ? BIG_VALVE_C : (throttle?.(p) ?? 0);
      },
      flows: ways.flows,
    };
  };

const pilotCheck =
  (opens: boolean, springBar: number): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = ways.add('2', '1');
    const gauge = gaugeAt(part, at);
    return {
      before: () => {
        const pilot = gauge('3') > 1;
        const free = gauge('2') > gauge('1') + springBar;
        way.c = (opens ? pilot || free : free && !pilot) ? BIG_VALVE_C : 0;
      },
      flows: ways.flows,
    };
  };

const quickExhaust: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const way = ways.add('1', '2');
  const out = ways.add('2', 'out');
  const gauge = gaugeAt(part, at);
  return {
    before: () => {
      const feeds = gauge('1') >= gauge('2') - 0.05;
      way.c = feeds ? VALVE_C : 0;
      out.c = feeds ? 0 : 0.4;
    },
    state: () => ({ jets: { out: out.flow } }),
    flows: ways.flows,
  };
};

const exhaust =
  (c: (p: PlacedPart) => number): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = ways.add('1', 'out');
    return {
      before: (_, p) => {
        way.c = c(p);
      },
      state: () => ({ jets: { out: way.flow } }),
      flows: ways.flows,
    };
  };

const reservoir =
  (ports: readonly string[]): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    if (ports.length > 1) ways.add('1', '2', TUBE_C);
    return {
      volumes: (p) => at.addVolume(part.id, '1', p.fields.volumeL ?? 1),
      flows: ways.flows,
    };
  };

/** 3/2 inside a bigger symbol: joins port 2 with 1 or lets it out */
const inner32 = (
  part: PlacedPart,
  at: FluidContext,
  isOpen: (dt: number, p: PlacedPart) => boolean,
  more: () => PartState = () => ({}),
): FluidPart => {
  const ways = new Passages(part, at);
  const feed = ways.add('1', '2');
  const out = ways.add('2', 'out');
  let open = false;
  return {
    before: (dt, p) => {
      open = isOpen(dt, p);
      feed.c = open ? VALVE_C : 0;
      out.c = open ? 0 : VALVE_C;
    },
    state: () => ({ ...more(), on: open ? 1 : 0, jets: { out: out.flow } }),
    flows: ways.flows,
  };
};

const sequence: Maker = (part, at) => {
  const gauge = gaugeAt(part, at);
  let on = false;
  return inner32(part, at, (_, p) => {
    const set = p.fields.pressureBar ?? 4;
    on = on ? gauge('12') > set - 0.3 : gauge('12') >= set;
    return on;
  });
};

const delay =
  (normallyOpen: boolean): Maker =>
  (part, at) => {
    const gauge = gaugeAt(part, at);
    let waited = 0;
    return inner32(
      part,
      at,
      (dt, p) => {
        waited = gauge('12') > SIGNAL_BAR ? waited + dt : 0;
        const isDone = waited > 0 && waited >= (p.fields.delayS ?? 0);
        return isDone !== normallyOpen;
      },
      () => ({ value: { amount: waited, unit: 's' } }),
    );
  };

const counter: Maker = (part, at) => {
  const gauge = gaugeAt(part, at);
  let count = 0;
  let was = false;
  return inner32(
    part,
    at,
    (_, p) => {
      const now = was ? gauge('12') > 1 : gauge('12') > SIGNAL_BAR;
      if (now && !was) count++;
      was = now;
      if (gauge('10') > SIGNAL_BAR) count = 0;
      return count >= (p.fields.count ?? 1);
    },
    () => ({ value: { amount: count, unit: 'times' } }),
  );
};

/** Both hands have to press within half a second */
const twoHands: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const feed = ways.add('1', '2');
  const out = ways.add('2', '3');
  const gauge = gaugeAt(part, at);
  let alone = 0;
  let on = false;
  return {
    before: (dt) => {
      const [a, b] = [gauge('1') > SIGNAL_BAR, gauge('1b') > SIGNAL_BAR];
      if (a && b) on = on || alone <= 0.5;
      else {
        on = false;
        alone = a || b ? alone + dt : 0;
      }
      feed.c = on ? VALVE_C : 0;
      out.c = on ? 0 : VALVE_C;
    },
    state: () => ({ on: on ? 1 : 0 }),
    flows: ways.flows,
  };
};

const ejector: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const blow = ways.add('1', 'out', 0.05);
  const rest = ways.add('2', 'out');
  const stream = at.spareNet();
  at.network.keep(stream);
  const suck = at.network.open(at.netOf(part.id, '2'), stream);
  const gauge = gaugeAt(part, at);
  return {
    before: () => {
      // the stream takes air away until 0.7 bar below the atmosphere is reached
      const runs = gauge('1') > 0.5;
      at.network.hold(stream, -0.7 * Math.min(1, Math.max(0, gauge('1')) / 5));
      suck.c = runs ? VALVE_C : 0;
      rest.c = runs ? 0 : VALVE_C;
    },
    state: () => ({ jets: { out: blow.flow } }),
    flows: () => {
      const into = ways.flows();
      return { ...into, 2: (into['2'] ?? 0) - suck.flow };
    },
  };
};

const suctionCup: Maker = (part, at) => ({
  state: () => ({ on: gaugeAt(part, at)('1') < -0.3 ? 1 : 0, value: { amount: gaugeAt(part, at)('1'), unit: 'bar' } }),
  flows: () => ({}),
});

const PASSING = through(TUBE_C);

const MAKERS: Readonly<Record<string, Maker>> = {
  'air.line-continuation': () => NOTHING,
  'air.compressed-air-supply': source('1'),
  'air.compressor': source('1'),
  'air.variable-compressor': source('1'),
  'air.air-service-unit': serviceUnit,
  'air.air-service-unit-simplified': serviceUnit,
  'air.air-reservoir': reservoir(['1']),
  'air.air-reservoir-two-connections': reservoir(['1', '2']),
  'air.air-filter': PASSING,
  'air.filter-with-manual-drain': PASSING,
  'air.filter-with-automatic-drain': PASSING,
  'air.water-separator-manual-drain': PASSING,
  'air.water-separator-automatic-drain': PASSING,
  'air.lubricator': PASSING,
  'air.cooler': PASSING,
  'air.air-dryer': PASSING,
  'air.exhaust-no-connection': exhaust(() => SILENCER_C),
  'air.exhaust-with-connection': exhaust(() => SILENCER_C),
  'air.silencer': exhaust(() => SILENCER_C),
  'air.silencer-with-throttle': exhaust((p) => opened(p, SILENCER_C)),
  'air.plugged-port': () => NOTHING,
  'air.air-motor': through(VALVE_C),
  'air.vacuum-ejector': ejector,
  'air.suction-cup': suctionCup,
  'air.time-delay-valve-normally-closed': delay(false),
  'air.time-delay-valve-normally-open': delay(true),
  'air.pneumatic-counter': counter,
  'air.nozzle': through(0.05),
  'air.orifice': through(0.05),
  'air.throttle-valve': through((p) => opened(p, THROTTLE_C)),
  'air.variable-orifice': through((p) => opened(p, THROTTLE_C)),
  'air.one-way-flow-control-valve': oneWay('1', '2', 0, (p) => opened(p, THROTTLE_C)),
  'air.shuttle-valve-or': twoInlets(true, VALVE_C, ['1', '1b', '2']),
  'air.two-pressure-valve-and': twoInlets(false, VALVE_C, ['1', '1b', '2']),
  'air.quick-exhaust-valve': quickExhaust,
  'air.check-valve': oneWay('2', '1'),
  'air.check-valve-spring-loaded': oneWay('2', '1', 0.2),
  'air.pilot-to-open-check-valve': pilotCheck(true, 0),
  'air.pilot-to-open-check-valve-spring-loaded': pilotCheck(true, 0.2),
  'air.pilot-to-close-check-valve': pilotCheck(false, 0),
  'air.pilot-to-close-check-valve-spring-loaded': pilotCheck(false, 0.2),
  'air.pressure-reducing-valve': regulator(false),
  'air.pressure-reducing-valve-adjustable': regulator(false),
  'air.pressure-reducing-valve-relieving': regulator(true),
  'air.pressure-reducing-valve-relieving-adjustable': regulator(true),
  'air.pressure-regulator-with-gauge': regulator(true),
  'air.pressure-sequence-valve': sequence,
  'air.two-hand-control-block': twoHands,
  'air.pressure-gauge': gaugePart(10),
  'air.differential-pressure-gauge': gaugePart(10, '2'),
  'air.pressure-indicator': gaugePart(10),
  'air.flow-meter': PASSING,
  'air.flow-meter-totalising': PASSING,
  'air.pressure-switch-adjustable': pressureSwitch(0.08),
  'air.differential-pressure-switch-adjustable': pressureSwitch(0.08, '2'),
  'air.multiple-position-cylinder': multiplePosition,
  'air.semi-rotary-actuator': semiRotary(),
  'air.closing-pressure-compensator': compensator(true, BIG_VALVE_C, 0.3),
  'air.closing-pressure-compensator-adjustable': compensator(true, BIG_VALVE_C, 0.3),
  'air.opening-pressure-compensator': compensator(false, BIG_VALVE_C, 0.3),
  'air.opening-pressure-compensator-adjustable': compensator(false, BIG_VALVE_C, 0.3),
  'air.vacuum-actuator-adjustable': vacuumValve,
  'air.stepper-module-step': stepModule(false),
  'air.stepper-module-last-step': stepModule(true),
  'air.pneumatic-sequencer-12-steps': sequencer,
  'air.analog-flow-meter': analogSensor('flow', TUBE_C),
  'air.analog-pressure-sensor': analogSensor('pressure', 0),
  'air.ring-sensor': ringSensor,
  'el.pneumatic-electric-converter': pressureSwitch(0.2, 'n4', 'n5'),
};

const sizeOf = (spec: ValveSpec): number =>
  Number(spec.ports) >= 4 || /[a-h]/.test(spec.cells[0] ?? '') ? BIG_VALVE_C : VALVE_C;

const makerOf = (part: PlacedPart): Maker | undefined => {
  const spec = valveOf(part);
  if (spec) return (p, at) => valve(p, at, spec, sizeOf);
  return MAKERS[part.type] ?? (isCylinder(part) ? cylinder() : undefined);
};

const isPneumatic = (part: PlacedPart): boolean => part.type.startsWith('air.');

/** Pneumatic parts the simulation cannot count yet */
export const isUnknownToAir = (part: PlacedPart): boolean => isPneumatic(part) && !makerOf(part);

/** What happens at a port when no line comes to it */
export type OpenPort = 'exhaust' | 'closed' | 'leak';

const CLOSED: Readonly<Record<string, readonly string[]>> = {
  'air.line-continuation': ['1'],
  'air.compressor': ['2'],
  'air.variable-compressor': ['2'],
  'air.air-service-unit': ['1'],
  'air.air-service-unit-simplified': ['1'],
  'air.filter-with-manual-drain': ['3'],
  'air.filter-with-automatic-drain': ['3'],
  'air.water-separator-manual-drain': ['3'],
  'air.water-separator-automatic-drain': ['3'],
  'air.pneumatic-counter': ['10'],
  'air.closing-pressure-compensator': ['3', '4'],
  'air.closing-pressure-compensator-adjustable': ['3', '4'],
  'air.opening-pressure-compensator': ['3', '4'],
  'air.opening-pressure-compensator-adjustable': ['3', '4'],
  'air.stepper-module-step': ['1', '3', 'Z', '5', 'L', 'X', 'A'],
  'air.stepper-module-last-step': ['1', '3', 'Z', '5', 'L', 'X', 'A'],
  'air.pneumatic-sequencer-12-steps': Array.from({ length: 28 }, (_, i) => String(i + 1)).filter((p) => p !== '25'),
  'air.vacuum-actuator-adjustable': ['1v'],
  'el.pneumatic-electric-converter': ['n4', 'n5'],
};
/** Exhaust ports of valves with 3, 4, 5… ports */
const EXHAUSTS: Readonly<Record<string, string>> = { 3: '3', 4: '3', 5: '35', 6: '3' };

/** An open exhaust pipe is normal, an open working port is a mistake: air blows out of it */
export const openPort = (part: PlacedPart, port: string): OpenPort => {
  const spec = valveOf(part);
  if (spec) return (EXHAUSTS[spec.ports] ?? '').includes(port) ? 'exhaust' : 'leak';
  if (part.type === 'air.two-hand-control-block' && port === '3') return 'exhaust';
  return CLOSED[part.type]?.includes(port) || !makerOf(part) ? 'closed' : 'leak';
};

const OPEN_PORT_C: Readonly<Record<OpenPort, number>> = { exhaust: SILENCER_C, leak: LEAK_C, closed: 0 };

export const AIR: FluidKind = {
  medium: 'air',
  network: (nets) => new AirNetwork(nets),
  make: (part, at) => makerOf(part)?.(part, at) ?? NOTHING,
  openPort: (part, port) => OPEN_PORT_C[openPort(part, port)],
  hasSpareNet: (part) => part.type === 'air.vacuum-ejector',
};
