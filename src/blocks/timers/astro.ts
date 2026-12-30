import { DAY_MIN, looking, MINUTE_MS, type Param } from '../clock.ts';
import { block, number, OUT, tr } from '../kit.ts';

const WHOLE_DEGREES = { digits: 2 } as const;

const DAY_MS = DAY_MIN * MINUTE_MS;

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

export const ASTRO = block({
  type: 'ASTRO',
  code: 'ASTRO',
  group: 'timers',
  names: tr('Astronomical clock', 'Астрономические часы', 'Astronoomiline kell'),
  hint: tr(
    'Is on from sunrise to sunset at a place on the Earth. Both can be moved by up to 59 minutes. Tallinn at first.',
    'Включён от восхода до заката в точке на Земле. Оба времени можно сдвинуть до 59 минут. Сначала стоит Таллинн.',
    'On sees päikesetõusust loojanguni valitud kohas Maal. Mõlemat aega saab nihutada kuni 59 minutit. Alguses on Tallinn.',
  ),
  params: [
    {
      ...number('lat', 59.44, -90, 90, tr('Latitude, north is +', 'Широта, север это +', 'Laius, põhi on +')),
      ...WHOLE_DEGREES,
    },
    {
      ...number('lon', 24.75, -180, 180, tr('Longitude, east is +', 'Долгота, восток это +', 'Pikkus, ida on +')),
      ...WHOLE_DEGREES,
    },
    number('zone', 2, -11, 14, tr('Time zone, hours', 'Часовой пояс, часы', 'Ajavöönd, tunnid')),
    number('rise', 0, -59, 59, tr('Move sunrise, minutes', 'Сдвиг восхода, минуты', 'Päikesetõusu nihe, minutid')),
    number('set', 0, -59, 59, tr('Move sunset, minutes', 'Сдвиг заката, минуты', 'Loojangu nihe, minutid')),
  ],
  icon: 'M10 46h40M18 46a12 12 0 0 1 24 0M30 24v6M14 30l4 4M46 30l-4 4',
  picture: { d: `${OUT}M16 24h18M20 24a5 5 0 0 1 10 0M25 13v3M18 16l2 2M32 16l-2 2` },
  looks: isSunUp,
  words: ({ own }) => [`${own('lat')}° / ${own('lon')}°`],
  work: looking(isSunUp, false),
  logo: { name: 'AstronomicalClockBlock' },
});
