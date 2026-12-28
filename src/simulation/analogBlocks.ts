import type { BlockType } from '../catalog/blocks.ts';
import type { BlockInput, BlockWork } from './logicBlocks.ts';

/* Blocks of a logic module that work with numbers, after the LOGO! System Manual. All numbers in a program are whole */

const ENOUGH = 1e-6;
const [LOWEST, HIGHEST] = [-32_768, 32_767];
const whole = (v: number): number => Math.min(HIGHEST, Math.max(LOWEST, Math.round(v))) || 0;
const between = (v: number, least: number, most: number): number => Math.min(most, Math.max(least, v));

/** What stands at an input, turned into the user's own units */
const scaled = ({ num, param }: BlockInput, pin: string): number => whole(num(pin) * param('A') + param('B'));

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
const comparing = (measured: (i: BlockInput) => number, low: (i: BlockInput) => number) => (): BlockWork => {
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

const watchdog = (): BlockWork => {
  let kept: number | undefined;
  let seen = 0;
  return {
    step: (i) => {
      seen = scaled(i, 'Ax');
      if (!i.on('En')) {
        kept = undefined;
        return false;
      }
      kept ??= seen;
      return seen > kept + i.param('above') || seen < kept - i.param('below');
    },
    reading: () => seen,
  };
};

/** A block that gives a number: the number is what is shown beside it too */
const giving = (step: (i: BlockInput) => number): BlockWork => {
  let out = 0;
  return {
    step: (i) => {
      out = step(i);
      return out;
    },
    reading: () => out,
  };
};

// ---- counting ----------------------------------------------------------------------
const SIGNS: readonly ((a: number, b: number) => number)[] = [
  (a, b) => a + b,
  (a, b) => a - b,
  (a, b) => a * b,
  (a, b) => a / b,
];
type Op = (a: number, b: number) => number;
/** Where the brackets stand */
const ORDERS: readonly ((v: readonly [number, number, number, number], o: readonly [Op, Op, Op]) => number)[] = [
  ([a, b, c, d], [x, y, z]) => z(y(x(a, b), c), d),
  ([a, b, c, d], [x, y, z]) => y(x(a, b), z(c, d)),
  ([a, b, c, d], [x, y, z]) => z(x(a, y(b, c)), d),
  ([a, b, c, d], [x, y, z]) => x(a, z(y(b, c), d)),
  ([a, b, c, d], [x, y, z]) => x(a, y(b, z(c, d))),
];

const math = (): BlockWork => {
  let [out, byZero, tooGreat] = [0, false, false];
  return {
    step: ({ on, param }) => {
      if (!on('En')) {
        [byZero, tooGreat] = [false, false];
        if (param('hold') === 0) out = 0;
        return out;
      }
      byZero = false;
      const sign = (id: 'op1' | 'op2' | 'op3'): Op => {
        const work = SIGNS[param(id)] ?? ((a) => a);
        return (a, b) => {
          if (param(id) === 3 && b === 0) byZero = true;
          return work(a, b);
        };
      };
      const count = ORDERS[param('order')] ?? ORDERS[0];
      const result =
        count?.([param('V1'), param('V2'), param('V3'), param('V4')], [sign('op1'), sign('op2'), sign('op3')]) ?? 0;
      tooGreat = !byZero && (Math.round(result) > HIGHEST || Math.round(result) < LOWEST);
      out = byZero ? HIGHEST : whole(result);
      return out;
    },
    reading: () => out,
    fault: () => ({ byZero, tooGreat }),
  };
};

const mathError = (): BlockWork => {
  let out = false;
  return {
    step: ({ on, param, faultOf }) => {
      const { byZero, tooGreat } = faultOf('math');
      const mode = param('mode');
      const isWrong = on('En') && ((byZero && mode !== 1) || (tooGreat && mode !== 0));
      if (isWrong) out = true;
      else if (param('erase') === 1) out = false;
      if (on('R')) out = false;
      return out;
    },
  };
};

const multiplexer = ({ on, param }: BlockInput): number =>
  on('En') ? param(on('S1') ? (on('S2') ? 'V4' : 'V3') : on('S2') ? 'V2' : 'V1') : 0;

// ---- in the course of time ---------------------------------------------------------
/** The level changes so often, seconds */
const RAMP_S = 0.1;

const ramp = (): BlockWork => {
  let mode: 'off' | 'start' | 'runs' | 'falls' | 'last' = 'off';
  let [level, late, wasEn, wasSt] = [0, 0, false, false];
  return giving(({ on, param, dt }) => {
    const [en, st, gain, offset] = [on('En'), on('St'), param('A'), param('B')];
    const base = param('StSp') + offset;
    if (!en) mode = 'off';
    else if (!wasEn && !st) [mode, level, late] = ['start', base, 0];
    else if (st && !wasSt && (mode === 'start' || mode === 'runs')) mode = 'falls';
    [wasEn, wasSt] = [en, st];
    if (mode === 'off') level = offset;
    else late += dt;
    // St and En have to go before it can begin again: "off" waits for the next En
    if (late >= RAMP_S - ENOUGH && mode !== 'off') {
      late = 0;
      const aim = mode === 'runs' || mode === 'start' ? Math.min(param('most'), param(on('Sel') ? 'L2' : 'L1')) : base;
      if (mode === 'last') [mode, level] = ['off', offset];
      else if (mode === 'start') mode = 'runs';
      const step = param('rate') * RAMP_S;
      if (mode === 'runs' || mode === 'falls') level += between(aim - level, -step, step);
      if (mode === 'falls' && Math.abs(level - base) < ENOUGH) mode = 'last';
    }
    return gain === 0 ? 0 : between(whole((level - offset) / gain), 0, HIGHEST);
  });
};

/** The controller counts so often, seconds */
const PI_S = 0.5;
/** 99:59 minutes switch the integral off */
const NO_INTEGRAL_S = 5999;

const controller = (): BlockWork => {
  let [out, sum, late, wasAuto] = [0, 0, PI_S, false];
  return giving((i) => {
    const { on, param, dt } = i;
    late += dt;
    if (on('R')) {
      [out, sum, wasAuto] = [0, 0, false];
      return out;
    }
    if (!on('AM')) {
      wasAuto = false;
      sum = between(param('Mq'), 0, 1000);
      out = whole(sum);
      return out;
    }
    if (wasAuto && late < PI_S - ENOUGH) return out;
    // it goes on evenly from the value given by hand
    if (!wasAuto) sum = out;
    [wasAuto, late] = [true, 0];
    const value = between(scaled(i, 'PV'), param('min'), param('max'));
    const error = (param('SP') - value) * (param('way') === 1 ? -1 : 1);
    const gain = param('KC');
    const part = gain * error;
    if (param('TI') < NO_INTEGRAL_S) sum += (gain || 1) * (PI_S / Math.max(PI_S, param('TI'))) * error;
    // the sum waits at the ends: otherwise it would need long to come back
    if (part + sum > 1000) sum = between(1000 - part, 0, 1000);
    else if (part + sum < 0) sum = between(-part, 0, 1000);
    out = whole(between(part + sum, 0, 1000));
    return out;
  });
};

const pulses = (): BlockWork => {
  let [passed, was, seen] = [0, false, 0];
  return {
    step: (i) => {
      const { on, param, dt } = i;
      const [least, most, length] = [param('min'), param('max'), param('T')];
      seen = scaled(i, 'Ax');
      const en = on('En');
      passed = en && was ? passed + dt : 0;
      was = en;
      if (!en || length <= 0 || most <= least) return false;
      const share = between((seen - least) / (most - least), 0, 1);
      return ((passed + ENOUGH) % length) + ENOUGH < share * length;
    },
    reading: () => seen,
  };
};

const filter = (): BlockWork => {
  let last: number[] = [];
  return giving(({ num, param }) => {
    const size = 8 * 2 ** param('Sn');
    // it begins with the first value, not with zeros
    if (last.length === 0) last = Array.from({ length: size }, () => num('Ax'));
    last = [...last, num('Ax')].slice(-size);
    return whole(last.reduce((a, b) => a + b, 0) / last.length);
  });
};

const extremes = (): BlockWork => {
  let [least, most, out] = [Infinity, -Infinity, 0];
  return giving(({ on, num, param }) => {
    if (!on('En')) {
      if (param('erase') === 1) [least, most, out] = [Infinity, -Infinity, 0];
      return out;
    }
    const now = num('Ax');
    [least, most] = [Math.min(least, now), Math.max(most, now)];
    const mode = param('mode');
    out = mode === 3 ? now : mode === 1 || (mode === 2 && on('S1')) ? most : least;
    return out;
  });
};

const average = (): BlockWork => {
  let [sum, count, late, out, was] = [0, 0, 0, 0, false];
  return giving(({ on, num, param, dt }) => {
    const en = on('En');
    if (on('R')) [sum, count, late, out] = [0, 0, 0, 0];
    if (en && !was) [sum, count, late] = [0, 0, 0];
    was = en;
    if (!en) return out;
    const samples = Math.max(1, Math.min(param('Sn'), Math.round(param('T') * 100)));
    const step = param('T') / samples;
    late += dt;
    while (late >= step - ENOUGH) {
      late -= step;
      sum += num('Ax');
      count++;
      if (count < samples) continue;
      out = whole(sum / count);
      [sum, count] = [0, 0];
    }
    return out;
  });
};

const number = (step: (i: BlockInput) => number) => (): BlockWork => giving(step);

export const ANALOG_WORKS: Readonly<Partial<Record<BlockType, () => BlockWork>>> = {
  TRIG: comparing(
    (i) => scaled(i, 'Ax'),
    ({ param }) => param('off'),
  ),
  DIFF: comparing(
    (i) => scaled(i, 'Ax'),
    ({ param }) => param('on') + param('delta'),
  ),
  CMP: comparing(
    (i) => scaled(i, 'Ax') - scaled(i, 'Ay'),
    ({ param }) => param('off'),
  ),
  WATCH: watchdog,
  AMP: number((i) => scaled(i, 'Ax')),
  MATH: math,
  ERROR: mathError,
  MUX: number(multiplexer),
  RAMP: ramp,
  PI: controller,
  PWM: pulses,
  FILTER: filter,
  MAXMIN: extremes,
  AVG: average,
  I_TO_F: number(({ num, param, memory }) => {
    memory.set(param('address'), num('Ax') * param('Res'));
    return num('Ax');
  }),
  F_TO_I: number(({ param, memory }) => whole((memory.get(param('address')) ?? 0) / param('Res'))),
};
