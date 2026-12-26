import { cylinderOf } from '../circuit/links.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { ZERO } from './electricNetwork.ts';
import { Branches, type ElectricContext, type Maker } from './electricPart.ts';

/* Parts whose voltage says how much: sensors with 0…10 V, sources of such signals and the amplifier of proportional valves */

/** End of the scale of a signal, volts */
const FULL_V = 10;
/** Resistance inside a source of a signal, and of an input that only listens, ohms */
const SOURCE_G = 1 / 50;
const INPUT_G = 1 / 20000;
const OWN_G = 1 / 1200;

const share = (v: number): number => Math.min(1, Math.max(0, v));

/** Three wires: plus, 0 V and the signal */
const transmitter =
  (measured: (part: PlacedPart, at: ElectricContext) => number): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    ways.add('1', '2', OWN_G);
    const out = ways.add('2', '3');
    let volts = 0;
    return {
      before: (_, p) => {
        const isFed = ways.direct('1', '2') > at.supply() * 0.5;
        volts = isFed ? FULL_V * share(measured(p, at)) : 0;
        at.network.set(out, { g: isFed ? SOURCE_G : 0, emf: Math.round(volts * 500) / 500 });
      },
      state: () => ({ value: { amount: volts, unit: 'V' } }),
      flows: ways.flows,
      acFlows: ways.acFlows,
    };
  };

/** The electrical half of a sensor on a tube, joined by the name */
export const analogHalf = transmitter((p, at) => at.signals.analog.get(p.name) ?? 0);

/** 0 V when the rod is in, 10 V when it is out */
export const encoder = transmitter((p, at) => {
  const cylinder = cylinderOf(at.parts(), p);
  return ((cylinder && at.signals.rods.get(cylinder.id)?.pct) ?? 0) / 100;
});

/** The wire at the symbol of the sensor itself: it gives its signal against 0 V */
export const sensorWire =
  (port: string): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const out = ways.source(ZERO, port, SOURCE_G);
    return {
      before: (_, p) => {
        at.network.set(out, { emf: Math.round((at.signals.analog.get(p.id) ?? 0) * FULL_V * 500) / 500 });
      },
      flows: ways.flows,
      acFlows: ways.acFlows,
    };
  };

/** −1…1 at a moment of the wave, "turn" is counted in whole periods */
const WAVES: readonly ((turn: number) => number)[] = [
  (turn) => Math.sin(2 * Math.PI * turn),
  (turn) => (turn % 1 < 0.5 ? 1 : -1),
  (turn) => 1 - 4 * Math.abs(((turn + 0.25) % 1) - 0.5),
];

export const generator: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const out = ways.source(ZERO, '1', 0.5);
  let turn = 0;
  let volts = 0;
  return {
    before: (dt, p) => {
      const { wave = 0, freqHz = 0.5, ampV = 5, offsetV = 5 } = p.fields;
      turn = (turn + dt * freqHz) % 1000;
      volts = offsetV + ampV * (WAVES[wave]?.(turn) ?? 0);
      at.network.set(out, { emf: Math.round(volts * 100) / 100 });
    },
    state: () => ({ value: { amount: volts, unit: 'V' } }),
    flows: ways.flows,
    acFlows: ways.acFlows,
  };
};

/** Gives one of three voltages: the input with the highest number that has a signal wins. It goes from one to another evenly */
export const setpointCard: Maker = (part, at) => {
  const ways = new Branches(part, at);
  ways.add('1', '2', OWN_G);
  for (const input of ['4', '5', '6']) ways.add(input, '2', INPUT_G);
  const out = ways.add('2', '3');
  let volts = 0;
  return {
    before: (dt, p) => {
      const has = (port: string): boolean => ways.direct(port, '2') > at.supply() * 0.4;
      const isFed = has('1');
      const { set1V = 3, set2V = 6, set3V = 10, rampS = 1 } = p.fields;
      const wanted = !isFed ? 0 : has('6') ? set3V : has('5') ? set2V : has('4') ? set1V : 0;
      const step = rampS > 0 ? (FULL_V * dt) / rampS : dt > 0 ? Infinity : 0;
      volts = isFed ? volts + Math.sign(wanted - volts) * Math.min(step, Math.abs(wanted - volts)) : 0;
      at.network.set(out, { g: isFed ? 0.5 : 0, emf: Math.round(volts * 100) / 100 });
    },
    state: () => ({ value: { amount: volts, unit: 'V' } }),
    flows: ways.flows,
    acFlows: ways.acFlows,
  };
};

/** 0…10 V between its inputs become 0…24 V with enough current for a proportional solenoid */
export const amplifier: Maker = (part, at) => {
  const ways = new Branches(part, at);
  ways.add('4', '5', OWN_G);
  for (const input of ['1', '2']) ways.add(input, '5', INPUT_G);
  const out = ways.add('5', '3');
  let volts = 0;
  return {
    before: () => {
      const fedV = ways.direct('4', '5');
      const isFed = fedV > at.supply() * 0.5;
      volts = isFed ? fedV * share(ways.direct('1', '2') / FULL_V) : 0;
      at.network.set(out, { g: isFed ? 2 : 0, emf: Math.round(volts * 50) / 50 });
    },
    state: () => ({ value: { amount: volts, unit: 'V' } }),
    flows: ways.flows,
    acFlows: ways.acFlows,
  };
};
