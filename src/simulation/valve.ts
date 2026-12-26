import { type Actuator, DETENTS, MANUAL, type ValveSpec } from '../catalog/types.ts';
import { restPosition } from '../catalog/valve.ts';
import type { Side } from '../circuit/links.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { pressKey, type Signals } from './types.ts';

/** A valve needs this long from one position to the next, seconds */
const SWITCH_S = 0.09;
/** Pressure that moves a pilot-operated valve, bar, and the pressure at which it lets go */
const PILOT_ON = 1.8;
const PILOT_OFF = 1;
const AMPLIFIER_ON = 0.1;
/** The spool of a proportional valve covers its ports so far around the middle */
const OVERLAP = 0.03;
/** How near the rod has to be to a limit switch, percent of the stroke */
export const REACH_PCT = 2.5;

const SPRINGS: readonly Actuator[] = ['spr', 'sprs', 'air'];

/** Two positions, one button and nothing on the other side: the spring was forgotten. The valve goes back all the same */
export const lacksSpring = (spec: ValveSpec): boolean =>
  spec.cells.length === 2 &&
  spec.left.length > 0 !== spec.right.length > 0 &&
  ![...spec.left, ...spec.right].some((k) => DETENTS.includes(k) || SPRINGS.includes(k));

/** true when the rod stands at the place of a sensor */
export const isReached = (pct: number, place: number): boolean => Math.abs(pct - place) <= REACH_PCT;

export interface ValveInputs {
  readonly signals: Signals;
  /** Id of the cylinder whose rod operates the valve */
  readonly cylinder: string | undefined;
  /** Pressure at a pilot port, bar */
  readonly pilot: (port: string) => number;
}

/** Which side of a valve is operated and where its body stands */
export class ValveMover {
  left = false;
  right = false;
  /** What operates it now: "left/sol right/push" */
  by = '';
  readonly #active = new Set<string>();
  /** Position at the ports, a fraction while the body moves */
  slide: number;
  #target: number;
  readonly #last: number;
  #before = { left: false, right: false };
  readonly #waiting = { left: 0, right: 0 };
  readonly #piloted = { left: false, right: false };
  readonly #spec: ValveSpec;

  constructor(spec: ValveSpec) {
    this.#spec = spec;
    this.#last = spec.cells.length - 1;
    this.slide = restPosition(spec);
    this.#target = this.slide;
  }

  /** Position whose passages are open now. A proportional valve opens as soon as it leaves the middle */
  get cell(): number {
    if (!this.#spec.proportional) return Math.round(this.slide);
    return this.slide < 1 - OVERLAP ? 0 : this.slide > 1 + OVERLAP ? 2 : 1;
  }

  /** How far a proportional valve is open, 0…1 */
  get share(): number {
    return this.cell === 1 ? 1 : (Math.abs(this.slide - 1) - OVERLAP) / (1 - OVERLAP);
  }

  step(dt: number, part: PlacedPart, inputs: ValveInputs): void {
    this.#active.clear();
    this.left = this.#operated('left', dt, part, inputs);
    this.right = this.#operated('right', dt, part, inputs);
    this.by = [...this.#active].join(' ');
    const last = this.#last;
    const springs = (side: Side): boolean => this.#spec[side].some((k) => SPRINGS.includes(k));
    const isSprung = springs('left') || springs('right');
    if (last > 2 && !isSprung) {
      // four positions without a spring: every new signal moves the valve on by one
      if (this.left && !this.#before.left) this.#target = Math.max(0, this.#target - 1);
      if (this.right && !this.#before.right) this.#target = Math.min(last, this.#target + 1);
    } else if (this.left && !this.right) this.#target = 0;
    else if (this.right && !this.left) this.#target = last;
    else if (!this.left && !this.right) {
      // nothing pushes: springs put the body back, without springs it stays
      if (last >= 2) {
        if (isSprung) this.#target = restPosition(this.#spec);
      } else if (springs('right') !== springs('left')) this.#target = springs('right') ? 1 : 0;
      else if (lacksSpring(this.#spec)) this.#target = this.#spec.left.length > 0 ? 1 : 0;
    }
    this.#before = { left: this.left, right: this.right };
    if (this.#spec.proportional)
      this.#target = 1 + this.#pull('right', part, inputs) - this.#pull('left', part, inputs);
    const way = this.#target - this.slide;
    const step = dt / SWITCH_S;
    this.slide = Math.abs(way) <= step ? this.#target : this.slide + Math.sign(way) * step;
  }

  /** A proportional solenoid moves the spool as far as its voltage says, the mouse to the end */
  #pull(side: Side, part: PlacedPart, { signals }: ValveInputs): number {
    const key = pressKey(part.id, side);
    if (signals.held.has(key) || signals.latched.has(key)) return 1;
    return Math.min(1, signals.levels.get(part.coils?.[side] ?? '') ?? 0);
  }

  #operated(side: Side, dt: number, part: PlacedPart, { signals, cylinder, pilot }: ValveInputs): boolean {
    const kinds = this.#spec[side];
    const key = pressKey(part.id, side);
    /** The mouse presses the button of this side, or whatever there is when it has no button */
    const byHand = signals.held.has(key) || signals.latched.has(key);
    const buttons = kinds.filter((k) => (MANUAL as readonly Actuator[]).includes(k));
    if (byHand) for (const k of buttons.length > 0 ? buttons : kinds) this.#active.add(`${side}/${k}`);
    let on = byHand;
    const work = (kind: Actuator): void => {
      on = true;
      this.#active.add(`${side}/${kind}`);
    };
    const rod = cylinder === undefined ? undefined : signals.rods.get(cylinder);
    const place = part.fields.positionPct;
    for (const kind of kinds) {
      switch (kind) {
        case 'sol':
        case 'prop': {
          const name = part.coils?.[side];
          // with a separate pilot supply the solenoid only opens the way for its air
          const fed = !this.#spec.externalPilot || pilot(side === 'left' ? 'XL' : 'XR') > PILOT_ON;
          const isOn =
            kind === 'prop' ? (signals.levels.get(name ?? '') ?? 0) > OVERLAP : signals.coils.get(name ?? '');
          if (name && isOn && fed) work(kind);
          break;
        }
        case 'pil': {
          const p = pilot(side === 'left' ? 'L' : 'R');
          const need = kinds.includes('amp') ? AMPLIFIER_ON : PILOT_ON;
          const pushed = this.#piloted[side] ? p > (need * PILOT_OFF) / PILOT_ON : p > need;
          this.#piloted[side] = pushed;
          this.#waiting[side] = pushed ? this.#waiting[side] + dt : 0;
          if (pushed && (!kinds.includes('thr') || this.#waiting[side] >= (part.fields.delayS ?? 0))) work(kind);
          break;
        }
        case 'plu':
        case 'rol':
        case 'mag':
          if (rod && place !== undefined && isReached(rod.pct, place)) work(kind);
          break;
        case 'idl':
          // the lever folds when the rod comes back
          if (rod?.outward && place !== undefined && isReached(rod.pct, place)) work(kind);
          break;
        case 'idr':
          // the same the other way round
          if (rod && !rod.outward && place !== undefined && isReached(rod.pct, place)) work(kind);
          break;
      }
    }
    return on;
  }
}
