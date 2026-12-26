import { type FluidNetwork, type Opening, OUTSIDE } from './fluidNetwork.ts';

/** Oil with a little air in it and hoses that give way: so much pressure would press it to nothing, bar */
export const STIFFNESS_BAR = 6000;
/** Oil in a tube with its fittings, litres */
export const TUBE_L = 0.03;
/** Below this difference the flow is counted as even, bar: the root is vertical at 0 */
export const EVEN_BELOW = 0.4;
/** The oil column breaks when it is pulled harder */
const LOWEST = -0.95;
/** Check valves can open and close each other inside one step: so many times at most */
const ROUNDS = 6;

/** "held": the opening is throttled by the pressure behind it */
type Mode = 'open' | 'closed' | 'held';

/**
 * Pressures of oil in nets that are joined by openings. Oil is almost stiff, so all pressures
 * of a step are found together. Flow through an opening grows with the root of the pressure difference.
 */
export class OilNetwork implements FluidNetwork {
  readonly openings: Opening[] = [];
  readonly #pressure: Float64Array;
  readonly #volume: Float64Array;
  readonly #pushed: Float64Array;
  readonly #balance: Float64Array;
  readonly #keepers: Uint8Array;

  constructor(nets: number) {
    this.#pressure = new Float64Array(nets);
    this.#volume = new Float64Array(nets).fill(TUBE_L);
    this.#pushed = new Float64Array(nets);
    this.#balance = new Float64Array(nets);
    this.#keepers = new Uint8Array(nets);
    this.#keepers[OUTSIDE] = 1;
  }

  open(a: number, b: number, c = 0): Opening {
    const opening: Opening = { a, b, c, flow: 0 };
    this.openings.push(opening);
    return opening;
  }

  gauge(net: number): number {
    return this.#pressure[net] ?? 0;
  }

  keep(net: number): void {
    this.#keepers[net] = (this.#keepers[net] ?? 0) + 1;
  }

  hold(net: number, gaugeBar: number): void {
    this.#pressure[net] = gaugeBar;
  }

  supplied(net: number): number {
    return (this.#balance[net] ?? 0) / Math.max(1, this.#keepers[net] ?? 1);
  }

  push(net: number, litres: number): void {
    this.#pushed[net] = (this.#pushed[net] ?? 0) + litres;
  }

  setVolume(net: number, litres: number): void {
    this.#volume[net] = TUBE_L + litres;
  }

  fill(net: number): void {
    if (!this.#keepers[net]) this.#pressure[net] = 0;
  }

  step(dt: number): void {
    const p = this.#pressure;
    const old = p.slice();
    const working = this.openings.filter((o) => {
      o.flow = 0;
      return o.c > 0 && o.a !== o.b;
    });
    /** Difference that drives an opening */
    const drive = (o: Opening): number =>
      Math.min(p[o.a] ?? 0, o.ceiling ?? Number.POSITIVE_INFINITY) - (p[o.b] ?? 0) - (o.rise ?? 0);
    const modeOf = (o: Opening): Mode => {
      if (o.ceiling !== undefined) {
        if ((p[o.b] ?? 0) >= o.ceiling) return 'closed';
        return (p[o.a] ?? 0) > o.ceiling ? 'held' : 'open';
      }
      return o.oneWay && drive(o) <= 0 ? 'closed' : 'open';
    };
    let modes = working.map(modeOf);
    let factor: number[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      factor = working.map((o, i) =>
        modes[i] === 'closed' ? 0 : o.even ? o.c : o.c / Math.sqrt(Math.abs(drive(o)) + EVEN_BELOW),
      );
      const change = this.#solve(dt, old, working, factor, modes);
      const next = working.map(modeOf);
      const switched = next.some((m, i) => m !== modes[i]);
      modes = next;
      if (!switched && change < 0.02) break;
    }
    working.forEach((o, i) => {
      o.flow = (factor[i] ?? 0) * drive(o);
      if ((o.oneWay || o.ceiling !== undefined) && modes[i] === 'closed') o.flow = 0;
    });
    this.#balance.fill(0);
    for (const o of working) {
      this.#balance[o.a] = (this.#balance[o.a] ?? 0) + o.flow;
      this.#balance[o.b] = (this.#balance[o.b] ?? 0) - o.flow;
    }
    this.#pushed.forEach((v, i) => {
      this.#balance[i] = (this.#balance[i] ?? 0) - v / dt;
    });
    this.#pushed.fill(0);
  }

  /** One system of equations for all nets nobody keeps. Returns the largest change of a pressure */
  #solve(
    dt: number,
    old: Float64Array,
    working: readonly Opening[],
    factor: readonly number[],
    modes: readonly Mode[],
  ): number {
    const p = this.#pressure;
    const place = new Int32Array(p.length).fill(-1);
    const nets: number[] = [];
    for (let i = 0; i < p.length; i++) {
      if (this.#keepers[i]) continue;
      place[i] = nets.length;
      nets.push(i);
    }
    const n = nets.length;
    const rows = nets.map((net, i) => {
      const row = new Float64Array(n + 1);
      const give = (this.#volume[net] ?? TUBE_L) / STIFFNESS_BAR;
      row[i] = give;
      row[n] = give * (old[net] ?? 0) + (this.#pushed[net] ?? 0);
      return row;
    });
    working.forEach((o, k) => {
      const f = (factor[k] ?? 0) * dt;
      if (f === 0) return;
      if (modes[k] === 'held') {
        // the flow depends only on the pressure behind the valve: f · (ceiling − p of b)
        const [i, j] = [place[o.a] ?? -1, place[o.b] ?? -1];
        const [before, behind] = [rows[i], rows[j]];
        const wall = f * (o.ceiling ?? 0);
        if (behind) {
          behind[j] = (behind[j] ?? 0) + f;
          behind[n] = (behind[n] ?? 0) + wall;
        }
        if (before) {
          if (j >= 0) before[j] = (before[j] ?? 0) - f;
          else before[n] = (before[n] ?? 0) + f * (p[o.b] ?? 0);
          before[n] = (before[n] ?? 0) - wall;
        }
        return;
      }
      const rise = o.rise ?? 0;
      for (const [from, to, sign] of [
        [o.a, o.b, 1],
        [o.b, o.a, -1],
      ] as const) {
        const i = place[from] ?? -1;
        const row = rows[i];
        if (!row) continue;
        const j = place[to] ?? -1;
        row[i] = (row[i] ?? 0) + f;
        if (j >= 0) row[j] = (row[j] ?? 0) - f;
        else row[n] = (row[n] ?? 0) + f * (p[to] ?? 0);
        row[n] = (row[n] ?? 0) + sign * f * rise;
      }
    });
    for (let i = 0; i < n; i++) {
      const pivot = rows[i];
      const d = pivot?.[i] ?? 1;
      for (let k = i + 1; k < n; k++) {
        const row = rows[k];
        const f = (row?.[i] ?? 0) / d;
        if (!row || !pivot || f === 0) continue;
        for (let j = i; j <= n; j++) row[j] = (row[j] ?? 0) - f * (pivot[j] ?? 0);
      }
    }
    let change = 0;
    for (let i = n - 1; i >= 0; i--) {
      const row = rows[i];
      const net = nets[i] ?? 0;
      let v = row?.[n] ?? 0;
      for (let j = i + 1; j < n; j++) v -= (row?.[j] ?? 0) * (p[nets[j] ?? 0] ?? 0);
      v = Math.max(LOWEST, v / (row?.[i] ?? 1));
      change = Math.max(change, Math.abs(v - (p[net] ?? 0)));
      p[net] = v;
    }
    return change;
  }
}
