import { type FluidNetwork, type Opening, OUTSIDE } from './fluidNetwork.ts';

/** Absolute pressure of the air around, bar */
export const ATMOSPHERE = 1.013;
/** Critical pressure ratio of ISO 6358 */
const CRITICAL = 0.3;
/** Above this ratio the flow is counted as proportional to the difference: the curve is vertical at 1 */
const LINEAR_FROM = 0.98;
/** Air in a tube with its fittings, litres */
const TUBE_L = 0.006;

const curve = (ratio: number): number =>
  ratio <= CRITICAL ? 1 : Math.sqrt(Math.max(0, 1 - ((ratio - CRITICAL) / (1 - CRITICAL)) ** 2));
const LINEAR = curve(LINEAR_FROM) / (1 - LINEAR_FROM);

/** Flow through an opening for every bar of difference, litres per second at 1 bar */
const conductance = (c: number, p1: number, p2: number): number => {
  const high = Math.max(p1, p2);
  const low = Math.min(p1, p2);
  const ratio = low / high;
  if (ratio >= LINEAR_FROM) return c * LINEAR;
  return (c * high * curve(ratio)) / (high - low);
};

/**
 * Pressures of air in nets that are joined by openings. Air has a constant temperature,
 * flow follows ISO 6358. Each step is solved implicitly, so small volumes cannot make it unstable.
 */
export class AirNetwork implements FluidNetwork {
  readonly openings: Opening[] = [];
  readonly #pressure: Float64Array;
  readonly #mass: Float64Array;
  readonly #volume: Float64Array;
  /** How many parts keep the pressure of a net, 0 when nobody does */
  readonly #keepers: Uint8Array;

  constructor(nets: number) {
    this.#pressure = new Float64Array(nets).fill(ATMOSPHERE);
    this.#volume = new Float64Array(nets).fill(TUBE_L);
    this.#mass = this.#pressure.map((p) => p * TUBE_L);
    this.#keepers = new Uint8Array(nets);
    this.#keepers[OUTSIDE] = 1;
  }

  open(a: number, b: number, c = 0): Opening {
    const opening: Opening = { a, b, c, flow: 0 };
    this.openings.push(opening);
    return opening;
  }

  gauge(net: number): number {
    return (this.#pressure[net] ?? ATMOSPHERE) - ATMOSPHERE;
  }

  keep(net: number): void {
    this.#keepers[net] = (this.#keepers[net] ?? 0) + 1;
  }

  hold(net: number, gaugeBar: number): void {
    this.#pressure[net] = gaugeBar + ATMOSPHERE;
  }

  supplied(net: number): number {
    let sum = 0;
    for (const o of this.openings) sum += o.a === net ? o.flow : o.b === net ? -o.flow : 0;
    return sum / Math.max(1, this.#keepers[net] ?? 1);
  }

  /** The volume of the chamber changes at the same time, that is all air needs */
  push(): void {}

  /** A piston moved or a reservoir is joined: the same air fills another volume */
  setVolume(net: number, extraLitres: number): void {
    this.#volume[net] = TUBE_L + extraLitres;
  }

  /** Air that is in the net from the start, when a chamber is joined to it */
  fill(net: number): void {
    this.#mass[net] = (this.#pressure[net] ?? ATMOSPHERE) * (this.#volume[net] ?? TUBE_L);
  }

  step(dt: number): void {
    const p = this.#pressure;
    const n = p.length;
    for (let i = 0; i < n; i++) if (!this.#keepers[i]) p[i] = (this.#mass[i] ?? 0) / (this.#volume[i] ?? TUBE_L);
    const working = this.openings.filter((o) => {
      o.flow = 0;
      return o.c > 0 && o.a !== o.b;
    });
    const links: { to: number; k: number }[][] = Array.from({ length: n }, () => []);
    const factor = working.map((o) => conductance(o.c, p[o.a] ?? 0, p[o.b] ?? 0));
    working.forEach((o, i) => {
      const k = factor[i] ?? 0;
      links[o.a]?.push({ to: o.b, k });
      links[o.b]?.push({ to: o.a, k });
    });
    for (let round = 0; round < 80; round++) {
      let change = 0;
      for (let i = 0; i < n; i++) {
        const own = links[i];
        if (this.#keepers[i] || !own || own.length === 0) continue;
        let top = this.#mass[i] ?? 0;
        let bottom = this.#volume[i] ?? TUBE_L;
        for (const { to, k } of own) {
          top += dt * k * (p[to] ?? 0);
          bottom += dt * k;
        }
        const next = top / bottom;
        change = Math.max(change, Math.abs(next - (p[i] ?? 0)));
        p[i] = next;
      }
      if (change < 1e-6) break;
    }
    working.forEach((o, i) => {
      o.flow = (factor[i] ?? 0) * ((p[o.a] ?? 0) - (p[o.b] ?? 0));
    });
    for (let i = 0; i < n; i++) if (!this.#keepers[i]) this.#mass[i] = (p[i] ?? 0) * (this.#volume[i] ?? TUBE_L);
  }
}
