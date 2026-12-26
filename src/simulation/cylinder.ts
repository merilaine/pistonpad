import { findPart } from '../catalog/index.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { transformPoint } from '../geometry.ts';
import { TUBE_L } from './oilNetwork.ts';

/** Space that is left in a chamber when the piston touches the end, millimetres of the stroke */
const DEAD_MM = 6;
/** The rod does not go faster than this at 5 bar without a load, millimetres per second */
const TOP_SPEED = 900;
/** Pressure that is lost on the seals, bar */
const SEAL_BAR = 0.35;
/** Return spring: pressure that holds it at the beginning and at the end of the stroke, bar */
const SPRING_BAR = [0.7, 1.3] as const;
/** Weight of the rod and the tool that bring a cylinder without a spring back, bar: with air, and with thick oil */
const WEIGHT_BAR = 0.8;
const OIL_WEIGHT_BAR = 2.5;
/** Pressure that thick oil takes for every millimetre per second, bar */
const OIL_BRAKE = 0.03;
const CUSHION_PART = 0.12;

/** Percent of the stroke the rod stands at when the simulation starts */
export const startPct = (part: PlacedPart): number => {
  const moves = findPart(part.type)?.moves;
  if (moves?.kind !== 'cylinder') return 0;
  return part.fields.startPct ?? ((0 - moves.from) / (moves.to - moves.from)) * 100;
};

/** Piston, rod and load of a cylinder. Lengths are millimetres, forces newtons */
export class Piston {
  /** Place of the piston, 0 is retracted */
  x: number;
  speed = 0;
  outward = true;
  readonly #return: 'none' | 'spring' | 'springOut' | 'weight';
  readonly #cushioned: boolean;
  readonly #through: boolean;
  /** Oil is as stiff as this, air only as its own pressure */
  readonly #stiffBar: number | undefined;

  constructor(part: PlacedPart, stiffBar?: number) {
    const moves = findPart(part.type)?.moves;
    this.#cushioned = part.type.includes('cushion');
    this.#through = part.type.includes('through');
    this.#return = part.type.includes('spring-in-piston-chamber')
      ? 'springOut'
      : part.type.includes('spring-return')
        ? 'spring'
        : /single-acting|plunger/.test(part.type)
          ? 'weight'
          : 'none';
    this.#stiffBar = stiffBar;
    // the piston starts where the user has put it, or where the symbol shows it
    this.x = (moves?.kind === 'cylinder' ? (part.fields.strokeMm ?? 100) * startPct(part) : 0) / 100;
  }

  static areas(part: PlacedPart, through: boolean): readonly [number, number] {
    const full = (Math.PI / 4) * (part.fields.pistonMm ?? 20) ** 2;
    const rod = Math.min((Math.PI / 4) * (part.fields.rodMm ?? 8) ** 2, full * 0.8);
    return [through ? full - rod : full, full - rod];
  }

  /** Litres in both chambers */
  volumes(part: PlacedPart): readonly [number, number] {
    const [cap, rod] = Piston.areas(part, this.#through);
    const stroke = part.fields.strokeMm ?? 100;
    return [cap * (this.x + DEAD_MM) * 1e-6, rod * (Math.max(0, stroke - this.x) + DEAD_MM) * 1e-6];
  }

  /** Moves the piston with the pressures in both chambers, bar above the atmosphere. "pushN" is what something else adds */
  step(dt: number, part: PlacedPart, capBar: number, rodBar: number, pushN = 0): void {
    const [cap, rod] = Piston.areas(part, this.#through);
    const stroke = Math.max(1, part.fields.strokeMm ?? 100);
    const place = this.x / stroke;
    const load = part.fields.loadKg ?? 0;
    const [weak, strong] = SPRING_BAR;
    const newton = 0.1; // one bar on one square millimetre
    let force = newton * (capBar * cap - rodBar * rod) + pushN;
    if (this.#return === 'spring') force -= newton * cap * (weak + (strong - weak) * place);
    if (this.#return === 'springOut') force += newton * rod * (strong - (strong - weak) * place);
    // a cylinder with one port and no spring stands upright: its rod and the load go down by themselves
    if (this.#return === 'weight') force -= newton * cap * (this.#stiffBar ? OIL_WEIGHT_BAR : WEIGHT_BAR) + load * 9.81;
    // a cylinder that is drawn upright carries its load, one that lies only drags it
    const down = transformPoint({ x: 1, y: 0 }, part.rotation, part.mirrored).y;
    if (this.#return !== 'weight') force += down * load * 9.81;
    const drag = newton * cap * SEAL_BAR + (down === 0 ? load * 9.81 * 0.1 : 0);
    let brake = this.#stiffBar ? newton * cap * OIL_BRAKE : (5 * newton * cap) / TOP_SPEED;
    if (this.#cushioned) {
      const left = this.speed > 0 ? 1 - place : place;
      if (left < CUSHION_PART) brake *= 1 + (this.#stiffBar ? 30 : 7) * (1 - left / CUSHION_PART);
    }
    // what fills a chamber is a stiff spring: a very light rod would shake between two steps
    const [v1, v2] = this.volumes(part).map((v) => v + (this.#stiffBar ? TUBE_L : 0)) as [number, number];
    const [k1, k2] = [this.#stiffBar ?? capBar + 1, this.#stiffBar ?? rodBar + 1];
    const stiffness = newton * 1e-6 * ((k1 * cap * cap) / v1 + (k2 * rod * rod) / v2);
    const mass = Math.max(load + 0.2 + cap * 0.0006, stiffness * dt * dt * 1000 * 0.5);
    const kick = (1000 * dt) / mass;
    if (this.speed === 0 && Math.abs(force) <= drag) return;
    const way = this.speed === 0 ? Math.sign(force) : Math.sign(this.speed);
    let next = (this.speed + kick * (force - way * drag)) / (1 + kick * brake);
    // friction stops the rod, it never pushes it back
    if (this.speed !== 0 && Math.sign(next) !== way) next = 0;
    this.speed = next;
    this.x += next * dt;
    if (next !== 0) this.outward = next > 0;
    if (this.x <= 0 || this.x >= stroke) {
      this.x = Math.min(stroke, Math.max(0, this.x));
      this.speed = 0;
    }
  }
}
