import { isCylinder } from '../circuit/links.ts';
import { valveOf } from '../circuit/parts.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { analogSensor, compensator, semiRotary } from './fluidMore.ts';
import type { Opening } from './fluidNetwork.ts';
import {
  cylinder,
  type FluidContext,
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
import { EVEN_BELOW, OilNetwork, STIFFNESS_BAR } from './oilNetwork.ts';
import { type PartState, pressKey } from './types.ts';

/* What every hydraulic part does with the oil. Openings are in litres per second at 1 bar of difference */

const VALVE_C = 0.25;
const TUBE_C = 0.5;
const ORIFICE_C = 0.008;
const THROTTLE_C = 0.03;
const MOTOR_C = 0.05;
const LEAK_C = 0.02;
/** A relief valve lets so much more through for every bar above its pressure, litres per second */
const RELIEF_C = 0.12;
/** End of the scale of a gauge */
const GAUGE_BAR = 100;
/** Most a flow control valve lets through, litres per second */
const CONTROLLED_LPS = 0.2;
const PILOT_RATIO = 3;
/** Gas in an accumulator before the oil comes, bar */
const GAS_BAR = 20;

/** A throttle is turned finely where it matters: at small openings */
const throttled = (p: PlacedPart): number => THROTTLE_C * opened(p, 1) ** 2;

/** Opens above its pressure and holds it */
const relief = (ways: Passages, from: string, to: string): ReturnType<Passages['add']> =>
  Object.assign(ways.add(from, to, RELIEF_C), { oneWay: true, even: true });

/** For the arrow in the symbol: full at the flow of an ordinary pump */
const openness = (way: Opening): PartState => ({ on: Math.min(1, Math.abs(way.flow) / 0.05) });

const tank =
  (port: string): Maker =>
  (part, at) => {
    const net = at.netOf(part.id, port);
    at.network.keep(net);
    at.network.hold(net, 0);
    return { flows: () => ({ [port]: at.network.supplied(net) }) };
  };

/** Oil in the tank of a training unit, and the heat it takes: 1650 J for a litre and a degree */
const TANK_L = 5;
const OIL_J_PER_K = TANK_L * 1650;
const ROOM_C = 20;
/** Heat the tank gives to the room, and a cooler with its fan, watts for a degree */
const LOST_W_PER_K = 5;
const COOLER_W_PER_K = 30;
const HEATER_W = 500;
const HEATER_STOPS_C = 40;

/** How far a proportional pump is swung out: by its solenoid when the coil is drawn, otherwise by its own setting */
const swivel = (p: PlacedPart, at: FluidContext): number => {
  if (p.fields.openingPct === undefined) return 1;
  return Math.min(1, at.signals.levels.get(p.coils?.left ?? '') ?? opened(p, 1));
};

/** Oil flows through a cooler or a heater, the temperature of the whole tank changes */
const warmed =
  (watts: (tempC: number) => number): Maker =>
  (part, at) => {
    const passing = through(TUBE_C)(part, at);
    return {
      ...passing,
      after: (dt) => {
        const isFlowing = Object.values(passing.flows()).some((f) => Math.abs(f) > 1e-4);
        if (isFlowing) at.tank.tempC += (watts(at.tank.tempC) * dt) / OIL_J_PER_K;
      },
    };
  };

/** Cartridge valve: the oil at 1 and 2 lifts the poppet, the pressure at 3 and a spring press it down, or up */
const POPPET = [0.65, 0.35] as const;
const cartridge =
  (opensAtRest: boolean): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = ways.add('1', '2');
    const gauge = gaugeAt(part, at);
    let open = opensAtRest ? 1 : 0;
    return {
      before: (dt) => {
        const lifts = POPPET[0] * gauge('1') + POPPET[1] * gauge('2') - gauge('3') + (opensAtRest ? 2 : -2);
        open = Math.min(1, Math.max(0, open + (Math.sign(lifts) * dt) / 0.03));
        way.c = VALVE_C * open;
      },
      state: () => ({ on: open }),
      flows: ways.flows,
    };
  };

/**
 * Pump with a fixed flow. Its own limiter opens at the set pressure, so a circuit
 * without a relief valve does not burst. A pump unit has its tank inside.
 */
const pump =
  (pressurePort: string, suctionPort: string, hasTank: boolean): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const limiter = relief(ways, pressurePort, 'out');
    const out = at.netOf(part.id, pressurePort);
    const suction = at.netOf(part.id, suctionPort);
    const inner = hasTank ? tank(suctionPort)(part, at) : undefined;
    const drinks = !hasTank && at.isJoined(part.id, suctionPort);
    let flow = 0;
    return {
      before: (dt, p) => {
        limiter.rise = p.fields.pressureBar ?? 50;
        // a dry suction line gives nothing
        const dry = drinks && at.network.gauge(suction) < -0.5;
        flow = dry ? 0 : ((p.fields.flowLpm ?? 4) / 60) * swivel(p, at);
        // all the work of the pump ends as heat: one bar and one litre are 100 joules
        at.tank.tempC += (Math.max(0, at.network.gauge(out)) * flow * dt * 100) / OIL_J_PER_K;
        at.tank.tempC -= ((at.tank.tempC - ROOM_C) * LOST_W_PER_K * dt) / OIL_J_PER_K;
        at.network.push(out, flow * dt);
        if (drinks) at.network.push(suction, -flow * dt);
      },
      flows: () => ({
        [pressurePort]: flow - limiter.flow,
        [suctionPort]: inner ? (inner.flows()[suctionPort] ?? 0) : drinks ? -flow : 0,
      }),
    };
  };

const accumulator: Maker = (part, at) => ({
  volumes: (p) => {
    // the gas gives way much more than oil does: it is counted as a very large volume of oil
    const bar = Math.max(GAS_BAR, at.network.gauge(at.netOf(part.id, '1')));
    const gives = at.network.gauge(at.netOf(part.id, '1')) > GAS_BAR ? GAS_BAR / bar ** 2 : 0;
    at.addVolume(part.id, '1', (p.fields.volumeL ?? 1) * gives * STIFFNESS_BAR);
  },
  state: () => {
    const bar = Math.max(0, at.network.gauge(at.netOf(part.id, '1')));
    return { on: bar > GAS_BAR ? 1 - GAS_BAR / bar : 0 };
  },
  flows: () => ({}),
});

/** Free from "from" to "to", the other way only through the throttle beside it */
const oneWay =
  (from: string, to: string, springBar = 0, throttle?: (p: PlacedPart) => number): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    Object.assign(ways.add(from, to, VALVE_C), { oneWay: true, rise: springBar });
    const beside = throttle && ways.add(from, to);
    return {
      before: (_, p) => {
        if (beside) beside.c = throttle(p);
      },
      flows: ways.flows,
    };
  };

/** Check valve that oil in a pilot line opens, or keeps closed */
const pilotCheck =
  (opens: boolean, springBar: number): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = Object.assign(ways.add('2', '1', VALVE_C), { oneWay: true, rise: springBar });
    const gauge = gaugeAt(part, at);
    return {
      before: () => {
        const pilot = gauge('3') > Math.max(2, gauge('1') / PILOT_RATIO);
        way.oneWay = !(opens && pilot);
        way.rise = opens && pilot ? 0 : springBar;
        way.c = !opens && pilot ? 0 : VALVE_C;
      },
      flows: ways.flows,
    };
  };

/** Two check valves, each is opened by the pressure on the other side: holds a cylinder in its place */
const doubleCheck: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const left = Object.assign(ways.add('2', '1', VALVE_C), { oneWay: true });
  const right = Object.assign(ways.add('4', '3', VALVE_C), { oneWay: true });
  const gauge = gaugeAt(part, at);
  return {
    before: () => {
      left.oneWay = !(gauge('4') > Math.max(2, gauge('1') / PILOT_RATIO));
      right.oneWay = !(gauge('2') > Math.max(2, gauge('3') / PILOT_RATIO));
    },
    flows: ways.flows,
  };
};

/** Lets the same flow through whatever the load is */
const flowControl: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const way = ways.add('2', '1');
  const gauge = gaugeAt(part, at);
  return {
    before: (_, p) => {
      const difference = Math.abs(gauge('2') - gauge('1')) + EVEN_BELOW;
      way.c = Math.min(VALVE_C, (CONTROLLED_LPS * opened(p, 1) ** 2) / Math.sqrt(difference));
    },
    flows: ways.flows,
  };
};

/** The same, and what is too much goes to port 3 */
const flowControlWithBypass: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const way = ways.add('2', '1');
  const rest = relief(ways, '2', '3');
  const gauge = gaugeAt(part, at);
  return {
    before: (_, p) => {
      const difference = Math.abs(gauge('2') - gauge('1')) + EVEN_BELOW;
      way.c = Math.min(VALVE_C, (CONTROLLED_LPS * opened(p, 1) ** 2) / Math.sqrt(difference));
      rest.rise = Math.max(0, gauge('1') + 8 - gauge('3'));
    },
    flows: ways.flows,
  };
};

const DIVIDER_C = 0.015;
/** Gives both outlets the same flow: the one with less load is closed more */
const flowDivider: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const outlets = ['2', '3'].map((port) => ({ port, way: ways.add('1', port) }));
  const gauge = gaugeAt(part, at);
  return {
    before: () => {
      const drops = outlets.map(({ port }) => Math.max(0, gauge('1') - gauge(port)) + EVEN_BELOW);
      const least = Math.min(...drops);
      outlets.forEach(({ way }, i) => {
        way.c = DIVIDER_C * Math.sqrt(least / (drops[i] ?? least));
      });
    },
    flows: ways.flows,
  };
};

const reliefValve: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const way = relief(ways, 'P', 'T');
  return {
    before: (_, p) => {
      way.rise = p.fields.pressureBar ?? 50;
    },
    state: () => openness(way),
    flows: ways.flows,
  };
};

/** Opens fully when the pressure at X comes from somewhere else */
const unloading: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const way = ways.add('P', 'T');
  const gauge = gaugeAt(part, at);
  let on = false;
  return {
    before: (_, p) => {
      const set = p.fields.pressureBar ?? 50;
      on = gauge('X') > (on ? set * 0.85 : set);
      way.c = on ? VALVE_C : 0;
    },
    state: () => ({ on: on ? 1 : 0 }),
    flows: ways.flows,
  };
};

/** Lets oil on only when the pressure before it has reached the set one */
const sequence: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const way = relief(ways, 'P', 'A');
  const gauge = gaugeAt(part, at);
  return {
    before: (_, p) => {
      way.rise = Math.max(0, (p.fields.pressureBar ?? 50) - gauge('A'));
    },
    state: () => openness(way),
    flows: ways.flows,
  };
};

/** Brakes a load that pulls: opens by its own pressure or by the pilot line. The other way it is free */
const counterbalance: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const way = relief(ways, '1', '2');
  Object.assign(ways.add('2', '1', VALVE_C), { oneWay: true });
  const gauge = gaugeAt(part, at);
  return {
    before: (_, p) => {
      const need = (p.fields.pressureBar ?? 50) - PILOT_RATIO * Math.max(0, gauge('3'));
      way.rise = Math.max(0, need - gauge('2'));
    },
    state: () => openness(way),
    flows: ways.flows,
  };
};

/** Keeps the pressure behind it from rising above the set one */
const reducing =
  (relieving: boolean): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = ways.add('2', '1', VALVE_C);
    const back = relieving ? relief(ways, '1', 'out') : undefined;
    const gauge = gaugeAt(part, at);
    return {
      before: (_, p) => {
        way.ceiling = p.fields.pressureBar ?? 50;
        if (back) back.rise = way.ceiling + 1;
      },
      // the arrow leaves its place when the pressure behind the valve comes to the set one
      state: (p) => ({ on: Math.min(1, Math.max(0, ((p.fields.pressureBar ?? 50) - gauge('1')) / 3)) }),
      flows: ways.flows,
    };
  };

/** A click closes the valve, the next one opens it */
const shutOff: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const way = ways.add('1', '2');
  let closed = false;
  return {
    before: () => {
      closed = at.signals.latched.has(pressKey(part.id, 'main'));
      way.c = closed ? 0 : TUBE_C;
    },
    state: () => ({ on: closed ? 1 : 0 }),
    flows: ways.flows,
  };
};

const PASSING = through(TUBE_C);
/** Degrees a motor turns for a litre: slow enough to be seen */
const MOTOR_TURN = 6000;

const MAKERS: Readonly<Record<string, Maker>> = {
  'oil.line-continuation': () => NOTHING,
  'oil.fixed-displacement-pump': pump('P', 'T', false),
  'oil.variable-displacement-pump': pump('P', 'T', false),
  'oil.variable-displacement-pump-reversible': pump('A', 'B', false),
  'oil.pump-unit-simplified': pump('P', 'T', true),
  'oil.pump-unit': pump('P', 'T', true),
  'oil.reservoir': tank('1'),
  'oil.filter': PASSING,
  'oil.cooler': warmed((t) => -(t - ROOM_C) * COOLER_W_PER_K),
  'oil.heater': warmed((t) => (t < HEATER_STOPS_C ? HEATER_W : 0)),
  'oil.accumulator': accumulator,
  'oil.gas-loaded-accumulator': accumulator,
  'oil.diaphragm-accumulator-with-shut-off-block': accumulator,
  'oil.hose-with-quick-action-coupling': PASSING,
  'oil.hydraulic-motor': through(MOTOR_C, MOTOR_TURN),
  'oil.hydraulic-motor-reversible': through(MOTOR_C, MOTOR_TURN),
  'oil.shut-off-valve': shutOff,
  'oil.nozzle': through(ORIFICE_C),
  'oil.orifice': through(ORIFICE_C),
  'oil.throttle-valve': through(throttled),
  'oil.variable-orifice': through(throttled),
  'oil.one-way-flow-control-valve': oneWay('2', '1', 0, throttled),
  'oil.2-way-flow-control-valve': flowControl,
  'oil.3-way-flow-control-valve': flowControlWithBypass,
  'oil.flow-divider': flowDivider,
  'oil.check-valve': oneWay('2', '1'),
  'oil.check-valve-spring-loaded': oneWay('2', '1', 1),
  'oil.pilot-to-open-check-valve': pilotCheck(true, 0),
  'oil.pilot-to-open-check-valve-spring-loaded': pilotCheck(true, 1),
  'oil.double-pilot-operated-check-valve': doubleCheck,
  'oil.pilot-to-close-check-valve': pilotCheck(false, 0),
  'oil.pilot-to-close-check-valve-spring-loaded': pilotCheck(false, 1),
  'oil.shuttle-valve-or': twoInlets(true, VALVE_C, ['2', '3', '1']),
  'oil.two-pressure-valve-and': twoInlets(false, VALVE_C, ['2', '3', '1']),
  'oil.pressure-relief-valve': reliefValve,
  'oil.pressure-relief-valve-pilot-operated': reliefValve,
  'oil.pressure-relief-valve-pilot-operated-external-drain': reliefValve,
  'oil.pressure-valve-externally-piloted': unloading,
  'oil.sequence-valve': sequence,
  'oil.counterbalance-valve': counterbalance,
  'oil.pressure-reducing-valve': reducing(false),
  'oil.pressure-reducing-valve-adjustable': reducing(false),
  'oil.3-way-pressure-reducing-valve': reducing(true),
  'oil.pressure-gauge': gaugePart(GAUGE_BAR),
  'oil.differential-pressure-gauge': gaugePart(GAUGE_BAR, '2'),
  'oil.pressure-indicator': gaugePart(GAUGE_BAR),
  'oil.flow-meter': PASSING,
  'oil.flow-meter-totalising': PASSING,
  'oil.pressure-switch-adjustable': pressureSwitch(0.1),
  'oil.proportional-variable-pump': pump('P', 'T', false),
  'oil.semi-rotary-actuator': semiRotary(STIFFNESS_BAR),
  'oil.closing-pressure-compensator': compensator(true, VALVE_C, 5, 0.02),
  'oil.closing-pressure-compensator-adjustable': compensator(true, VALVE_C, 5, 0.02),
  'oil.opening-pressure-compensator': compensator(false, VALVE_C, 5, 0.02),
  'oil.opening-pressure-compensator-adjustable': compensator(false, VALVE_C, 5, 0.02),
  'oil.opening-cartridge-valve': cartridge(false),
  'oil.closing-cartridge-valve': cartridge(true),
  'oil.analog-flow-meter': analogSensor('flow', TUBE_C),
  'oil.analog-pressure-sensor': analogSensor('pressure', 0),
  'oil.thermometer': (_, at) => ({
    state: () => ({ value: { amount: at.tank.tempC, unit: 'degC' } }),
    flows: () => ({}),
  }),
  'oil.liquid-level-indicator': (_, at) => ({
    state: () => ({ value: { amount: TANK_L - at.tank.takenL, unit: 'l' } }),
    flows: () => ({}),
  }),
};

const makerOf = (part: PlacedPart): Maker | undefined => {
  const spec = valveOf(part);
  if (spec) return (p, at) => valve(p, at, spec, () => VALVE_C);
  return MAKERS[part.type] ?? (isCylinder(part) ? cylinder(STIFFNESS_BAR) : undefined);
};

const isHydraulic = (part: PlacedPart): boolean => part.type.startsWith('oil.');

/** Hydraulic parts the simulation cannot count yet */
export const isUnknownToOil = (part: PlacedPart): boolean => isHydraulic(part) && !makerOf(part);

/** Ports that may stay without a line: oil does not run out of them */
const CLOSED: Readonly<Record<string, readonly string[]>> = {
  'oil.line-continuation': ['1'],
  'oil.fixed-displacement-pump': ['T'],
  'oil.variable-displacement-pump': ['T'],
  'oil.variable-displacement-pump-reversible': ['B'],
  'oil.pump-unit-simplified': ['T'],
  'oil.pump-unit': ['T'],
  'oil.reservoir': ['1'],
  'oil.pressure-relief-valve-pilot-operated-external-drain': ['L'],
  'oil.sequence-valve': ['L'],
  'oil.proportional-variable-pump': ['T'],
  'oil.closing-pressure-compensator': ['3', '4'],
  'oil.closing-pressure-compensator-adjustable': ['3', '4'],
  'oil.opening-pressure-compensator': ['3', '4'],
  'oil.opening-pressure-compensator-adjustable': ['3', '4'],
  'oil.opening-cartridge-valve': ['3'],
  'oil.closing-cartridge-valve': ['3'],
  'oil.thermometer': ['1'],
  'oil.liquid-level-indicator': ['1'],
};

/** true when oil runs out of a port without a line */
export const isOilLeaking = (part: PlacedPart, port: string): boolean =>
  isHydraulic(part) && makerOf(part) !== undefined && !CLOSED[part.type]?.includes(port);

export const OIL: FluidKind = {
  medium: 'oil',
  network: (nets) => new OilNetwork(nets),
  make: (part, at) => makerOf(part)?.(part, at) ?? NOTHING,
  openPort: (part, port) => (isOilLeaking(part, port) ? LEAK_C : 0),
  hasSpareNet: () => false,
};
