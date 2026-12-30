import { DAY_MIN, looking, MINUTE_MS, type Param, PULSE } from '../clock.ts';
import { block, clock, days, OUT, tr } from '../kit.ts';
import type { ParamDef } from '../settings.ts';
import { clockText, daysText, type Words } from '../words.ts';

const cam = (n: 1 | 2 | 3, usual: readonly [days: number, from: number, to: number]): readonly ParamDef[] => [
  days(`days${n}`, usual[0], tr(`Days ${n}`, `Дни ${n}`, `Päevad ${n}`)),
  clock(`from${n}`, usual[1], tr(`On ${n}`, `Включить ${n}`, `Sisse ${n}`)),
  clock(`to${n}`, usual[2], tr(`Off ${n}`, `Выключить ${n}`, `Välja ${n}`)),
];

/** 0 is Monday */
const weekday = (ms: number): number => (new Date(ms).getUTCDay() + 6) % 7;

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

const camLines = ({ value, lang }: Words): string[] =>
  ([1, 2, 3] as const).flatMap((n) => {
    const [days, from, to] = [value(`days${n}`), value(`from${n}`), value(`to${n}`)];
    return days === 0 || (from < 0 && to < 0) ? [] : [daysText(days, lang), `${clockText(from)}–${clockText(to)}`];
  });

export const WEEK = block({
  type: 'WEEK',
  code: 'WEEK',
  group: 'timers',
  names: tr('Weekly timer', 'Недельный таймер', 'Nädalataimer'),
  hint: tr(
    'Switches on and off at set times on the chosen days. There are three pairs of times, the last switching counts. The clock is set in the simulation on the right.',
    'Включает и выключает в заданное время по выбранным дням. Есть три пары времён, действует последнее переключение. Часы ставятся в симуляции справа.',
    'Lülitab valitud päevadel määratud ajal sisse ja välja. Aegu on kolm paari, kehtib viimane lülitus. Kella saab seada simulatsioonis paremal.',
  ),
  params: [...cam(1, [31, 480, 960]), ...cam(2, [0, -1, -1]), ...cam(3, [0, -1, -1]), PULSE],
  icon: 'M12 18h36v34H12zM12 27h36M21 12v10M39 12v10M30 32v8h7',
  picture: { d: `${OUT}M17 11h16v15H17zM17 15h16M25 18v4h4` },
  looks: isWeekOn,
  words: camLines,
  work: looking(isWeekOn),
  logo: { name: 'ClockBlock' },
});
