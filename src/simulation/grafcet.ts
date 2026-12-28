import { solenoidSides } from '../circuit/links.ts';
import type { Grafcet, GrafcetTerm, PlacedPart } from '../circuit/types.ts';
import { pressKey, type Signals } from './types.ts';
import { isReached } from './valve.ts';

/** Names of the solenoids a chart switches. Nothing else can switch them then */
export const switchedCoils = (g: Grafcet | undefined): ReadonlySet<string> =>
  new Set(g?.steps.flatMap((s) => s.actions.map((a) => a.coil)) ?? []);

/** Runs a chart: which step works, when it gives way to the next one, and what is switched on */
export class GrafcetRunner {
  readonly #chart: Grafcet;
  readonly #coils: ReadonlySet<string>;
  readonly #signals: Signals;
  readonly #isOperated: (part: PlacedPart) => boolean;
  /** What "set" has left on */
  readonly #kept = new Set<string>();
  #active = 0;
  #since = 0;

  constructor(chart: Grafcet, signals: Signals, isOperated: (part: PlacedPart) => boolean) {
    this.#chart = chart;
    this.#coils = switchedCoils(chart);
    this.#signals = signals;
    this.#isOperated = isOperated;
    this.#enter(0);
  }

  get active(): number {
    return this.#active;
  }

  get seconds(): number {
    return this.#since;
  }

  #enter(index: number): void {
    this.#active = index;
    this.#since = 0;
    for (const a of this.#chart.steps[index]?.actions ?? []) {
      if (a.mode === 'set') this.#kept.add(a.coil);
      if (a.mode === 'reset') this.#kept.delete(a.coil);
    }
  }

  #isTrue(term: GrafcetTerm, parts: readonly PlacedPart[]): boolean {
    if (term.kind === 'time') return this.#since >= term.seconds;
    if (term.kind === 'rod') {
      const rod = this.#signals.rods.get(term.cylinder);
      return rod !== undefined && isReached(rod.pct, term.out ? 100 : 0) !== (term.not === true);
    }
    const own = parts.filter((p) => p.name === term.name && p.type.startsWith('el.') && !solenoidSides(p).length);
    const isOn =
      own.some((p) => this.#isOperated(p)) ||
      this.#signals.held.has(pressKey(`grafcet:${term.name}`, 'main')) ||
      this.#signals.latched.has(pressKey(`grafcet:${term.name}`, 'main')) ||
      (this.#signals.pressures.get(term.name) ?? false);
    return isOn !== (term.not === true);
  }

  /** One step of the calculation. The solenoids of the chart get their signals here, after the electrical circuit */
  step(dt: number, parts: readonly PlacedPart[]): void {
    this.#since += dt;
    const { steps, back } = this.#chart;
    const { terms, join } = steps[this.#active]?.when ?? { terms: [], join: 'and' };
    const isOver =
      terms.length > 0 &&
      (join === 'and' ? terms.every((t) => this.#isTrue(t, parts)) : terms.some((t) => this.#isTrue(t, parts)));
    if (isOver)
      this.#enter(
        this.#active + 1 < steps.length
          ? this.#active + 1
          : Math.max(
              0,
              steps.findIndex((s) => s.id === back),
            ),
      );
    const now = new Set(steps[this.#active]?.actions.flatMap((a) => (a.mode === 'while' ? [a.coil] : [])));
    for (const coil of this.#coils) {
      const isOn = now.has(coil) || this.#kept.has(coil);
      this.#signals.coils.set(coil, isOn);
      this.#signals.levels.set(coil, isOn ? 1 : 0);
    }
  }
}
