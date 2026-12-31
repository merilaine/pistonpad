/** Number of the net with 0 V and of the net with the supply voltage */
export const ZERO = 0;
export const PLUS = 1;

/** Something the current can go through. Direct and alternating current are counted apart */
export interface Branch {
  readonly a: number;
  readonly b: number;
  /** Siemens for direct current. 0 is open */
  g: number;
  /** Admittance for alternating current of 50 Hz, siemens */
  acG: number;
  acB: number;
  /** Voltage of a source inside the branch, volts: direct, and alternating with its phase */
  emf: number;
  emfRe: number;
  emfIm: number;
  /** Current from a to b, amperes */
  current: number;
  iRe: number;
  iIm: number;
}

/** A motor or a transformer: currents of several nets depend on all their voltages, alternating current only */
export interface Block {
  readonly nets: readonly number[];
  /** Admittances, row by row: current into the block at net i for one volt at net j */
  readonly re: Float64Array;
  readonly im: Float64Array;
  /** Currents into the block at its nets, amperes */
  readonly iRe: Float64Array;
  readonly iIm: Float64Array;
}

/** Nets that are joined by branches, open ones too. Every island is solved apart from the others */
interface Island {
  readonly nets: readonly number[];
  readonly branches: readonly Branch[];
  readonly blocks: readonly Block[];
  dirty: boolean;
}

/** Leak to 0 V: a wire that hangs in the air has 0 V and not "nothing" */
const LEAK = 1e-9;

/**
 * Voltages of nets that are joined by contacts, coils, lamps and motors: nodal analysis.
 * Alternating voltages and currents are complex effective values: how large they are and when they come.
 */
export class ElectricNetwork {
  readonly branches: Branch[] = [];
  readonly #blocks: Block[] = [];
  readonly #dc: Float64Array;
  readonly #re: Float64Array;
  readonly #im: Float64Array;
  readonly #islandOf = new Map<Branch | Block, Island>();
  #islands: readonly Island[] | undefined;
  #supply = Number.NaN;
  #hasAc = false;

  constructor(nets: number) {
    this.#dc = new Float64Array(nets);
    this.#re = new Float64Array(nets);
    this.#im = new Float64Array(nets);
  }

  join(a: number, b: number, g = 0): Branch {
    const branch: Branch = { a, b, g, acG: g, acB: 0, emf: 0, emfRe: 0, emfIm: 0, current: 0, iRe: 0, iIm: 0 };
    this.branches.push(branch);
    return branch;
  }

  block(nets: readonly number[]): Block {
    const n = nets.length;
    const block: Block = {
      nets,
      re: new Float64Array(n * n),
      im: new Float64Array(n * n),
      iRe: new Float64Array(n),
      iIm: new Float64Array(n),
    };
    this.#blocks.push(block);
    return block;
  }

  /** Changes the values of a branch. Its island is counted again only when something is really different */
  set(branch: Branch, values: Partial<Pick<Branch, 'g' | 'acG' | 'acB' | 'emf' | 'emfRe' | 'emfIm'>>): void {
    let changed = false;
    for (const [key, value] of Object.entries(values) as [keyof typeof values, number][]) {
      if (branch[key] === value) continue;
      branch[key] = value;
      changed = true;
    }
    if (values.emfRe) this.#hasAc = true;
    if (changed) this.touch(branch);
  }

  /** The same conductance for both kinds of current */
  setG(branch: Branch, g: number): void {
    if (branch.g === g && branch.acG === g && branch.acB === 0) return;
    branch.g = g;
    branch.acG = g;
    branch.acB = 0;
    this.touch(branch);
  }

  touch(what: Branch | Block): void {
    const island = this.#islandOf.get(what);
    if (island) island.dirty = true;
  }

  get isDirty(): boolean {
    return !this.#islands || this.#islands.some((i) => i.dirty);
  }

  /** Direct voltage of a net against 0 V */
  voltage(net: number): number {
    return this.#dc[net] ?? 0;
  }

  /** Alternating voltage of a net against earth */
  acVoltage(net: number): readonly [re: number, im: number] {
    return [this.#re[net] ?? 0, this.#im[net] ?? 0];
  }

  /** Effective voltage between two nets: both kinds together */
  volts(a: number, b: number): number {
    const dc = this.voltage(a) - this.voltage(b);
    return Math.hypot(dc, this.acVolts(a, b));
  }

  acVolts(a: number, b: number): number {
    return Math.hypot((this.#re[a] ?? 0) - (this.#re[b] ?? 0), (this.#im[a] ?? 0) - (this.#im[b] ?? 0));
  }

  solve(supply: number): void {
    const islands = this.#islands ?? this.#findIslands();
    if (supply !== this.#supply) for (const i of islands) i.dirty = true;
    this.#supply = supply;
    this.#dc[PLUS] = supply;
    for (const island of islands) {
      if (!island.dirty) continue;
      island.dirty = false;
      this.#solveDirect(island);
      if (this.#hasAc) this.#solveAlternating(island);
    }
  }

  #findIslands(): readonly Island[] {
    const parent = Array.from(this.#dc, (_, i) => i);
    const root = (net: number): number => {
      let n = net;
      for (let up = parent[n]; up !== undefined && up !== n; up = parent[n]) n = up;
      return n;
    };
    const join = (nets: readonly number[]): void => {
      const [first, ...rest] = nets.filter((n) => n > PLUS);
      if (first !== undefined) for (const n of rest) parent[root(n)] = root(first);
    };
    for (const b of this.branches) join([b.a, b.b]);
    for (const b of this.#blocks) join(b.nets);
    const nets = new Map<number, number[]>();
    for (let n = 2; n < parent.length; n++) nets.set(root(n), [...(nets.get(root(n)) ?? []), n]);
    const home = (own: readonly number[]): number => root(own.find((n) => n > PLUS) ?? ZERO);
    const islands = [...new Set([...nets.keys(), ZERO])].map((r): Island => {
      const island = {
        nets: nets.get(r) ?? [],
        branches: this.branches.filter((b) => home([b.a, b.b]) === r),
        blocks: this.#blocks.filter((b) => home(b.nets) === r),
        dirty: true,
      };
      for (const b of [...island.branches, ...island.blocks]) this.#islandOf.set(b, island);
      return island;
    });
    this.#islands = islands;
    return islands;
  }

  #solveDirect({ nets, branches }: Island): void {
    const u = this.#dc;
    const n = nets.length;
    const at = new Map(nets.map((net, i) => [net, i]));
    const rows = nets.map((_, i) => {
      const row = new Float64Array(n + 1);
      row[i] = LEAK;
      return row;
    });
    for (const { a, b, g, emf } of branches) {
      if (g <= 0 || a === b) continue;
      for (const [from, to, push] of [
        [a, b, -emf],
        [b, a, emf],
      ] as const) {
        const i = at.get(from);
        const row = i === undefined ? undefined : rows[i];
        if (!row || i === undefined) continue;
        const j = at.get(to);
        row[i] = (row[i] ?? 0) + g;
        if (j !== undefined) row[j] = (row[j] ?? 0) - g;
        row[n] = (row[n] ?? 0) + g * ((j === undefined ? (u[to] ?? 0) : 0) + push);
      }
    }
    // the matrix is symmetric and its diagonal is the largest: no exchange of rows is needed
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
    for (let i = n - 1; i >= 0; i--) {
      const row = rows[i];
      let v = row?.[n] ?? 0;
      for (let j = i + 1; j < n; j++) v -= (row?.[j] ?? 0) * (u[nets[j] ?? 0] ?? 0);
      u[nets[i] ?? 0] = v / (row?.[i] ?? 1);
    }
    for (const b of branches) b.current = b.g > 0 ? b.g * ((u[b.a] ?? 0) - (u[b.b] ?? 0) + b.emf) : 0;
  }

  /** The same with complex numbers. Every row holds the real parts, then the imaginary parts */
  #solveAlternating({ nets, branches, blocks }: Island): void {
    const [re, im] = [this.#re, this.#im];
    const n = nets.length;
    const w = n + 1;
    const at = new Map(nets.map((net, i) => [net, i]));
    const rows = nets.map((_, i) => {
      const row = new Float64Array(2 * w);
      row[i] = LEAK;
      return row;
    });
    const add = (row: Float64Array, j: number, x: number, y: number): void => {
      row[j] = (row[j] ?? 0) + x;
      row[w + j] = (row[w + j] ?? 0) + y;
    };
    for (const b of branches) {
      if ((b.acG === 0 && b.acB === 0) || b.a === b.b) continue;
      // current the source of the branch drives from a to b
      const pushRe = b.acG * b.emfRe - b.acB * b.emfIm;
      const pushIm = b.acG * b.emfIm + b.acB * b.emfRe;
      for (const [from, to, sign] of [
        [b.a, b.b, -1],
        [b.b, b.a, 1],
      ] as const) {
        const i = at.get(from);
        const row = i === undefined ? undefined : rows[i];
        if (!row || i === undefined) continue;
        const j = at.get(to);
        add(row, i, b.acG, b.acB);
        if (j !== undefined) add(row, j, -b.acG, -b.acB);
        add(row, n, sign * pushRe, sign * pushIm);
      }
    }
    for (const block of blocks) {
      const size = block.nets.length;
      block.nets.forEach((net, p) => {
        const row = rows[at.get(net) ?? -1];
        if (!row) return;
        block.nets.forEach((other, q) => {
          const j = at.get(other);
          if (j !== undefined) add(row, j, block.re[p * size + q] ?? 0, block.im[p * size + q] ?? 0);
        });
      });
    }
    for (let i = 0; i < n; i++) {
      const pivot = rows[i];
      if (!pivot) continue;
      const [pr, pi] = [pivot[i] ?? 0, pivot[w + i] ?? 0];
      const size = pr * pr + pi * pi;
      for (let k = i + 1; k < n; k++) {
        const row = rows[k];
        if (!row) continue;
        const [ar, ai] = [row[i] ?? 0, row[w + i] ?? 0];
        if (ar === 0 && ai === 0) continue;
        const [fr, fi] = [(ar * pr + ai * pi) / size, (ai * pr - ar * pi) / size];
        for (let j = i; j < w; j++) {
          const [x, y] = [pivot[j] ?? 0, pivot[w + j] ?? 0];
          if (x === 0 && y === 0) continue;
          row[j] = (row[j] ?? 0) - (fr * x - fi * y);
          row[w + j] = (row[w + j] ?? 0) - (fr * y + fi * x);
        }
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      const row = rows[i];
      if (!row) continue;
      let [x, y] = [row[n] ?? 0, row[w + n] ?? 0];
      for (let j = i + 1; j < n; j++) {
        const [ar, ai] = [row[j] ?? 0, row[w + j] ?? 0];
        const net = nets[j] ?? 0;
        x -= ar * (re[net] ?? 0) - ai * (im[net] ?? 0);
        y -= ar * (im[net] ?? 0) + ai * (re[net] ?? 0);
      }
      const [pr, pi] = [row[i] ?? 1, row[w + i] ?? 0];
      const size = pr * pr + pi * pi;
      const net = nets[i] ?? 0;
      re[net] = (x * pr + y * pi) / size;
      im[net] = (y * pr - x * pi) / size;
    }
    for (const b of branches) {
      const x = (re[b.a] ?? 0) - (re[b.b] ?? 0) + b.emfRe;
      const y = (im[b.a] ?? 0) - (im[b.b] ?? 0) + b.emfIm;
      b.iRe = b.acG * x - b.acB * y;
      b.iIm = b.acG * y + b.acB * x;
    }
    for (const block of blocks) {
      const size = block.nets.length;
      for (let p = 0; p < size; p++) {
        let [x, y] = [0, 0];
        for (let q = 0; q < size; q++) {
          const [ar, ai] = [block.re[p * size + q] ?? 0, block.im[p * size + q] ?? 0];
          const net = block.nets[q] ?? 0;
          x += ar * (re[net] ?? 0) - ai * (im[net] ?? 0);
          y += ar * (im[net] ?? 0) + ai * (re[net] ?? 0);
        }
        block.iRe[p] = x;
        block.iIm[p] = y;
      }
    }
  }
}

/** Effective current of a branch: both kinds together */
export const amps = (b: Branch): number => Math.hypot(b.current, b.iRe, b.iIm);
