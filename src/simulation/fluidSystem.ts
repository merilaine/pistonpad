import { endKey, type Net, portKey } from '../circuit/nets.ts';
import { portsOf } from '../circuit/parts.ts';
import type { Circuit, PlacedPart } from '../circuit/types.ts';
import type { Fault } from './fault.ts';
import { type FluidNetwork, type Opening, OUTSIDE } from './fluidNetwork.ts';
import type { FluidContext, FluidPart, Maker, Tank } from './fluidParts.ts';
import { lineFlows } from './lineFlows.ts';
import type { LineState, PartState, Signals } from './types.ts';

/** Everything that makes air different from oil */
export interface FluidKind {
  readonly medium: 'air' | 'oil';
  readonly network: (nets: number) => FluidNetwork;
  readonly make: Maker;
  /** Opening of a port without a line, 0 when nothing comes out of it */
  readonly openPort: (part: PlacedPart, port: string) => number;
  /** true for parts that ask for a net of their own */
  readonly hasSpareNet: (part: PlacedPart) => boolean;
}

/** Temperature of the room and of the oil at the start */
const ROOM_C = 20;

/** All the air or all the oil of a circuit: its parts, tubes and open ports */
export class FluidSystem {
  readonly #network: FluidNetwork;
  readonly #running: { part: PlacedPart; readonly fluid: FluidPart }[];
  readonly #nets: { readonly net: Net; readonly index: number; readonly flows: ReturnType<typeof lineFlows> }[];
  readonly #leaks: { readonly part: string; readonly port: string; readonly opening: Opening }[] = [];
  readonly #volumes: Float64Array;
  readonly #tank: Tank = { takenL: 0, tempC: ROOM_C };
  /** Volume behind every port, litres */
  readonly #room: Record<string, number> = {};

  constructor(
    kind: FluidKind,
    circuit: Circuit,
    nets: readonly Net[],
    signals: Signals,
    parts: () => readonly PlacedPart[],
    fault?: Fault,
  ) {
    this.#nets = nets
      .filter((n) => n.medium === kind.medium)
      .map((net, i) => ({ net, index: i + 1, flows: net.lines.length > 0 ? lineFlows(net) : () => [] }));
    const own = circuit.parts.filter((p) => portsOf(p).some((q) => q.medium === kind.medium));
    let nextSpare = this.#nets.length + 1;
    const count = nextSpare + own.filter(kind.hasSpareNet).length;
    this.#network = kind.network(count);
    this.#volumes = new Float64Array(count);
    const byKey = new Map(this.#nets.flatMap((n) => n.net.ends.map((e) => [e, n.index] as const)));
    const joined = new Set(circuit.lines.flatMap((l) => [endKey(l.a), endKey(l.b)]));
    const netOf = (part: string, port: string): number => byKey.get(portKey(part, port)) ?? OUTSIDE;
    const at: FluidContext = {
      network: this.#network,
      signals,
      parts,
      netOf,
      isJoined: (part, port) => joined.has(portKey(part, port)),
      spareNet: () => nextSpare++,
      tank: this.#tank,
      isStuck: (part) => fault?.kind === 'stuck' && fault.id === part,
      addVolume: (part, port, litres) => {
        const net = netOf(part, port);
        this.#volumes[net] = (this.#volumes[net] ?? 0) + litres;
        this.#room[portKey(part, port)] = litres;
      },
    };
    this.#running = own.map((part) => ({ part, fluid: kind.make(part, at) }));
    for (const part of own) {
      for (const port of portsOf(part)) {
        if (port.medium !== kind.medium || joined.has(portKey(part.id, port.id))) continue;
        const c = kind.openPort(part, port.id);
        if (c === 0) continue;
        const opening = this.#network.open(netOf(part.id, port.id), OUTSIDE, c);
        this.#leaks.push({ part: part.id, port: port.id, opening });
      }
    }
    this.#measureVolumes();
    for (const n of this.#nets) this.#network.fill(n.index);
  }

  update(byId: ReadonlyMap<string, PlacedPart>): void {
    for (const r of this.#running) r.part = byId.get(r.part.id) ?? r.part;
  }

  step(dt: number): void {
    for (const r of this.#running) r.fluid.before?.(dt, r.part);
    this.#network.step(dt);
    for (const r of this.#running) r.fluid.after?.(dt, r.part);
    this.#measureVolumes();
  }

  #measureVolumes(): void {
    this.#volumes.fill(0);
    for (const r of this.#running) r.fluid.volumes?.(r.part);
    this.#volumes.forEach((v, i) => {
      this.#network.setVolume(i, v);
    });
  }

  /** Adds the moving parts and the jets of this fluid to the picture */
  showParts(parts: Map<string, PartState>): void {
    for (const { part, fluid } of this.#running) parts.set(part.id, { ...parts.get(part.id), ...fluid.state?.(part) });
    for (const { part, port, opening } of this.#leaks) {
      const state = parts.get(part);
      parts.set(part, { ...state, jets: { ...state?.jets, [port]: opening.flow } });
    }
  }

  /** Pressure and flow of every line */
  showLines(lines: Map<string, LineState>): void {
    const into: Record<string, number> = {};
    for (const { part, fluid } of this.#running)
      for (const [port, flow] of Object.entries(fluid.flows())) into[portKey(part.id, port)] = flow;
    for (const { part, port, opening } of this.#leaks) {
      const key = portKey(part, port);
      into[key] = (into[key] ?? 0) - opening.flow;
    }
    for (const { net, index, flows } of this.#nets) {
      const own = flows(into, this.#room);
      const level = this.#network.gauge(index);
      net.lines.forEach((line, i) => {
        lines.set(line.id, { level, flow: own[i] ?? 0 });
      });
    }
  }
}
