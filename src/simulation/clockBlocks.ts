import type { BlockType, ParamId } from '../catalog/blocks.ts';
import type { BlockInput, BlockWork } from './logicBlocks.ts';

/*
 * Blocks that look at the clock. The clock of a module is a number of milliseconds since 1970 in the time on the wall,
 * so that summer time and the time zone of the computer do not come into it.
 */

const MINUTE_MS = 60_000;
const DAY_MIN = 1440;
const DAY_MS = DAY_MIN * MINUTE_MS;

type Param = (id: ParamId) => number;

/** What the clock on the wall shows on this computer now */
export const wallClock = (d = new Date()): number =>
  Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());

/** 0 is Monday */
export const weekday = (ms: number): number => (new Date(ms).getUTCDay() + 6) % 7;
const minuteOfDay = (ms: number): number => Math.floor(ms / MINUTE_MS) % DAY_MIN;

const CAMS = [1, 2, 3] as const;

/** The last switching counts. When two come in the same minute, the pair with the higher number wins */
const isWeekOn = (param: Param, ms: number): boolean => {
  const [today, minute] = [weekday(ms), minuteOfDay(ms)];
  let [last, isOn] = [Number.POSITIVE_INFINITY, false];
  for (const cam of CAMS) {
    const days = param(`days${cam}`);
    for (const [at, on] of [
      [param(`from${cam}`), true],
      [param(`to${cam}`), false],
    ] as const) {
      if (at < 0) continue;
      for (let back = 0; back <= 7; back++) {
        const ago = back * DAY_MIN + minute - at;
        if (ago < 0 || (days & (1 << ((today - back + 14) % 7))) === 0) continue;
        if (ago <= last) [last, isOn] = [ago, on];
        break;
      }
    }
  }
  return isOn;
};

/** From 0:00 of the first date to 0:00 of the second one */
const isYearOn = (param: Param, ms: number): boolean => {
  const d = new Date(ms);
  const [year, month, day] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
  const [from, to, first, last] = [param('from'), param('to'), param('year1'), param('year2')];
  if (year < first || year > last) return false;
  const between = (now: number, a: number, b: number): boolean => (a <= b ? now >= a && now < b : now >= a || now < b);
  switch (param('every')) {
    case 1:
      return between(day, from % 100, to % 100);
    case 2: {
      const now = year * 10_000 + month * 100 + day;
      return now >= first * 10_000 + from && now < last * 10_000 + to;
    }
    default:
      return between(month * 100 + day, from, to);
  }
};

const rad = (deg: number): number => (deg * Math.PI) / 180;
/** The upper edge of the sun is seen when its middle is so far below the horizon, because the air bends the light */
const SUN_EDGE = -0.833;

/** Minutes after midnight of sunrise and sunset, after the equations of the NOAA. Nothing when the sun stays up or down */
export const sunTimes = (
  day: number,
  lat: number,
  lon: number,
  zoneH: number,
): { readonly rise: number; readonly set: number } | 'up' | 'down' => {
  const yearStart = Date.UTC(new Date(day).getUTCFullYear(), 0, 1);
  const g = (2 * Math.PI * (Math.floor((day - yearStart) / DAY_MS) + 0.5 - lon / 360)) / 365.25;
  const equation =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const tilt =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const c = (Math.sin(rad(SUN_EDGE)) - Math.sin(rad(lat)) * Math.sin(tilt)) / (Math.cos(rad(lat)) * Math.cos(tilt));
  if (c <= -1) return 'up';
  if (c >= 1) return 'down';
  const half = (Math.acos(c) * 180) / Math.PI;
  const noon = 720 - 4 * lon - equation + zoneH * 60;
  return { rise: noon - 4 * half, set: noon + 4 * half };
};

const isSunUp = (param: Param, ms: number): boolean => {
  const sun = sunTimes(ms - (ms % DAY_MS), param('lat'), param('lon'), param('zone'));
  if (typeof sun === 'string') return sun === 'up';
  const now = (ms % DAY_MS) / MINUTE_MS;
  return now >= sun.rise + param('rise') && now < sun.set + param('set');
};

const LOOKS: Readonly<Partial<Record<BlockType, (param: Param, ms: number) => boolean>>> = {
  WEEK: isWeekOn,
  YEAR: isYearOn,
  ASTRO: isSunUp,
};
export const isClockBlock = (type: BlockType): boolean => LOOKS[type] !== undefined;

const working = (type: 'WEEK' | 'YEAR' | 'ASTRO') => (): BlockWork => {
  let before: boolean | undefined;
  return {
    step: ({ param, clockMs }: BlockInput) => {
      const now = LOOKS[type]?.(param, clockMs) ?? false;
      const isEdge = now && before === false;
      before = now;
      return type !== 'ASTRO' && param('pulse') === 1 ? isEdge : now;
    },
  };
};
export const CLOCK_WORKS = { WEEK: working('WEEK'), YEAR: working('YEAR'), ASTRO: working('ASTRO') } as const;

const LOOK_AHEAD_MIN = 370 * DAY_MIN;
/** When the first of these blocks switches next, or nothing within a year */
export const nextSwitch = (
  blocks: readonly { readonly type: BlockType; readonly param: Param }[],
  fromMs: number,
): number | undefined => {
  const looks = blocks.flatMap((b) => {
    const look = LOOKS[b.type];
    return look ? [{ look, param: b.param, now: look(b.param, fromMs) }] : [];
  });
  const start = fromMs - (fromMs % MINUTE_MS);
  for (let i = 1; i <= LOOK_AHEAD_MIN && looks.length > 0; i++) {
    const at = start + i * MINUTE_MS;
    if (looks.some((l) => l.look(l.param, at) !== l.now)) return at;
  }
  return undefined;
};
