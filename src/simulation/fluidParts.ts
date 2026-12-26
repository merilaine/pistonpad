import type { ValveSpec } from '../catalog/types.ts';
import { ventOf } from '../catalog/valve.ts';
import { cylinderOf } from '../circuit/links.ts';
import { portsOf } from '../circuit/parts.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { Piston } from './cylinder.ts';
import { type FluidNetwork, type Opening, OUTSIDE } from './fluidNetwork.ts';
import type { PartState, Signals } from './types.ts';
import { ValveMover } from './valve.ts';

/* Parts that work the same way with air and with oil: only the sizes of their openings differ */

/** Oil that has gone from the tank into the cylinders, litres, and how warm it is */
export interface Tank {
  takenL: number;
  tempC: number;
}

/** What a part can ask and do while the simulation is built */
export interface FluidContext {
  readonly network: FluidNetwork;
  readonly signals: Signals;
  readonly parts: () => readonly PlacedPart[];
  readonly netOf: (part: string, port: string) => number;
  /** true when a line leads to the port */
  readonly isJoined: (part: string, port: string) => boolean;
  /** A net of its own for something inside a part */
  readonly spareNet: () => number;
  /** The oil in the tank */
  readonly tank: Tank;
  /** A valve that has seized: for training */
  readonly isStuck: (part: string) => boolean;
  /** Adds the volume of a chamber behind a port */
  readonly addVolume: (part: string, port: string, litres: number) => void;
}

/** One part with air or oil while the simulation runs. The part itself is given each time: its values can change */
export interface FluidPart {
  /** Volumes that belong to the part */
  readonly volumes?: (part: PlacedPart) => void;
  /** Sets the openings before the pressures are counted */
  readonly before?: (dt: number, part: PlacedPart) => void;
  /** Moves things after that */
  readonly after?: (dt: number, part: PlacedPart) => void;
  readonly state?: (part: PlacedPart) => PartState;
  /** What flows from the part into the net of each port, litres per second */
  readonly flows: () => Readonly<Record<string, number>>;
}

export type Maker = (part: PlacedPart, at: FluidContext) => FluidPart;

export const NOTHING: FluidPart = { flows: () => ({}) };

/** Openings of one part, and how much each of them brings to the ports */
export class Passages {
  readonly #list: { readonly from: string; readonly to: string; readonly opening: Opening }[] = [];
  readonly #part: string;
  readonly #at: FluidContext;

  constructor(part: PlacedPart, at: FluidContext) {
    this.#part = part.id;
    this.#at = at;
  }

  /** "out" as a port is the air around, or the tank */
  add(from: string, to: string, c = 0): Opening {
    const net = (port: string): number => (port === 'out' ? OUTSIDE : this.#at.netOf(this.#part, port));
    const opening = this.#at.network.open(net(from), net(to), c);
    this.#list.push({ from, to, opening });
    return opening;
  }

  flows = (): Record<string, number> => {
    const into: Record<string, number> = {};
    for (const { from, to, opening } of this.#list) {
      into[from] = (into[from] ?? 0) - opening.flow;
      into[to] = (into[to] ?? 0) + opening.flow;
    }
    return into;
  };
}

/** Pressure at a port, bar above the atmosphere */
export const gaugeAt =
  (part: PlacedPart, at: FluidContext) =>
  (port: string): number =>
    at.network.gauge(at.netOf(part.id, port));

/** Share of a full opening */
export const opened = (part: PlacedPart, c: number): number =>
  c * Math.min(1, Math.max(0, (part.fields.openingPct ?? 100) / 100));

/** An opening between two ports: tubes, filters, throttles, motors, flow meters */
export const through =
  (c: number | ((part: PlacedPart) => number), degreesPerLitre = 5000): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = ways.add('1', '2');
    let turn = 0;
    return {
      before: (_, p) => {
        way.c = typeof c === 'number' ? c : c(p);
      },
      after: (dt) => {
        turn += way.flow * dt * degreesPerLitre;
      },
      state: () =>
        part.type.includes('motor')
          ? { turn }
          : part.type.includes('flow-meter')
            ? { value: { amount: Math.abs(way.flow) * 60, unit: 'lpm' } }
            : {},
      flows: ways.flows,
    };
  };

/** Shuttle valve and two-pressure valve: a ball closes one of two inlets */
export const twoInlets =
  (takesHigher: boolean, c: number, [one, two, outlet]: readonly [string, string, string]): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const first = ways.add(one, outlet);
    const second = ways.add(two, outlet);
    const gauge = gaugeAt(part, at);
    let isFirst = true;
    return {
      before: () => {
        const difference = gauge(one) - gauge(two);
        if (Math.abs(difference) > 0.05) isFirst = difference > 0 === takesHigher;
        first.c = isFirst ? c : 0;
        second.c = isFirst ? 0 : c;
      },
      flows: ways.flows,
    };
  };

/** "fullBar" is the end of its scale */
export const gaugePart =
  (fullBar: number, other?: string): Maker =>
  (part, at) => {
    const gauge = gaugeAt(part, at);
    const amount = (): number => gauge('1') - (other ? gauge(other) : 0);
    return {
      state: () => ({
        value: { amount: amount(), unit: 'bar' },
        needle: Math.min(1, Math.max(0, Math.abs(amount()) / fullBar)),
        on: amount() > 0.3 ? 1 : 0,
      }),
      flows: () => ({}),
    };
  };

/** It lets go when the pressure falls by "slack" */
export const pressureSwitch =
  (slack: number, other?: string, own = '1'): Maker =>
  (part, at) => {
    const gauge = gaugeAt(part, at);
    let on = false;
    return {
      after: (_, p) => {
        const set = p.fields.pressureBar ?? 4;
        const now = gauge(own) - (other ? gauge(other) : 0);
        on = on ? now > set * (1 - slack) : now >= set;
        if (p.name) at.signals.pressures.set(p.name, on);
      },
      state: () => ({ on: on ? 1 : 0, value: { amount: gauge(own) - (other ? gauge(other) : 0), unit: 'bar' } }),
      flows: () => ({}),
    };
  };

/** Directional valve: the position at the ports says what is joined */
export const valve = (
  part: PlacedPart,
  at: FluidContext,
  spec: ValveSpec,
  size: (spec: ValveSpec) => number,
): FluidPart => {
  const ways = new Passages(part, at);
  const mover = new ValveMover(spec);
  const gauge = gaugeAt(part, at);
  const c = size(spec);
  const passages: { readonly cell: number; readonly opening: Opening; readonly k: number }[] = [];
  const isGradual = spec.proportional === true;
  const own = new Set(portsOf(part).map((p) => p.id));
  const jets: { readonly port: string; readonly opening: Opening; readonly out: boolean }[] = [];
  spec.cells.forEach((text, cell) => {
    for (const token of text.split(' ')) {
      const ports = token.split(/<>|[>=~]/);
      for (let i = 1; i < ports.length; i++) {
        const [a = '', b = ''] = [ports[i - 1], ports[i]];
        const vent = [a, b].find((p) => !own.has(p));
        const fitting = vent ? ventOf(spec, vent) : undefined;
        if (fitting === 'plug') continue;
        const end = (p: string): string => (own.has(p) ? p : 'out');
        const opening = ways.add(end(a), end(b));
        passages.push({ cell, opening, k: fitting === 'throttled' ? 0.3 : 1 });
        if (vent) jets.push({ port: vent, opening, out: vent === b });
      }
    }
  });
  return {
    before: (dt, p) => {
      const watched = p.fields.positionPct === undefined ? undefined : cylinderOf(at.parts(), p)?.id;
      if (!at.isStuck(part.id))
        mover.step(dt, p, {
          signals: at.signals,
          cylinder: watched,
          pilot: (port) => (own.has(port) ? gauge(port) : 0),
        });
      for (const { cell, opening, k } of passages)
        opening.c = cell === mover.cell ? k * c * (isGradual ? mover.share : 1) : 0;
    },
    state: () => {
      const out: Record<string, number> = {};
      for (const j of jets) out[j.port] = (out[j.port] ?? 0) + (j.out ? j.opening.flow : -j.opening.flow);
      return { slide: mover.slide, left: mover.left, right: mover.right, by: mover.by, jets: out };
    },
    flows: ways.flows,
  };
};

/** "stiffBar" is given for oil: how hard it is to press together */
export const cylinder =
  (stiffBar?: number): Maker =>
  (part, at) => {
    const piston = new Piston(part, stiffBar);
    const ports = portsOf(part).filter((p) => p.medium !== 'electric');
    // a single-acting cylinder has one port, the other chamber breathes freely
    const onlyRod = part.type.includes('spring-in-piston-chamber');
    const cap = onlyRod ? undefined : ports[0]?.id;
    const rod = onlyRod ? ports[0]?.id : ports[1]?.id;
    const gauge = gaugeAt(part, at);
    let filling: Record<string, number> = {};
    const report = (p: PlacedPart): void => {
      const stroke = Math.max(1, p.fields.strokeMm ?? 100);
      at.signals.rods.set(p.id, { pct: (piston.x / stroke) * 100, outward: piston.outward });
    };
    report(part);
    return {
      volumes: (p) => {
        const [a, b] = piston.volumes(p);
        if (cap) at.addVolume(part.id, cap, a);
        if (rod) at.addVolume(part.id, rod, b);
      },
      after: (dt, p) => {
        const before = piston.volumes(p);
        piston.step(dt, p, cap ? gauge(cap) : 0, rod ? gauge(rod) : 0);
        const now = piston.volumes(p);
        if (stiffBar) at.tank.takenL += (cap ? now[0] - before[0] : 0) + (rod ? now[1] - before[1] : 0);
        filling = {};
        // a chamber that grows takes this volume from its tube
        if (cap) at.network.push(at.netOf(part.id, cap), before[0] - now[0]);
        if (rod) at.network.push(at.netOf(part.id, rod), before[1] - now[1]);
        if (cap) filling[cap] = (-(now[0] - before[0]) / dt) * (stiffBar ? 1 : gauge(cap) + 1);
        if (rod) filling[rod] = (-(now[1] - before[1]) / dt) * (stiffBar ? 1 : gauge(rod) + 1);
        report(p);
      },
      state: (p) => ({ stroke: piston.x / Math.max(1, p.fields.strokeMm ?? 100) }),
      flows: () => filling,
    };
  };
