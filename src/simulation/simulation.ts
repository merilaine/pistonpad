import { endKey, type Net, netsOf, portKey } from '../circuit/nets.ts';
import type { Circuit, Line, PlacedPart } from '../circuit/types.ts';
import { AIR } from './air.ts';
import { wallClock } from './clockBlocks.ts';
import { isOperated, makeElectricPart } from './electric.ts';
import { amps, ElectricNetwork } from './electricNetwork.ts';
import type { ElectricPart } from './electricPart.ts';
import { FluidSystem } from './fluidSystem.ts';
import { GrafcetRunner } from './grafcet.ts';
import { lineFlows } from './lineFlows.ts';
import { OIL } from './oil.ts';
import { PROTECTS } from './power.ts';
import {
  type Frame,
  type LineState,
  type PartState,
  type PressSide,
  pressKey,
  type RunEvent,
  type Short,
  type Signals,
} from './types.ts';
import { Wire } from './wire.ts';

/** Step of the calculation, seconds */
const STEP_S = 0.001;
/** More than any real circuit takes: plus is joined with 0 V */
const SHORT_A = 20;
/** The same for the mains: large motors take hundreds of amperes when they start */
const MAINS_SHORT_A = 800;
/** Breakers and fuses get so much time to switch a short circuit off, seconds */
const PATIENCE_S = 0.3;
/** Contacts can switch each other: so many times inside one step at most */
const SETTLE = 8;

/**
 * A circuit at work. Knows nothing about the screen: it is moved with advance(),
 * its buttons are pressed with press(), and frame() tells what everything looks like now.
 */
export class Simulation {
  #time = 0;
  #late = 0;
  #short: Short | undefined;
  #shortS = 0;
  readonly #patienceS: number;
  #events: readonly RunEvent[] = [];
  readonly #signals: Signals = {
    relays: new Map(),
    coils: new Map(),
    levels: new Map(),
    analog: new Map(),
    pressures: new Map(),
    rods: new Map(),
    held: new Set(),
    latched: new Set(),
    clock: { ms: 0 },
    byHand: new Map(),
    network: new Map(),
  };
  readonly #fluids: readonly FluidSystem[];
  readonly #electric: ElectricNetwork;
  readonly #running: { part: PlacedPart; readonly electric: ElectricPart }[];
  readonly #wires: { readonly net: Net; readonly index: number; readonly flows: ReturnType<typeof lineFlows> }[];
  readonly #cables: readonly Wire[];
  readonly #grafcet: GrafcetRunner | undefined;
  #circuit: Circuit;

  /** "clockMs" is what the clock of the modules shows at the start */
  constructor(circuit: Circuit, clockMs = wallClock()) {
    this.#circuit = circuit;
    this.#signals.clock.ms = clockMs;
    // a wire with a cross-section has a resistance: its ends are two nets
    const isWire = (l: Line): boolean => l.medium === 'electric' && l.areaMm2 !== undefined;
    const nets = netsOf(circuit, (l) => !isWire(l));
    const parts = (): readonly PlacedPart[] => this.#circuit.parts;
    this.#fluids = [AIR, OIL].map((kind) => new FluidSystem(kind, circuit, nets, this.#signals, parts));
    // 0 V and plus come first
    this.#wires = nets
      .filter((n) => n.medium === 'electric')
      .map((net, i) => ({ net, index: i + 2, flows: net.lines.length > 0 ? lineFlows(net) : () => [] }));
    this.#electric = new ElectricNetwork(this.#wires.length + 2);
    const byKey = new Map(this.#wires.flatMap((n) => n.net.ends.map((e) => [e, n.index] as const)));
    const wired = new Set(this.#wires.filter((n) => n.net.ends.length > 1).flatMap((n) => n.net.ends));
    for (const l of circuit.lines) if (isWire(l)) for (const end of [l.a, l.b]) wired.add(endKey(end));
    const report = (kind: RunEvent['kind'], part: string, amount: number): void => {
      this.#events = [...this.#events, { timeS: this.#time, kind, part, amount }];
    };
    const at = {
      network: this.#electric,
      signals: this.#signals,
      parts,
      netOf: (part: string, port: string): number => byKey.get(portKey(part, port)) ?? 0,
      isWired: (part: string, port: string): boolean => wired.has(portKey(part, port)),
      supply: (): number => this.#circuit.settings.voltageV,
      report: (kind: RunEvent['kind'], part: PlacedPart, amount: number): void => report(kind, part.id, amount),
    };
    this.#cables = circuit.lines
      .filter(isWire)
      .map((l) => new Wire(l, this.#electric, [byKey.get(endKey(l.a)) ?? 0, byKey.get(endKey(l.b)) ?? 0], report));
    this.#patienceS = circuit.parts.some((p) => PROTECTS.test(p.type)) ? PATIENCE_S : 0;
    this.#running = circuit.parts.map((part) => ({ part, electric: makeElectricPart(part, at) }));
    this.#grafcet =
      circuit.grafcet && new GrafcetRunner(circuit.grafcet, this.#signals, (part) => isOperated(part, at));
    this.#solveCurrent(0);
  }

  get short(): Short | undefined {
    return this.#short;
  }

  /** Values of parts can change while the circuit works: pressure, time, throttle. Parts and lines cannot */
  update(circuit: Circuit): void {
    this.#circuit = circuit;
    const byId = new Map(circuit.parts.map((p) => [p.id, p]));
    for (const r of this.#running) r.part = byId.get(r.part.id) ?? r.part;
    for (const f of this.#fluids) f.update(byId);
  }

  /** A button is held with the mouse */
  press(part: string, side: PressSide, down: boolean): void {
    if (down) this.#signals.held.add(pressKey(part, side));
    else this.#signals.held.delete(pressKey(part, side));
  }

  releaseAll(): void {
    this.#signals.held.clear();
  }

  /** A switch stays where it was put until the next click. "others" jump out, as on a lever with three places */
  toggle(part: string, side: PressSide, others: readonly PressSide[] = []): void {
    const key = pressKey(part, side);
    for (const other of others) this.#signals.latched.delete(pressKey(part, other));
    if (!this.#signals.latched.delete(key)) this.#signals.latched.add(key);
  }

  /** What the clock on the modules shows */
  get clockMs(): number {
    return this.#signals.clock.ms;
  }

  setClock(ms: number): void {
    this.#signals.clock.ms = ms;
  }

  /** A number for an analog input that has no wire, 0…1000 */
  setLevel(key: string, level: number): void {
    this.#signals.byHand.set(key, level);
  }

  level(key: string): number {
    return this.#signals.byHand.get(key) ?? 0;
  }

  isLatched(part: string, side: PressSide): boolean {
    return this.#signals.latched.has(pressKey(part, side));
  }

  advance(seconds: number): void {
    this.#late += seconds;
    while (this.#late >= STEP_S && !this.#short) {
      this.#late -= STEP_S;
      this.#time += STEP_S;
      this.#signals.clock.ms += STEP_S * 1000;
      this.#solveCurrent(STEP_S);
      this.#grafcet?.step(STEP_S, this.#circuit.parts);
      for (const f of this.#fluids) f.step(STEP_S);
    }
  }

  #solveCurrent(dt: number): void {
    for (let round = 0; round < SETTLE; round++) {
      const step = round === 0 ? dt : 0;
      for (const r of this.#running) r.electric.before?.(step, r.part);
      const changed = this.#electric.isDirty;
      if (changed || dt === 0) this.#electric.solve(this.#circuit.settings.voltageV);
      for (const r of this.#running) r.electric.after?.(step, r.part);
      if (!changed) break;
    }
    if (dt > 0) for (const c of this.#cables) c.step(dt);
    const isDirect = this.#electric.branches.some((b) => Math.abs(b.current) > SHORT_A);
    const isMains = !isDirect && this.#electric.branches.some((b) => amps(b) > MAINS_SHORT_A);
    this.#shortS = isDirect || isMains ? this.#shortS + dt : 0;
    if (isDirect) this.#short = this.#shortS >= this.#patienceS ? 'direct' : undefined;
    else this.#short = isMains && this.#shortS >= PATIENCE_S ? 'mains' : undefined;
  }

  get timeS(): number {
    return this.#time;
  }

  /** The parts alone, without the lines: quick enough for every moment of a recording */
  states(): Map<string, PartState> {
    const parts = new Map(this.#running.map(({ part, electric }) => [part.id, electric.state?.(part) ?? {}]));
    for (const f of this.#fluids) f.showParts(parts);
    return parts;
  }

  #lineState(net: number, direct: number, re: number, im: number): LineState {
    const [volts, all] = [this.#electric.voltage(net), this.#electric.volts(net, 0)];
    const ac = all > Math.abs(volts) * 1.01 + 1e-6;
    const level = ac ? all : volts;
    const effective = Math.hypot(re, im);
    // the larger current is the one that is shown
    if (effective > Math.abs(direct) + 1e-6) return { level, flow: effective, phase: Math.atan2(im, re), ac: true };
    return { level, flow: direct, ...(ac ? { ac } : {}) };
  }

  frame(): Frame {
    const parts = this.states();
    const lines = new Map<string, LineState>();
    const into: Record<string, number> = {};
    const intoRe: Record<string, number> = {};
    const intoIm: Record<string, number> = {};
    for (const { part, electric } of this.#running) {
      for (const [port, flow] of Object.entries(electric.flows())) into[portKey(part.id, port)] = flow;
      for (const [port, [re, im]] of Object.entries(electric.acFlows())) {
        intoRe[portKey(part.id, port)] = re;
        intoIm[portKey(part.id, port)] = im;
      }
    }
    const add = (into: Record<string, number>, key: string, amount: number): void => {
      into[key] = (into[key] ?? 0) + amount;
    };
    for (const { line, branch, tempC, dropV } of this.#cables) {
      const [a, b] = [endKey(line.a), endKey(line.b)];
      for (const [to, amount] of [
        [into, branch.current],
        [intoRe, branch.iRe],
        [intoIm, branch.iIm],
      ] as const) {
        add(to, a, -amount);
        add(to, b, amount);
      }
      const state = this.#lineState(branch.a, branch.current, branch.iRe, branch.iIm);
      lines.set(line.id, { ...state, tempC, dropV });
    }
    for (const { net, index, flows } of this.#wires) {
      if (net.lines.length === 0) continue;
      const own = flows(into, {});
      const [re, im] = [flows(intoRe, {}), flows(intoIm, {})];
      net.lines.forEach((line, i) => {
        lines.set(line.id, this.#lineState(index, own[i] ?? 0, re[i] ?? 0, im[i] ?? 0));
      });
    }
    for (const f of this.#fluids) f.showLines(lines);
    const chart = this.#grafcet;
    return {
      time: this.#time,
      parts,
      lines,
      short: this.#short,
      events: this.#events,
      ...(chart ? { grafcet: { active: chart.active, seconds: chart.seconds } } : {}),
    };
  }
}
