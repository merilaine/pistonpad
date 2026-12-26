import { portsOf } from '../circuit/parts.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { amps, type Branch, ZERO } from './electricNetwork.ts';
import {
  Branches,
  burning,
  CONTACT_G,
  type Complex,
  type ElectricContext,
  type ElectricPart,
  isPressed,
  type Maker,
  relayOf,
  swinging,
} from './electricPart.ts';
import { fillWindings, Rotor, singleAdmittance, singleTorque, torqueOf } from './motor.ts';
import type { EventKind } from './types.ts';

/* Mains 230/400 V: supply, protection, contactors, motors and loads */

/** Wire from the transformer: a short circuit between L and N gives about 2000 A */
const SOURCE_G = 1 / 0.0575;
/** Minus of a power supply is joined with earth, so it has 0 V. Only a tiny current can go there */
const EARTHED_G = 1e-3;
const PHASES: Readonly<Record<string, number>> = { L1: 0, L: 0, L2: -120, L3: 120 };
/** A case with more than this is dangerous */
const TOUCH_V = 50;

const flowsOf = (ways: Branches): Pick<ElectricPart, 'flows' | 'acFlows'> => ({
  flows: ways.flows,
  acFlows: ways.acFlows,
});

/** L1, L2, L3, N and PE: every port is a source of its own */
const mains: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const only = part.type.replace('el.line-', '').toUpperCase();
  const lines = portsOf(part).map(({ id }) => ({
    angle: ((PHASES[id === '1' ? only : id] ?? Number.NaN) * Math.PI) / 180,
    branch: ways.source(ZERO, id, SOURCE_G),
  }));
  const feed = (p: PlacedPart): void => {
    for (const { angle, branch } of lines) {
      if (Number.isNaN(angle)) continue;
      const volts = p.fields.phaseV ?? 230;
      at.network.set(branch, { emfRe: volts * Math.cos(angle), emfIm: volts * Math.sin(angle) });
    }
  };
  feed(part);
  return { before: (_, p) => feed(p), ...flowsOf(ways) };
};

// ---- contacts ------------------------------------------------------------------

/** Ports of a part with several poles: 1-2, 3-4, 5-6 */
const polesOf = (part: PlacedPart, ways: Branches): Branch[] => {
  const ids = portsOf(part).map((p) => p.id);
  const count = ids.filter((id) => /^\d$/.test(id)).length / 2;
  return Array.from({ length: count }, (_, i) => ways.add(String(2 * i + 1), String(2 * i + 2)));
};

const poles =
  (isOn: (part: PlacedPart, at: ElectricContext) => boolean): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const all = polesOf(part, ways);
    const swing = swinging(0);
    let place = 0;
    return {
      before: (dt, p) => {
        const on = isOn(p, at);
        place = swing(on, dt);
        for (const b of all) at.network.setG(b, on ? CONTACT_G : 0);
      },
      state: () => ({ on: place }),
      ...flowsOf(ways),
    };
  };

// ---- protection ------------------------------------------------------------------

/** How a device warms up: "holds" is the current it carries for ever, both are shares of its setting */
interface Thermal {
  readonly holds: number;
  readonly slownessS: number;
  /** Adds the quick melting of a fuse */
  readonly melts?: boolean;
}
/**
 * IEC 60898: 1,13 In never trips, 1,45 In trips within an hour, 2,55 In within a minute (here about 20 s).
 */
const BREAKER: Thermal = { holds: 1.3, slownessS: 66 };
/** IEC 60947-4-1, class 10: 1,05 never trips, 1,5 within four minutes, 7,2 between 4 and 10 seconds */
const CLASS_10: Thermal = { holds: 1.15, slownessS: 271 };
/** A fuse gG holds 1,25 In and melts at 1,6 In within an hour */
const FUSE: Thermal = { holds: 1.45, slownessS: 38, melts: true };
/** A motor without protection */
const WINDING: Thermal = { holds: 1.15, slownessS: 600 };

/** Heat 1 is the moment of tripping */
const warmer = ({ holds, slownessS, melts }: Thermal): ((share: number, dt: number) => number) => {
  let heat = 0;
  return (share, dt) => {
    heat += (dt * ((share / holds) ** 2 - heat)) / slownessS;
    if (melts) heat += dt * 10 * Math.min(1e4, (share / 8) ** 6);
    // after tripping the metal is still warm: switched on again under the same load it trips sooner
    if (heat >= 1) {
      heat = 0.8;
      return 1;
    }
    return heat;
  };
};

/** The magnet of a breaker needs half a period */
const MAGNET_S = 0.01;
/** Curve C trips between 5 and 10 times the rated current: three quarters of the upper limit is inside for B, C and D */
const INSIDE = 0.75;
/** A motor breaker trips at 13 times its setting */
const MOTOR_MAGNET = 13;

interface Protection {
  readonly thermal?: Thermal;
  readonly magnet?: boolean;
  /** Compares the currents of all poles, 30 mA */
  readonly leak?: boolean;
}

/** Time in which a residual current device opens. IEC 61008: 0,3 s at the rated current, 0,04 s at five times */
const leakTime = (share: number, isSelective: boolean): number => {
  // type S may open only after 0,13, 0,06 and 0,05 s, and must open within 0,5, 0,2 and 0,15 s
  if (isSelective) return share >= 5 ? 0.1 : share >= 2 ? 0.15 : 0.3;
  return share >= 5 ? 0.03 : share >= 2 ? 0.06 : 0.1;
};
/** It must not trip below a half of the rated residual current and must trip at the whole one */
const LEAK_TRIPS = 0.75;

/** Breakers and residual current devices: on from the beginning, a click switches them off and on again */
const protection =
  ({ thermal, magnet, leak }: Protection): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const all = polesOf(part, ways);
    const swing = swinging(0);
    const warm = thermal && warmer(thermal);
    // a breaker with a neutral pole measures only the phases
    const measured = portsOf(part).some((q) => q.label === 'N') ? all.slice(0, -1) : all;
    let isOn = true;
    let place = 0;
    let clicked = isPressed(part, at);
    let magnetS = 0;
    let leakS = 0;
    const trip = (kind: EventKind, amount: number): void => {
      if (!isOn) return;
      isOn = false;
      at.report(kind, part, amount);
    };
    return {
      before: (dt, p) => {
        const now = at.signals.latched.has(`${p.id}/main`);
        if (now !== clicked) isOn = !isOn;
        clicked = now;
        place = swing(isOn, dt);
        for (const b of all) at.network.setG(b, isOn ? CONTACT_G : 0);
        if (p.name) at.signals.relays.set(p.name, isOn);
      },
      after: (dt, p) => {
        if (dt === 0) return;
        const setA = p.fields.setA ?? p.fields.breakerA ?? 16;
        const currents = measured.map(amps);
        const highest = Math.max(...currents);
        if (magnet) {
          const limit = p.fields.setA ? MOTOR_MAGNET : (p.fields.curve ?? 10) * INSIDE;
          magnetS = highest > setA * limit ? magnetS + dt : 0;
          if (magnetS >= MAGNET_S) trip('tripShort', highest);
        }
        // a motor breaker feels a missing phase and trips a little earlier
        const isUneven = all.length === 3 && p.fields.setA && Math.min(...currents) < highest * 0.2;
        if (warm && magnetS === 0 && warm((highest / setA) * (isUneven ? 1.1 : 1), dt) >= 1)
          trip('tripOverload', highest);
        if (!leak) return;
        const sum = (of: (b: Branch) => number): number => all.reduce((n, b) => n + of(b), 0);
        const rest = Math.hypot(
          sum((b) => b.current),
          sum((b) => b.iRe),
          sum((b) => b.iIm),
        );
        const ratedA = (p.fields.leakMA ?? 30) / 1000;
        leakS = rest > ratedA * LEAK_TRIPS ? leakS + dt : 0;
        if (leakS >= leakTime(rest / ratedA, p.fields.leakDelay === 1)) trip('tripLeak', rest * 1000);
        // the test button lets a small current past the transformer: without voltage it does nothing
        const ids = portsOf(p).map((q) => q.id);
        const isFed = ways.volts('1', ids.includes('8') ? '7' : '3') > 100;
        if (isFed && at.signals.held.has(`${p.id}/right`)) trip('tripTest', 0);
      },
      state: () => ({ on: place }),
      ...flowsOf(ways),
    };
  };

/** Fuses cannot be switched. A click puts in a new one after it has melted */
const fuse: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const all = polesOf(part, ways).map((branch) => ({ branch, warm: warmer(FUSE), isWhole: true }));
  let clicked = false;
  return {
    before: (_, p) => {
      const now = at.signals.latched.has(`${p.id}/main`);
      if (now !== clicked) for (const f of all) f.isWhole = true;
      clicked = now;
      for (const f of all) at.network.setG(f.branch, f.isWhole ? CONTACT_G : 0);
    },
    after: (dt, p) => {
      if (dt === 0) return;
      for (const f of all) {
        const now = amps(f.branch);
        if (!f.isWhole || f.warm(now / (p.fields.breakerA ?? 16), dt) < 1) continue;
        f.isWhole = false;
        at.report('fuseBlown', p, now);
      }
    },
    state: () => ({ on: all.every((f) => f.isWhole) ? 0 : 1 }),
    ...flowsOf(ways),
  };
};

/** Thermal overload relay: the motor current warms it, its contacts 95-96 and 97-98 stand in the control circuit */
const overload: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const all = polesOf(part, ways);
  for (const b of all) at.network.setG(b, CONTACT_G);
  const warm = warmer(CLASS_10);
  let isTripped = false;
  let clicked = false;
  return {
    before: (_, p) => {
      const now = at.signals.latched.has(`${p.id}/main`);
      if (now !== clicked) isTripped = false;
      clicked = now;
      if (p.name) at.signals.relays.set(p.name, isTripped);
    },
    after: (dt, p) => {
      if (dt === 0) return;
      const currents = all.map(amps);
      const highest = Math.max(...currents);
      const isUneven = Math.min(...currents) < highest * 0.2;
      if (warm((highest / (p.fields.setA || 1)) * (isUneven ? 1.1 : 1), dt) < 1 || isTripped) return;
      isTripped = true;
      at.report('tripOverload', p, highest);
    },
    state: () => ({ on: isTripped ? 1 : 0 }),
    ...flowsOf(ways),
  };
};

/** Three phases are there, are high enough and turn in the right direction */
const phaseMonitor: Maker = (part, at) => {
  const ways = new Branches(part, at);
  for (const [a, b] of [
    ['L1', 'L2'],
    ['L2', 'L3'],
    ['L3', 'L1'],
  ] as const)
    ways.add(a, b, 1e-5);
  let goodS = 0;
  let isGood = false;
  return {
    after: (dt, p) => {
      const [a, b, c] = [ways.alternating('L1', 'L2'), ways.alternating('L2', 'L3'), ways.alternating('L3', 'L1')];
      const lowest = Math.min(...[a, b, c].map(([x, y]) => Math.hypot(x, y)));
      // the voltage L2-L3 comes after L1-L2
      const turnsRight = a[0] * b[1] - a[1] * b[0] < 0;
      goodS = lowest > 340 && turnsRight ? goodS + dt : 0;
      isGood = goodS >= 0.1;
      if (p.name) at.signals.relays.set(p.name, isGood);
    },
    state: () => ({ on: isGood ? 1 : 0 }),
    ...flowsOf(ways),
  };
};

// ---- supply of the control circuit -------------------------------------------------

/** Power supply 230 V AC / 24 V DC. With too much current it switches off and tries again */
const powerSupply: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const input = ways.add('L', 'N', 1e-6);
  const output = ways.add('-', '+');
  ways.source(ZERO, '-', EARTHED_G);
  const burns = burning(part, at);
  let tooMuchS = 0;
  let restS = 0;
  let isOn = false;
  return {
    after: (dt, p) => {
      const volts = ways.volts('L', 'N');
      const burnt = burns(volts, 230, dt);
      const limit = (p.fields.maxA ?? 5) * 1.2;
      tooMuchS = output.current > limit ? tooMuchS + dt : 0;
      if (tooMuchS > 0.05) {
        if (restS === 0) at.report('supplyOverload', p, output.current);
        restS = 1;
        tooMuchS = 0;
      }
      isOn = !burnt && volts > 90 && restS <= 0;
      if (dt > 0) restS = Math.max(0, restS - dt);
      at.network.set(output, { g: isOn ? 20 : 0, emf: isOn ? (p.fields.outV ?? 24) : 0 });
      const watts = Math.abs(output.current * (p.fields.outV ?? 24)) / 0.88 + 1;
      // steps of two watts: the mains need not be counted again for every small change
      const g = burnt || volts < 1 ? 0 : (Math.ceil(watts / 2) * 2) / 230 ** 2;
      at.network.setG(input, g);
    },
    state: () => ({ on: isOn ? 1 : 0 }),
    ...flowsOf(ways),
  };
};

/** Control transformer: its two windings are not joined */
const transformer: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const block = ways.block(['1', '2', '3', '4']);
  ways.source(ZERO, '4', EARTHED_G);
  let made = '';
  const fill = (p: PlacedPart): void => {
    const [primary, secondary] = [p.fields.primaryV || 230, p.fields.outV || 24];
    if (made === `${primary}/${secondary}`) return;
    made = `${primary}/${secondary}`;
    // 100 VA, a short circuit of the output takes twenty times the rated current
    const g = (100 / secondary ** 2) * 20;
    const share = [secondary / primary, -secondary / primary, -1, 1];
    share.forEach((x, i) => {
      share.forEach((y, j) => {
        block.re[i * 4 + j] = g * x * y + (i < 2 && j < 2 ? (i === j ? 1e-5 : -1e-5) : 0);
      });
    });
    at.network.touch(block);
  };
  fill(part);
  return { before: (_, p) => fill(p), ...flowsOf(ways) };
};

// ---- motors and loads ------------------------------------------------------------

/** Warns once when the case of a device has a dangerous voltage */
const caseWatch = (at: ElectricContext, ways: Branches): ((dt: number, part: PlacedPart) => void) => {
  const net = ways.net('PE');
  let forS = 0;
  let said = false;
  return (dt, p) => {
    const volts = at.network.volts(net, ZERO);
    forS = volts > TOUCH_V ? forS + dt : 0;
    if (forS < 0.3 || said) return;
    said = true;
    at.report('caseLive', p, volts);
  };
};

/** Speed the marks on the picture go round with, degrees a second */
const SHOWN_TURN = 540;

const motor =
  (kind: 'three' | 'six' | 'single'): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const ends = kind === 'six' ? ['U1', 'V1', 'W1', 'U2', 'V2', 'W2'] : ['U', 'V', 'W'];
    const block = kind === 'single' ? undefined : ways.block(ends);
    const branch = kind === 'single' ? ways.add('L', 'N') : undefined;
    if (branch) at.network.set(branch, { g: 0.05 });
    const watch = caseWatch(at, ways);
    const warm = warmer(WINDING);
    const rotor = new Rotor();
    let turn = 0;
    let isBurnt = false;
    let sinceS = 1;
    let known = '';

    /** Voltage and current one winding is made for. The leads of a motor with three belong to a star inside */
    const rated = (p: PlacedPart): { readonly volts: number; readonly amps: number } => {
      const own = p.fields.motorA || 1;
      if (kind === 'single') return { volts: 230, amps: own };
      return kind === 'six' ? { volts: 400, amps: own / Math.sqrt(3) } : { volts: 400 / Math.sqrt(3), amps: own };
    };

    const windingVolts = (): Complex[] => {
      if (kind === 'six') return ['U', 'V', 'W'].map((w) => ways.alternating(`${w}1`, `${w}2`));
      // the star point is not a port: a voltage common to all three does nothing
      return ['U', 'V', 'W'].map((w) => at.network.acVoltage(ways.net(w)));
    };

    const refill = (p: PlacedPart): void => {
      const { volts, amps: own } = rated(p);
      if (block) {
        if (isBurnt) {
          block.re.fill(0);
          block.im.fill(0);
        } else fillWindings(block, volts, own, rotor.speed);
        at.network.touch(block);
      } else if (branch) {
        const [re, im] = isBurnt ? [0, 0] : singleAdmittance(volts, own, rotor.speed);
        at.network.set(branch, { acG: re, acB: im });
      }
    };
    refill(part);
    rotor.takesNewSpeed();

    return {
      after: (dt, p) => {
        if (dt === 0) return;
        watch(dt, p);
        const { volts, amps: own } = rated(p);
        const driving = isBurnt
          ? 0
          : kind === 'single'
            ? singleTorque(ways.volts('L', 'N'), volts, rotor.speed)
            : torqueOf(windingVolts(), volts, rotor.speed);
        rotor.step(dt, driving, (p.fields.loadPct ?? 50) / 100);
        turn += rotor.speed * SHOWN_TURN * dt;
        const highest = branch
          ? amps(branch)
          : Math.max(...[0, 1, 2].map((i) => Math.hypot(block?.iRe[i] ?? 0, block?.iIm[i] ?? 0)));
        if (warm(highest / own, dt) >= 1 && !isBurnt) {
          isBurnt = true;
          at.report('motorBurnt', p, highest * (kind === 'six' ? Math.sqrt(3) : 1));
          refill(p);
        }
        // the currents follow the speed a hundred times a second
        sinceS += dt;
        const now = `${p.fields.motorA}`;
        if (now !== known || (sinceS >= 0.01 && !isBurnt && rotor.takesNewSpeed())) {
          sinceS = 0;
          known = now;
          refill(p);
        }
      },
      state: (p) => ({
        turn,
        value: { amount: Math.abs(rotor.speed) * (p.fields.syncRpm ?? 1500), unit: 'rpm' },
      }),
      ...flowsOf(ways),
    };
  };

/** Lamps, heaters and what is plugged into a socket: a resistance with a rated power */
const resistive =
  (pairs: readonly (readonly [string, string])[], ratedV: number, share: number): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const branches = pairs.map(([a, b]) => ways.add(a, b));
    const hasCase = portsOf(part).some((p) => p.id === 'PE');
    const watch = hasCase ? caseWatch(at, ways) : undefined;
    const burns = burning(part, at);
    let isBurnt = false;
    const watts = (): number =>
      pairs.reduce((sum, [a, b], i) => sum + ways.volts(a, b) ** 2 * (branches[i]?.acG ?? 0), 0);
    return {
      before: (dt, p) => {
        const highest = Math.max(...pairs.map(([a, b]) => ways.volts(a, b)));
        isBurnt = burns(highest, ratedV, dt);
        const g = isBurnt ? 0 : ((p.fields.powerW ?? 0) * share) / ratedV ** 2;
        for (const b of branches) at.network.setG(b, g);
      },
      after: (dt, p) => watch?.(dt, p),
      state: (p) => {
        const light = p.fields.powerW ? Math.min(1, watts() / p.fields.powerW) : 0;
        return { on: light < 0.01 ? 0 : light };
      },
      ...flowsOf(ways),
    };
  };

/** Bad insulation or a person who touches a wire: a click switches the fault on */
const fault: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const branch = ways.add('1', '2');
  const swing = swinging(0);
  let place = 0;
  return {
    before: (dt, p) => {
      const on = isPressed(p, at);
      place = swing(on, dt);
      at.network.setG(branch, on ? 1 / Math.max(0.01, p.fields.faultOhm ?? 1000) : 0);
    },
    state: () => ({ on: place }),
    ...flowsOf(ways),
  };
};

const BREAKERS = protection({ thermal: BREAKER, magnet: true });
const RCD = protection({ leak: true });

export const POWER_MAKERS: Readonly<Record<string, Maker>> = {
  'el.mains-three-phase': mains,
  'el.mains-single-phase': mains,
  'el.line-l1': mains,
  'el.line-l2': mains,
  'el.line-l3': mains,
  'el.line-n': mains,
  'el.line-pe': mains,
  'el.power-supply-24-v': powerSupply,
  'el.control-transformer': transformer,
  'el.breaker-1-pole': BREAKERS,
  'el.breaker-1-pole-n': BREAKERS,
  'el.breaker-3-pole': BREAKERS,
  'el.breaker-3-pole-n': BREAKERS,
  'el.motor-breaker': protection({ thermal: CLASS_10, magnet: true }),
  'el.rcd-2-pole': RCD,
  'el.rcd-4-pole': RCD,
  'el.rcbo': protection({ thermal: BREAKER, magnet: true, leak: true }),
  'el.fuse-1-pole': fuse,
  'el.fuse-3-pole': fuse,
  'el.overload-relay': overload,
  'el.phase-monitor-relay': phaseMonitor,
  'el.main-contacts-3-pole': poles(relayOf),
  'el.main-switch-1-pole': poles(isPressed),
  'el.main-switch-3-pole': poles(isPressed),
  'el.motor-three-phase': motor('three'),
  'el.motor-three-phase-6-leads': motor('six'),
  'el.motor-single-phase': motor('single'),
  'el.lamp-mains': resistive([['L', 'N']], 230, 1),
  'el.heater-single-phase': resistive([['L', 'N']], 230, 1),
  'el.heater-three-phase': resistive(
    [
      ['U', 'V'],
      ['V', 'W'],
      ['W', 'U'],
    ],
    400,
    1 / 3,
  ),
  'el.socket': resistive([['L', 'N']], 230, 1),
  'el.fault-to-case': fault,
};

/** Parts that switch off a short circuit themselves: the simulation gives them time for it */
export const PROTECTS = /^el\.(breaker|motor-breaker|rcbo|fuse|power-supply)/;
export const MAINS = /^el\.(mains|line)-/;
/** Devices with a metal case that has to be joined with PE */
export const HAS_CASE = /^el\.(motor-|heater|socket)/;
/** They have been closed since the start, a click opens them. A tripped one is switched on again with a click */
export const isProtection = (type: string): boolean =>
  /^el\.(breaker|motor-breaker|rcd|rcbo|fuse|overload-relay)/.test(type);
export const isMainSwitch = (type: string): boolean => /^el\.(main-switch|fault-to-case)/.test(type);
export const hasTestButton = (type: string): boolean => /^el\.(rcd|rcbo)/.test(type);
