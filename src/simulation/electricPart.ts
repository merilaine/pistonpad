import type { PlacedPart } from '../circuit/types.ts';
import type { Block, Branch, ElectricNetwork } from './electricNetwork.ts';
import type { EventKind, PartState, Signals } from './types.ts';
import { pressKey } from './types.ts';

/* What all electrical parts have in common. Conductances are in siemens */

export const CONTACT_G = 100;
/** Time the picture of a contact needs, seconds */
const SWING_S = 0.06;
/** Share of its voltage that switches a relay on, and that still holds it */
const PULL = 0.6;
const HOLD = 0.25;
/** So much more than the voltage it is made for burns a coil or a lamp after a second */
const TOO_HIGH = 1.5;
const BURNS_S = 1;

export interface ElectricContext {
  readonly network: ElectricNetwork;
  readonly signals: Signals;
  readonly parts: () => readonly PlacedPart[];
  readonly netOf: (part: string, port: string) => number;
  /** true when a line comes to this port */
  readonly isWired: (part: string, port: string) => boolean;
  /** Direct voltage of the control circuit, 24 V */
  readonly supply: () => number;
  /** Something the user should read: a breaker has tripped, a coil has burnt */
  readonly report: (kind: EventKind, part: PlacedPart, amount: number) => void;
}

export type Complex = readonly [re: number, im: number];

/** One electrical part while the simulation runs */
export interface ElectricPart {
  /** Opens and closes contacts */
  readonly before?: (dt: number, part: PlacedPart) => void;
  /** Looks at the voltages */
  readonly after?: (dt: number, part: PlacedPart) => void;
  readonly state?: (part: PlacedPart) => PartState;
  /** Current that flows from the part into the net of each port, amperes */
  readonly flows: () => Readonly<Record<string, number>>;
  readonly acFlows: () => Readonly<Record<string, Complex>>;
}

export type Maker = (part: PlacedPart, at: ElectricContext) => ElectricPart;

/** Branches and blocks of one part, by the names of its ports */
export class Branches {
  readonly #list: { readonly from: string; readonly to: string; readonly branch: Branch }[] = [];
  readonly #blocks: { readonly ports: readonly string[]; readonly block: Block }[] = [];
  /** Numbers of the nets at the ports: they stay the same as long as the circuit runs */
  readonly #nets = new Map<string, number>();
  readonly #part: string;
  readonly #at: ElectricContext;

  constructor(part: PlacedPart, at: ElectricContext) {
    this.#part = part.id;
    this.#at = at;
  }

  net(port: string): number {
    let net = this.#nets.get(port);
    if (net === undefined) {
      net = this.#at.netOf(this.#part, port);
      this.#nets.set(port, net);
    }
    return net;
  }

  add(from: string, to: string, g = 0): Branch {
    const branch = this.#at.network.join(this.net(from), this.net(to), g);
    this.#list.push({ from, to, branch });
    return branch;
  }

  /** A branch between a port and 0 V or plus: its other end is not a port */
  source(net: number, port: string, g: number): Branch {
    const branch = this.#at.network.join(net, this.net(port), g);
    this.#list.push({ from: '', to: port, branch });
    return branch;
  }

  block(ports: readonly string[]): Block {
    const block = this.#at.network.block(ports.map((p) => this.net(p)));
    this.#blocks.push({ ports, block });
    return block;
  }

  volts(a: string, b: string): number {
    return this.#at.network.volts(this.net(a), this.net(b));
  }

  direct(a: string, b: string): number {
    return this.#at.network.voltage(this.net(a)) - this.#at.network.voltage(this.net(b));
  }

  alternating(a: string, b: string): Complex {
    const [p, q] = [this.#at.network.acVoltage(this.net(a)), this.#at.network.acVoltage(this.net(b))];
    return [p[0] - q[0], p[1] - q[1]];
  }

  flows = (): Record<string, number> => {
    const into: Record<string, number> = {};
    for (const { from, to, branch } of this.#list) {
      if (from) into[from] = (into[from] ?? 0) - branch.current;
      into[to] = (into[to] ?? 0) + branch.current;
    }
    return into;
  };

  acFlows = (): Record<string, Complex> => {
    const into: Record<string, [number, number]> = {};
    const add = (port: string, re: number, im: number): void => {
      const old = into[port] ?? [0, 0];
      into[port] = [old[0] + re, old[1] + im];
    };
    for (const { from, to, branch } of this.#list) {
      if (from) add(from, -branch.iRe, -branch.iIm);
      add(to, branch.iRe, branch.iIm);
    }
    for (const { ports, block } of this.#blocks)
      ports.forEach((p, i) => {
        add(p, -(block.iRe[i] ?? 0), -(block.iIm[i] ?? 0));
      });
    return into;
  };
}

export const isPressed = (part: PlacedPart, at: ElectricContext, side: 'main' | 'right' = 'main'): boolean => {
  const { held, latched } = at.signals;
  if (held.size === 0 && latched.size === 0) return false;
  const key = pressKey(part.id, side);
  return held.has(key) || latched.has(key);
};

export const relayOf = (part: PlacedPart, at: ElectricContext): boolean => at.signals.relays.get(part.name) ?? false;

/** Picture of a contact: it needs a moment from one place to the other */
export const swinging = (from: number): ((on: boolean, dt: number) => number) => {
  let swing = from;
  return (on, dt) => {
    swing = on ? Math.min(1, swing + dt / SWING_S) : Math.max(0, swing - dt / SWING_S);
    return swing;
  };
};

/** Relay that remembers whether its coil is held */
export const magnet = (): ((volts: number, nominal: number) => boolean) => {
  let on = false;
  return (volts, nominal) => {
    on = volts >= nominal * (on ? HOLD : PULL);
    return on;
  };
};

/** Voltage a coil or a lamp is made for: its own, or the one of the control circuit */
export const nominalOf = (part: PlacedPart, at: ElectricContext): number => part.fields.coilV || at.supply();

/** A coil or a lamp made for 24 V that gets 230 V burns: after a second no current goes through it any more */
export const burning = (
  part: PlacedPart,
  at: ElectricContext,
): ((volts: number, nominal: number, dt: number) => boolean) => {
  let hot = 0;
  let burnt = false;
  return (volts, nominal, dt) => {
    hot = volts > nominal * TOO_HIGH ? hot + dt : 0;
    if (!burnt && hot >= BURNS_S) {
      burnt = true;
      at.report('burnt', part, volts);
    }
    return burnt;
  };
};
