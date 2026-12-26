import type { Line } from '../circuit/types.ts';
import { USUAL_M, WIRE_AMPS } from '../circuit/wires.ts';
import { amps, type Branch, type ElectricNetwork } from './electricNetwork.ts';
import type { EventKind } from './types.ts';

/* A wire with a cross-section: it has a resistance, loses voltage and gets warm */

/** Copper at 20 °C, Ω·mm²/m, and how much it grows with every degree */
const COPPER = 0.0178;
const PER_DEGREE = 0.0039;
const AIR_C = 30;
/** PVC insulation carries 70 °C for ever and is destroyed at 160 °C in a short circuit: IEC 60364-4-43 */
const ALLOWED_C = 70;
const MELTS_C = 160;
/** The same standard: a short circuit brings copper from 70 to 160 °C when I²t reaches (115 · mm²)² */
const K = 115;

export class Wire {
  readonly line: Line;
  readonly branch: Branch;
  readonly #network: ElectricNetwork;
  readonly #report: (kind: EventKind, line: string, amount: number) => void;
  readonly #areaMm2: number;
  readonly #carriesA: number;
  readonly #slownessS: number;
  tempC = AIR_C;
  #countedC = AIR_C;
  #saidHot = false;
  #isWhole = true;

  constructor(
    line: Line,
    network: ElectricNetwork,
    nets: readonly [number, number],
    report: (kind: EventKind, line: string, amount: number) => void,
  ) {
    this.line = line;
    this.#network = network;
    this.#report = report;
    this.#areaMm2 = line.areaMm2 ?? 1.5;
    this.#carriesA = WIRE_AMPS.get(this.#areaMm2) ?? this.#areaMm2 * 8;
    // the temperature rises by 40° at the current the wire carries for ever; how fast, follows from the short circuit
    this.#slownessS = ((ALLOWED_C - AIR_C) * (K * this.#areaMm2) ** 2) / (this.#carriesA ** 2 * (MELTS_C - ALLOWED_C));
    this.branch = network.join(nets[0], nets[1], this.#conductance());
  }

  #conductance(): number {
    const ohm = (COPPER * (1 + PER_DEGREE * (this.tempC - 20)) * (this.line.lengthM ?? USUAL_M)) / this.#areaMm2;
    return 1 / Math.max(1e-4, ohm);
  }

  step(dt: number): void {
    const now = amps(this.branch);
    const rest = AIR_C + (ALLOWED_C - AIR_C) * (now / this.#carriesA) ** 2;
    this.tempC += ((rest - this.tempC) * dt) / this.#slownessS;
    if (!this.#isWhole) return;
    if (this.tempC >= MELTS_C) {
      this.#isWhole = false;
      this.#network.setG(this.branch, 0);
      this.#report('wireBurnt', this.line.id, now);
      return;
    }
    if (this.tempC > ALLOWED_C + 3 && !this.#saidHot) {
      this.#saidHot = true;
      this.#report('wireHot', this.line.id, now);
    }
    // warm copper has more resistance: counted again every five degrees
    if (Math.abs(this.tempC - this.#countedC) < 5) return;
    this.#countedC = this.tempC;
    this.#network.setG(this.branch, this.#conductance());
  }

  /** Voltage that is lost along the wire */
  get dropV(): number {
    return this.#network.volts(this.branch.a, this.branch.b);
  }
}
