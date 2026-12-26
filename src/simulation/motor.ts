import type { Block } from './electricNetwork.ts';
import type { Complex } from './electricPart.ts';

/*
 * Induction motor: the ordinary equivalent circuit of one phase (stator, magnetizing branch, rotor).
 * Resistances and reactances are shares of rated voltage / rated current and belong to small motors:
 * starting current about six times, starting torque about twice the rated one.
 *
 * Three phases are taken apart into a field that turns forwards and one that turns backwards.
 * So a missing phase, two exchanged phases and a low voltage give the right current and torque by themselves.
 */

const R1 = 0.05;
const X1 = 0.075;
const XM = 1.9;
const R2 = 0.045;
const X2 = 0.08;
/** Slip never becomes 0 exactly, the rotor resistance is divided by it */
const SMALLEST = 1e-4;
/** Time the rated torque needs to bring the rotor to its speed, seconds */
const INERTIA_S = 0.7;
const TURN = (2 * Math.PI) / 3;

const times = ([a, b]: Complex, [c, d]: Complex): Complex => [a * c - b * d, a * d + b * c];
const over = ([a, b]: Complex, [c, d]: Complex): Complex => {
  const size = c * c + d * d;
  return [(a * c + b * d) / size, (b * c - a * d) / size];
};
const square = ([a, b]: Complex): number => a * a + b * b;

interface Slip {
  /** Admittance of one phase */
  readonly y: Complex;
  /** Torque for the voltage 1, a share of rated power / synchronous speed */
  readonly torque: number;
}

const atSlip = (slip: number): Slip => {
  const s = Math.abs(slip) < SMALLEST ? SMALLEST : slip;
  const rotor: Complex = [R2 / s, X2];
  const both = over(times(rotor, [0, XM]), [rotor[0], rotor[1] + XM]);
  const y = over([1, 0], [R1 + both[0], X1 + both[1]]);
  const current = over(times(y, both), rotor);
  return { y, torque: (square(current) * R2) / s };
};

/** Slip at which the motor gives its rated power: the torque is 1 − slip shares lower than the power */
const RATED = (() => {
  let slip = 0.001;
  // rated current goes through the stator
  while (Math.sqrt(square(atSlip(slip).y)) < 1 && slip < 0.2) slip += 0.0005;
  return { slip, torque: atSlip(slip).torque };
})();
export const RATED_SLIP = RATED.slip;

/** Parts of the voltages a, b, c that turn forwards and backwards */
const split = (v: readonly Complex[]): readonly [forward: Complex, backward: Complex] => {
  const part = (sign: number): Complex => {
    let [x, y] = [0, 0];
    v.forEach((u, k) => {
      const [re, im] = times(u, [Math.cos(sign * k * TURN), Math.sin(sign * k * TURN)]);
      x += re / 3;
      y += im / 3;
    });
    return [x, y];
  };
  return [part(1), part(-1)];
};

export class Rotor {
  /** 1 is the synchronous speed forwards, −1 backwards */
  speed = 0;
  #shown = Number.NaN;

  /** One step of time. Torques are shares of the rated torque */
  step(dt: number, driving: number, load: number): void {
    const before = this.speed;
    const brake = Math.max(0.02, load);
    const push = driving - Math.sign(before || driving) * brake;
    // a load only holds, it never turns the motor
    if (before === 0 && Math.abs(driving) <= brake) return;
    const after = before + (push * dt) / INERTIA_S;
    this.speed = before !== 0 && Math.sign(after) !== Math.sign(before) ? 0 : after;
  }

  /** true when the speed has changed so much that the currents are different */
  takesNewSpeed(): boolean {
    const near = Math.abs(this.speed - this.#shown) < (this.speed === 0 ? 1e-9 : 0.0005);
    if (near) return false;
    this.#shown = this.speed;
    return true;
  }
}

/** Torque of three windings with these voltages, a share of the rated torque */
export const torqueOf = (volts: readonly Complex[], ratedV: number, speed: number): number => {
  const [forward, backward] = split(volts);
  const one = ratedV * ratedV;
  return (
    ((square(forward) / one) * atSlip(1 - speed).torque - (square(backward) / one) * atSlip(1 + speed).torque) /
    RATED.torque
  );
};

/** Torque of a motor for one phase with its capacitor: it always turns forwards */
export const singleTorque = (volts: number, ratedV: number, speed: number): number =>
  ((volts / ratedV) ** 2 * atSlip(1 - speed).torque) / RATED.torque;

/** Admittance of one phase at this speed, siemens */
export const singleAdmittance = (ratedV: number, ratedA: number, speed: number): Complex => {
  const base = ratedA / ratedV;
  const { y } = atSlip(1 - speed);
  return [y[0] * base, y[1] * base];
};

/**
 * Writes the admittances of three windings into a block. The first three nets are the beginnings of the windings.
 * With six nets the other three are their ends, with three nets the ends are joined inside.
 */
export const fillWindings = (block: Block, ratedV: number, ratedA: number, speed: number): void => {
  const base = ratedA / ratedV;
  const [forward, backward] = [atSlip(1 - speed).y, atSlip(1 + speed).y];
  const size = block.nets.length;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const angle = (j - i) * TURN;
      const [a, b] = [
        times(forward, [Math.cos(angle), Math.sin(angle)]),
        times(backward, [Math.cos(angle), -Math.sin(angle)]),
      ];
      const [x, y] = [((a[0] + b[0]) * base) / 3, ((a[1] + b[1]) * base) / 3];
      block.re[i * size + j] = x;
      block.im[i * size + j] = y;
      if (size < 6) continue;
      for (const [p, q, sign] of [
        [i + 3, j + 3, 1],
        [i + 3, j, -1],
        [i, j + 3, -1],
      ] as const) {
        block.re[p * size + q] = sign * x;
        block.im[p * size + q] = sign * y;
      }
    }
  }
};
