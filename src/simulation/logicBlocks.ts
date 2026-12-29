import type { BlockType, ParamId } from '../catalog/blocks.ts';
import { ANALOG_WORKS } from './analogBlocks.ts';
import { CLOCK_WORKS } from './clockBlocks.ts';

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
  /** The clock of the module, see clockBlocks.ts */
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

/** Times are added up in small steps */
const ENOUGH = 1e-6;
const HIGHEST = 999_999;

/** true only in the cycle in which the signal comes */
const rising = (): ((now: boolean) => boolean) => {
  let before = false;
  return (now) => {
    const isEdge = now && !before;
    before = now;
    return isEdge;
  };
};

const onDelay = (): BlockWork => {
  let [waited, was, out] = [0, false, false];
  return {
    step: ({ on, param, dt }) => {
      const trg = on('Trg');
      waited = trg && was ? waited + dt : 0;
      was = trg;
      out = trg && waited >= param('T') - ENOUGH;
      return out;
    },
    reading: () => (was && !out ? waited : undefined),
  };
};

const offDelay = (): BlockWork => {
  const starts = rising();
  let [waited, out, runs] = [0, false, false];
  return {
    step: ({ on, param, dt }) => {
      const trg = on('Trg');
      if (starts(trg)) out = true;
      runs = out && !trg;
      waited = runs ? waited + dt : 0;
      if (on('R') || (runs && waited >= param('T') - ENOUGH)) out = false;
      return out;
    },
    reading: () => (runs && out ? waited : undefined),
  };
};

const onOffDelay = (): BlockWork => {
  let [waited, out] = [0, false];
  return {
    step: ({ on, param, dt }) => {
      const trg = on('Trg');
      waited = trg === out ? 0 : waited + dt;
      if (trg !== out && waited - dt >= param(trg ? 'TH' : 'TL') - ENOUGH) {
        out = trg;
        waited = 0;
      }
      return out;
    },
    reading: () => (waited > 0 ? waited : undefined),
  };
};

const rememberingDelay = (): BlockWork => {
  const starts = rising();
  let [waited, runs, out] = [0, false, false];
  return {
    step: ({ on, param, dt }) => {
      if (runs) waited += dt;
      // another signal does not change the time that runs
      if (starts(on('Trg')) && !out && !runs) [runs, waited] = [true, 0];
      if (on('R')) [runs, out] = [false, false];
      if (runs && waited >= param('T') - ENOUGH) [runs, out] = [false, true];
      return out;
    },
    reading: () => (runs ? waited : undefined),
  };
};

const pulse = (): BlockWork => {
  let [waited, was, out] = [0, false, false];
  return {
    step: ({ on, param, dt }) => {
      const trg = on('Trg');
      waited = trg && was ? waited + dt : 0;
      was = trg;
      out = trg && waited < param('T') - ENOUGH;
      return out;
    },
    reading: () => (out ? waited : undefined),
  };
};

const edgePulses = (): BlockWork => {
  const starts = rising();
  let [passed, runs] = [0, false];
  return {
    step: ({ on, param, dt }) => {
      const [high, low, count] = [param('TH'), param('TL'), param('N')];
      const length = high + low;
      if (runs) passed += dt;
      if (starts(on('Trg'))) [runs, passed] = [true, 0];
      if (on('R') || passed >= length * count - ENOUGH) runs = false;
      return runs && (passed + ENOUGH) % length >= low;
    },
    reading: () => (runs ? passed : undefined),
  };
};

const generator = (): BlockWork => {
  let [passed, was] = [0, false];
  return {
    step: ({ on, param, dt }) => {
      const length = param('TH') + param('TL');
      const en = on('En');
      passed = en && was ? passed + dt : 0;
      was = en;
      if (!en || length <= 0) return false;
      return (passed + ENOUGH) % length < param('TH') !== on('INV');
    },
  };
};

const random = (): BlockWork => {
  let [left, out, aim] = [0, false, false];
  return {
    step: ({ on, param, dt }) => {
      const en = on('En');
      if (en !== aim) [aim, left] = [en, Math.random() * param(en ? 'TH' : 'TL')];
      else left -= dt;
      if (left <= ENOUGH) out = aim;
      return out;
    },
    reading: () => (out !== aim ? Math.max(0, left) : undefined),
  };
};

/** The light goes off for a moment before the end */
const isWarning = (left: number, { param }: BlockInput): boolean => {
  const before = param('TW');
  return before > 0 && before < param('T') && left <= before && left > before - param('TWL');
};

const stairway = (): BlockWork => {
  const starts = rising();
  let [passed, runs] = [0, false];
  return {
    step: (i) => {
      const trg = i.on('Trg');
      if (starts(trg)) runs = true;
      passed = trg || !runs ? 0 : passed + i.dt;
      const left = i.param('T') - passed;
      if (left <= ENOUGH) runs = false;
      return runs && !isWarning(left, i);
    },
    reading: () => (runs && passed > 0 ? passed : undefined),
  };
};

const multiple = (): BlockWork => {
  const starts = rising();
  let [held, passed] = [0, 0];
  let mode: 'off' | 'held' | 'runs' | 'stays' = 'off';
  return {
    step: (i) => {
      const trg = i.on('Trg');
      if (starts(trg)) [mode, held, passed] = [mode === 'off' ? 'held' : 'off', 0, 0];
      else if (mode === 'held') {
        held += i.dt;
        if (held >= i.param('TL') - ENOUGH) mode = 'stays';
        else if (!trg) mode = 'runs';
      } else if (mode === 'runs') {
        passed += i.dt;
        if (passed >= i.param('T') - ENOUGH) mode = 'off';
      }
      if (i.on('R')) mode = 'off';
      return mode !== 'off' && !(mode === 'runs' && isWarning(i.param('T') - passed, i));
    },
    reading: () => (mode === 'runs' ? passed : undefined),
  };
};

/** Seconds in the unit a stopwatch gives its time in */
const UNITS_S = [0.01, 1, 60, 3600];

const stopwatch = (): BlockWork => {
  let [passed, shown] = [0, 0];
  return {
    step: ({ on, param, dt }) => {
      if (on('En')) passed += dt;
      if (on('R')) passed = 0;
      if (!on('Lap') || on('R')) shown = passed;
      return Math.min(32_767, Math.floor(shown / (UNITS_S[param('way')] ?? 1) + ENOUGH));
    },
    reading: () => shown,
  };
};

const counter = (): BlockWork => {
  const counts = rising();
  let count: number | undefined;
  let out = false;
  return {
    step: ({ on, param }) => {
      const [high, low] = [param('on'), param('off')];
      count ??= param('start');
      if (counts(on('Cnt'))) count = Math.min(HIGHEST, Math.max(0, count + (on('Dir') ? -1 : 1)));
      if (on('R')) {
        // the output stays off as long as R is there, also when the start value is high enough
        [count, out] = [param('start'), false];
        return false;
      }
      if (high < low) out = count >= high && count < low;
      else if (count >= high) out = true;
      else if (count < low) out = false;
      return out;
    },
    reading: () => count ?? 0,
  };
};

const hours = (): BlockWork => {
  let [used, out] = [0, false];
  return {
    step: ({ on, param, dt }) => {
      if (on('R') || on('Ral')) used = 0;
      else if (on('En')) used += dt;
      if (used >= param('T') - ENOUGH) out = true;
      if (used === 0 || (param('way') === 1 && !on('En'))) out = false;
      return out;
    },
    reading: () => used,
  };
};

const frequency = (): BlockWork => {
  const counts = rising();
  let [passed, count, last, out] = [0, 0, 0, false];
  return {
    step: ({ on, param, dt }) => {
      passed += dt;
      if (counts(on('Fre'))) count++;
      if (passed >= param('T') - ENOUGH) {
        [last, count, passed] = [count, 0, 0];
        const [high, low] = [param('on'), param('off')];
        if (high < low) out = last >= high && last < low;
        else if (last > high) out = true;
        else if (last <= low) out = false;
      }
      return out;
    },
    reading: () => last,
  };
};

const latch = (): BlockWork => {
  let out = false;
  return {
    step: ({ on }) => {
      if (on('S')) out = true;
      if (on('R')) out = false;
      return out;
    },
  };
};

const toggle = (): BlockWork => {
  const presses = rising();
  let out = false;
  return {
    step: ({ on, param }) => {
      const [s, r] = [on('S'), on('R')];
      const isEdge = presses(on('Trg'));
      if (s || r) out = s && (!r || param('way') === 1);
      else if (isEdge) out = !out;
      return out;
    },
  };
};

const shift = (): BlockWork => {
  const moves = rising();
  const clears = rising();
  return {
    step: ({ on, param, bits }) => {
      if (moves(on('Trg'))) {
        if (on('Dir')) bits.push(on('In'));
        else bits.unshift(on('In'));
        if (on('Dir')) bits.shift();
        else bits.pop();
      }
      if (clears(on('R'))) bits.fill(false);
      return bits[param('bit') - 1] ?? false;
    },
  };
};

/** A switch stays, a button gives a pulse of one cycle. Without a signal at En nothing comes out */
const softkey = (): BlockWork => {
  const presses = rising();
  return {
    step: ({ on, param, pressed }) => {
      const isEdge = presses(pressed);
      return on('En') && (param('way') === 1 ? pressed !== (param('start') === 1) : isEdge);
    },
  };
};

/** While En is 1 the text is shown. With a confirmation it waits for a click, which counts only when En is 0 again */
const message = (): BlockWork => {
  let isShown = false;
  return {
    step: ({ on, param, pressed }) => {
      if (on('En')) isShown = true;
      else if (param('ack') === 0 || pressed) isShown = false;
      return isShown;
    },
  };
};

/** AND, OR and the like: "open" inputs do not come here */
const PINS = ['1', '2', '3', '4', '5', '6', '7', '8'];
const every = ({ on, param }: BlockInput): boolean => PINS.slice(0, param('pins')).every(on);
const some = ({ on, param }: BlockInput): boolean => PINS.slice(0, param('pins')).some(on);
const simple = (step: BlockWork['step']) => (): BlockWork => ({ step });

const andEdge = (): BlockWork => {
  const comes = rising();
  return { step: (i) => comes(every(i)) };
};
const nandEdge = (): BlockWork => {
  let before = false;
  return {
    step: (i) => {
      const now = every(i);
      const goes = before && !now;
      before = now;
      return goes;
    },
  };
};

/** Terminals, flags and buttons get their signal from the runner itself */
export const WORKS: Readonly<Partial<Record<BlockType, () => BlockWork>>> = {
  AND: simple(every),
  AND_EDGE: andEdge,
  NAND: simple((i) => !every(i)),
  NAND_EDGE: nandEdge,
  OR: simple(some),
  NOR: simple((i) => !some(i)),
  XOR: simple(({ on }) => on('1') !== on('2')),
  NOT: simple(({ on }) => !on('1')),
  TON: onDelay,
  TOF: offDelay,
  TONOF: onOffDelay,
  TONR: rememberingDelay,
  WIPE: pulse,
  TP: edgePulses,
  CLK: generator,
  RANDOM: random,
  STAIR: stairway,
  MULTI: multiple,
  STOPW: stopwatch,
  CTUD: counter,
  HOURS: hours,
  FREQ: frequency,
  RS: latch,
  TOGGLE: toggle,
  SHIFT: shift,
  SOFTKEY: softkey,
  TEXT: message,
  OTHER: simple(({ pressed }) => pressed),
  ...CLOCK_WORKS,
  ...ANALOG_WORKS,
};
