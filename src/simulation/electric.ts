import { MODULE } from '../catalog/module.ts';
import { isCoilOfValve } from '../circuit/links.ts';
import { portsOf } from '../circuit/parts.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { amplifier, analogHalf, encoder, generator, sensorWire, setpointCard } from './analog.ts';
import { PLUS, ZERO } from './electricNetwork.ts';
import {
  Branches,
  burning,
  CONTACT_G,
  type ElectricContext,
  type ElectricPart,
  isPressed,
  type Maker,
  magnet,
  nominalOf,
  relayOf,
  swinging,
} from './electricPart.ts';
import { logicModule } from './logic.ts';
import { POWER_MAKERS } from './power.ts';
import { isReached } from './valve.ts';
import { watchedBy } from './watched.ts';

/* What every part of the control circuit does with the current. Mains, breakers and motors are in power.ts */

const SUPPLY_G = 100;
const RELAY_OHM = 360;
const LOAD_OHM = 48;
const SENSOR_OHM = 2400;
/** The resistances above belong to this voltage */
const CONTROL_V = 24;

const supply =
  (net: number): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    ways.source(net, '1', SUPPLY_G);
    return { flows: ways.flows, acFlows: ways.acFlows };
  };

/** A coil or a lamp for 230 V takes the same power as one for 24 V */
const conductance = (part: PlacedPart, ohm: number): number =>
  part.fields.coilV ? (CONTROL_V / part.fields.coilV) ** 2 / ohm : 1 / ohm;

const rodIsAt = (part: PlacedPart, at: ElectricContext): boolean => {
  const cylinder = watchedBy(at.parts(), part);
  const rod = cylinder && at.signals.rods.get(cylinder.id);
  if (rod === undefined || !isReached(rod.pct, part.fields.positionPct ?? 100)) return false;
  // a roller that folds in one direction
  const way = part.fields.actsOn ?? 0;
  return way === 0 || (way === 1) === rod.outward;
};

/** Buttons, switches, limit switches and contacts of relays: the type tells which ports are joined */
const contact =
  (isOperated: (part: PlacedPart, at: ElectricContext) => boolean): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const ids = portsOf(part).map((p) => p.id);
    const changeover = part.type.includes('changeover');
    const closesWhenOff = changeover || part.type.includes('break');
    const [one = '1', two = '2'] = changeover ? ['1', '2'] : ids;
    const rest = closesWhenOff ? ways.add(one, two, CONTACT_G) : undefined;
    const work = changeover ? ways.add('1', '4') : closesWhenOff ? undefined : ways.add(one, two);
    const swing = swinging(0);
    let place = 0;
    return {
      before: (dt, p) => {
        const on = isOperated(p, at);
        place = swing(on, dt);
        if (rest) at.network.setG(rest, on ? 0 : CONTACT_G);
        if (work) at.network.setG(work, on ? CONTACT_G : 0);
      },
      state: () => ({ on: place }),
      flows: ways.flows,
      acFlows: ways.acFlows,
    };
  };

/** Three wires: plus, minus, output */
const sensor =
  (isOperated: (part: PlacedPart, at: ElectricContext) => boolean): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const own = ways.add('+', '-', 1 / SENSOR_OHM);
    const out = ways.add('+', 'n3');
    const burns = burning(part, at);
    let on = false;
    return {
      before: (dt, p) => {
        const burnt = burns(ways.volts('+', '-'), at.supply(), dt);
        on = !burnt && ways.direct('+', '-') > at.supply() * 0.4 && isOperated(p, at);
        if (burnt) at.network.setG(own, 0);
        at.network.setG(out, on ? CONTACT_G : 0);
      },
      state: () => ({ on: on ? 1 : 0 }),
      flows: ways.flows,
      acFlows: ways.acFlows,
    };
  };

/** A coil between two ports: tells whether it pulls now */
const coil = (
  part: PlacedPart,
  at: ElectricContext,
  ways: Branches,
  [from, to]: readonly [string, string],
  ohm: number,
): ((dt: number, part: PlacedPart) => boolean) => {
  const branch = ways.add(from, to, conductance(part, ohm));
  const pulls = magnet();
  const burns = burning(part, at);
  return (dt, p) => {
    const volts = ways.volts(from, to);
    const burnt = burns(volts, nominalOf(p, at), dt);
    at.network.setG(branch, burnt ? 0 : conductance(p, ohm));
    return pulls(burnt ? 0 : volts, nominalOf(p, at));
  };
};

const relay =
  (kind: 'plain' | 'onDelay' | 'offDelay'): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const pulls = coil(part, at, ways, ['A1', 'A2'], RELAY_OHM);
    let isOn = false;
    let out = false;
    let waited = 0;
    return {
      after: (dt, p) => {
        isOn = pulls(dt, p);
        const delayS = p.fields.delayS ?? 0;
        if (kind === 'plain') out = isOn;
        else if (isOn === (kind === 'onDelay')) {
          waited += dt;
          if (kind === 'onDelay') out = waited >= delayS;
          else if (waited >= delayS) out = false;
        } else {
          waited = 0;
          out = kind === 'offDelay';
        }
        if (kind === 'offDelay' && isOn) out = true;
        if (p.name) at.signals.relays.set(p.name, out);
      },
      state: (p) => ({
        on: isOn ? 1 : 0,
        ...(kind === 'plain'
          ? {}
          : { value: { amount: Math.min(waited, p.fields.delayS ?? 0) * (isOn || out ? 1 : 0), unit: 's' as const } }),
      }),
      flows: ways.flows,
      acFlows: ways.acFlows,
    };
  };

const relayCounter: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const counts = coil(part, at, ways, ['A1', 'A2'], RELAY_OHM);
  const resets = coil(part, at, ways, ['R1', 'R2'], RELAY_OHM);
  let isOn = false;
  let count = 0;
  return {
    after: (dt, p) => {
      const now = counts(dt, p);
      if (now && !isOn) count++;
      isOn = now;
      if (resets(dt, p)) count = 0;
      if (p.name) at.signals.relays.set(p.name, count >= (p.fields.count ?? 1));
    },
    state: () => ({ on: isOn ? 1 : 0, value: { amount: count, unit: 'times' } }),
    flows: ways.flows,
    acFlows: ways.acFlows,
  };
};

const valveCoil: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const pulls = coil(part, at, ways, ['A1', 'A2'], LOAD_OHM);
  let on = false;
  return {
    after: (dt, p) => {
      on = pulls(dt, p);
      if (!p.name) return;
      at.signals.coils.set(p.name, on);
      at.signals.levels.set(
        p.name,
        on || part.type.includes('proportional') ? ways.volts('A1', 'A2') / nominalOf(p, at) : 0,
      );
    },
    state: () => ({ on: on ? 1 : 0 }),
    flows: ways.flows,
    acFlows: ways.acFlows,
  };
};

const load =
  (motor = false): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const branch = ways.add('1', '2', conductance(part, LOAD_OHM));
    const burns = burning(part, at);
    let turn = 0;
    let light = 0;
    return {
      after: (dt, p) => {
        const nominal = nominalOf(p, at);
        const burnt = burns(ways.volts('1', '2'), nominal, dt);
        at.network.setG(branch, burnt ? 0 : conductance(p, LOAD_OHM));
        if (burnt) light = 0;
        else {
          light = Math.min(1, (ways.volts('1', '2') / nominal) ** 2);
          turn += (ways.direct('1', '2') / nominal) * 540 * dt;
        }
      },
      state: () => (motor ? { turn } : { on: light < 0.01 ? 0 : light }),
      flows: ways.flows,
      acFlows: ways.acFlows,
    };
  };

const meter =
  (what: 'V' | 'mA'): Maker =>
  (part, at) => {
    const ways = new Branches(part, at);
    const branch = ways.add('1', '2', what === 'V' ? 1e-7 : CONTACT_G);
    return {
      state: () => {
        const direct = what === 'V' ? ways.direct('1', '2') : branch.current;
        const [re, im] = what === 'V' ? ways.alternating('1', '2') : [branch.iRe, branch.iIm];
        const alternating = Math.hypot(re, im);
        const ac = alternating > Math.abs(direct);
        const amount = ac ? alternating : direct;
        if (what === 'V') return { value: { amount, unit: 'V', ac } };
        return { value: Math.abs(amount) < 1 ? { amount: amount * 1000, unit: 'mA', ac } : { amount, unit: 'A', ac } };
      },
      flows: ways.flows,
      acFlows: ways.acFlows,
    };
  };

const closed: Maker = (part, at) => {
  const ways = new Branches(part, at);
  ways.add('1', '2', CONTACT_G);
  return { flows: ways.flows, acFlows: ways.acFlows };
};

const atPlace = (part: PlacedPart, at: ElectricContext): boolean => isPressed(part, at) || rodIsAt(part, at);
const byPressure = (part: PlacedPart, at: ElectricContext): boolean => at.signals.pressures.get(part.name) ?? false;

/** For a GRAFCET: a button is pressed, a rod stands at its sensor, a pressure is reached. No current is needed */
export const isOperated = (part: PlacedPart, at: ElectricContext): boolean =>
  isButton(part.type) ? isPressed(part, at) : atPlace(part, at) || byPressure(part, at);

const MAKERS: Readonly<Record<string, Maker>> = {
  [MODULE]: logicModule,
  'el.electrical-connection-0-v': supply(ZERO),
  'el.electrical-connection-plus24-v': supply(PLUS),
  'el.dc-motor': load(true),
  'el.indicator-light': load(),
  'el.buzzer': load(),
  'el.relay': relay('plain'),
  'el.relay-with-switch-on-delay': relay('onDelay'),
  'el.relay-with-switch-off-delay': relay('offDelay'),
  'el.relay-counter': relayCounter,
  'el.contactor-coil': relay('plain'),
  'el.starting-current-limiter': closed,
  'el.terminal': closed,
  'el.wire-mark': () => ({ flows: () => ({}), acFlows: () => ({}) }),
  'el.line-continuation': () => ({ flows: () => ({}), acFlows: () => ({}) }),
  'el.capacitive-proximity-switch': sensor(atPlace),
  'el.inductive-proximity-switch': sensor(atPlace),
  'el.optical-proximity-switch': sensor(atPlace),
  'el.magnetic-proximity-switch': sensor(atPlace),
  'el.pressure-sensor-electrical-part': sensor(byPressure),
  'el.pneumatic-electric-converter': sensor(byPressure),
  'el.function-generator': generator,
  'el.setpoint-value-card': setpointCard,
  'el.analog-pressure-sensor-electrical-part': analogHalf,
  'el.analog-flow-meter-electrical-part': analogHalf,
  'el.displacement-encoder': encoder,
  'el.proportional-amplifier-1-channel': amplifier,
  'air.analog-pressure-sensor': sensorWire('2'),
  'oil.analog-pressure-sensor': sensorWire('2'),
  'air.analog-flow-meter': sensorWire('3'),
  'oil.analog-flow-meter': sensorWire('3'),
  'el.voltmeter': meter('V'),
  'el.ammeter': meter('mA'),
  ...POWER_MAKERS,
};

export const isButton = (type: string): boolean => /^el\.(pushbutton|detent-switch|emergency-stop)/.test(type);
export const isDetent = (type: string): boolean => /^el\.(detent-switch|emergency-stop)/.test(type);
export const isRelayContact = (type: string): boolean =>
  /^el\.((make|break|changeover)-contact|overload-contact|main-contacts)/.test(type);
/** Parts that have contacts drawn somewhere else: the contacts carry the same name */
export const isRelay = (type: string): boolean =>
  /^el\.(relay|contactor-coil|overload-relay|phase-monitor|breaker|motor-breaker|rcd|rcbo)/.test(type);

const makerOf = (part: PlacedPart): Maker | undefined => {
  const { type } = part;
  const own = MAKERS[type];
  if (own) return own;
  if (isButton(type)) return contact(isPressed);
  if (isRelayContact(type)) return contact(relayOf);
  if (/^el\.(limit-switch|reed-contact)/.test(type)) return contact(atPlace);
  return isCoilOfValve(type) ? valveCoil : undefined;
};

const isElectric = (part: PlacedPart): boolean => part.type.startsWith('el.');

/** Electrical parts the simulation cannot count yet */
export const isUnknownToElectric = (part: PlacedPart): boolean => isElectric(part) && !makerOf(part);

export const makeElectricPart = (part: PlacedPart, at: ElectricContext): ElectricPart =>
  makerOf(part)?.(part, at) ?? { flows: () => ({}), acFlows: () => ({}) };
