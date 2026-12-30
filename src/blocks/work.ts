import type { ParamId } from './settings.ts';

/* What a block does in one cycle, and what the calculations of several blocks have in common */

/* What every block of a logic module does in one cycle. The small LOGO!-like controllers work the same way */

/** Signals and settings of a block in this cycle */
export interface BlockInput {
  /** Signal at an input, 1 or 0 */
  readonly on: (pin: string) => boolean;
  /** Number at an analog input, 0 without a line */
  readonly num: (pin: string) => number;
  readonly param: (id: ParamId) => number;
  /** Seconds since the last cycle */
  readonly dt: number;
  /** The button of the block is held or stays switched, see SOFTKEY */
  readonly pressed: boolean;
  /** The clock of the module, see simulation/clock.ts */
  readonly clockMs: number;
  /** Eight bits of the shift register this block belongs to */
  readonly bits: boolean[];
  /** Memory VM of the module: numbers with a fraction by their addresses */
  readonly memory: Map<number, number>;
  /** What went wrong in the block MATH that this setting names */
  readonly faultOf: (id: ParamId) => Fault;
}

export interface Fault {
  readonly byZero: boolean;
  readonly tooGreat: boolean;
}

export interface BlockWork {
  /** The signal at the output, or the number */
  readonly step: (i: BlockInput) => boolean | number;
  /** Time or number to show while the block counts */
  readonly reading?: () => number | undefined;
  readonly fault?: () => Fault;
}

// ---- times and edges ---------------------------------------------------------------
/** Times are added up in small steps */
export const ENOUGH = 1e-6;

/** true only in the cycle in which the signal comes */
export const rising = (): ((now: boolean) => boolean) => {
  let before = false;
  return (now) => {
    const isEdge = now && !before;
    before = now;
    return isEdge;
  };
};

/** The light goes off for a moment before the end */
export const isWarning = (left: number, { param }: BlockInput): boolean => {
  const before = param('TW');
  return before > 0 && before < param('T') && left <= before && left > before - param('TWL');
};

// ---- gates -------------------------------------------------------------------------
/** AND, OR and the like: "open" inputs do not come here */
const PINS = ['1', '2', '3', '4', '5', '6', '7', '8'];
export const every = ({ on, param }: BlockInput): boolean => PINS.slice(0, param('pins')).every(on);
export const some = ({ on, param }: BlockInput): boolean => PINS.slice(0, param('pins')).some(on);
export const simple = (step: BlockWork['step']) => (): BlockWork => ({ step });

// ---- numbers -----------------------------------------------------------------------
/** All numbers in a program are whole */
export const [LOWEST, HIGHEST] = [-32_768, 32_767];

export const whole = (v: number): number => Math.min(HIGHEST, Math.max(LOWEST, Math.round(v))) || 0;

export const between = (v: number, least: number, most: number): number => Math.min(most, Math.max(least, v));

/** What stands at an input, turned into the user's own units */
export const scaled = ({ num, param }: BlockInput, pin: string): number => whole(num(pin) * param('A') + param('B'));

/** Two thresholds. When the first one is lower, the output is on between them */
const threshold = (): ((value: number, high: number, low: number) => boolean) => {
  let out = false;
  return (value, high, low) => {
    if (high < low) out = value >= high && value < low;
    else if (value > high) out = true;
    else if (value <= low) out = false;
    return out;
  };
};

/** A block that compares something it measures with "On" and "Off" */
export const comparing = (measured: (i: BlockInput) => number, low: (i: BlockInput) => number) => (): BlockWork => {
  const compare = threshold();
  let seen = 0;
  return {
    step: (i) => {
      seen = measured(i);
      return compare(seen, i.param('on'), low(i));
    },
    reading: () => seen,
  };
};

/** A block that gives a number: the number is what is shown beside it too */
export const giving = (step: (i: BlockInput) => number): BlockWork => {
  let out = 0;
  return {
    step: (i) => {
      out = step(i);
      return out;
    },
    reading: () => out,
  };
};

export const givingNow = (step: (i: BlockInput) => number) => (): BlockWork => giving(step);
