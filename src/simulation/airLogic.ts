import { cylinderOf } from '../circuit/links.ts';
import { gaugeAt, type Maker, Passages } from './fluidParts.ts';
import { isReached } from './valve.ts';

/* Pneumatic control: step modules, the sequencer, valves that answer to a vacuum or to a rod */

const VALVE_C = 0.1;
const TUBE_C = 0.6;
/** A signal is there above this pressure, bar */
export const SIGNAL_BAR = 1.8;

/**
 * One step of a chain. A signal at Yn sets its memory: A gets pressure and Zn tells the step before to stop.
 * When the movement is confirmed at X, Yn+1 starts the next step, whose Zn comes back to Zn+1 and resets this one.
 */
export const stepModule =
  (isLast: boolean): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const feed = ways.add('4', 'A');
    const drain = ways.add('A', at.isJoined(part.id, '5') ? '5' : 'out');
    ways.add('A', 'Z', TUBE_C);
    const next = ways.add('4', '2');
    const vent = ways.add('2', 'out');
    const gauge = gaugeAt(part, at);
    const has = (port: string): boolean => gauge(port) > SIGNAL_BAR;
    // the chain waits in its last step for the start signal
    let isSet = isLast;
    return {
      before: () => {
        const [sets, resets] = [has('3'), has('1') || has('L')];
        if (sets !== resets) isSet = sets;
        feed.c = isSet ? VALVE_C : 0;
        drain.c = isSet ? 0 : VALVE_C;
        const passes = isSet && has('X');
        next.c = passes ? VALVE_C : 0;
        vent.c = passes ? 0 : VALVE_C;
      },
      state: () => ({ on: isSet ? 1 : 0, jets: { out: drain.flow } }),
      flows: ways.flows,
    };
  };

const STEPS = 12;
/** Twelve steps in one block. Outputs 1…12 are above, the confirmation of each step comes from below */
export const sequencer: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const outputs = Array.from({ length: STEPS }, (_, i) => {
    const port = String(2 * i + 1);
    return { feed: ways.add('25', port), vent: ways.add(port, 'out') };
  });
  const ready = { feed: ways.add('25', '27'), vent: ways.add('27', 'out') };
  const gauge = gaugeAt(part, at);
  const has = (port: string): boolean => gauge(port) > SIGNAL_BAR;
  /** 0 is waiting for the start */
  let step = 0;
  return {
    before: (_, p) => {
      const last = Math.min(STEPS, Math.max(1, Math.round(p.fields.count ?? STEPS)));
      if (has('28')) step = 0;
      else if (step === 0) step = has('26') ? 1 : 0;
      else if (has(String(2 * step))) step = step >= last ? 0 : step + 1;
      for (const [i, { feed, vent }] of [...outputs, ready].entries()) {
        const isOn = i === STEPS ? step === 0 : i + 1 === step;
        feed.c = isOn ? VALVE_C : 0;
        vent.c = isOn ? 0 : VALVE_C;
      }
    },
    state: () => ({ value: { amount: step, unit: 'times' } }),
    flows: ways.flows,
  };
};

/** 3/2 valve that switches when the vacuum at 1v is deep enough */
export const vacuumValve: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const feed = ways.add('1', '2');
  const vent = ways.add('2', 'out');
  const gauge = gaugeAt(part, at);
  let on = false;
  return {
    before: (_, p) => {
      const need = p.fields.vacuumBar ?? 0.3;
      on = -gauge('1v') > (on ? need * 0.8 : need);
      feed.c = on ? VALVE_C : 0;
      vent.c = on ? 0 : VALVE_C;
    },
    state: () => ({ on: on ? 1 : 0, value: { amount: gauge('1v'), unit: 'bar' }, jets: { out: vent.flow } }),
    flows: ways.flows,
  };
};

/** Air barrier: the rod at its place turns the stream into the outlet */
export const ringSensor: Maker = (part, at) => {
  const ways = new Passages(part, at);
  const feed = ways.add('1', '2');
  const lost = ways.add('1', 'out', 0.004);
  const vent = ways.add('2', 'out');
  let on = false;
  return {
    before: (_, p) => {
      const cylinder = cylinderOf(at.parts(), p);
      const rod = cylinder && at.signals.rods.get(cylinder.id);
      on = rod !== undefined && isReached(rod.pct, p.fields.positionPct ?? 100);
      feed.c = on ? 0.04 : 0;
      vent.c = on ? 0 : 0.04;
      lost.c = on ? 0 : 0.004;
    },
    state: () => ({ on: on ? 1 : 0 }),
    flows: ways.flows,
  };
};
