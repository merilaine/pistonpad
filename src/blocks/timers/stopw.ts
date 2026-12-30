import { block, choice, EN, pin, RESET, TWO, tr } from '../kit.ts';
import { type BlockWork, ENOUGH } from '../work.ts';

/** Seconds in the unit a stopwatch gives its time in */
const UNITS_S = [0.01, 1, 60, 3600];

const work = (): BlockWork => {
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

export const STOPW = block({
  type: 'STOPW',
  code: 'STOPW',
  group: 'timers',
  names: tr('Stopwatch', 'Секундомер', 'Stopper'),
  hint: tr(
    'Counts the time while En is 1. La holds the shown time, R starts from zero.',
    'Считает время, пока на En 1. La держит показанное время, R начинает с нуля.',
    'Loeb aega, kuni En on 1. La hoiab näidatud aega, R alustab nullist.',
  ),
  pins: [
    { ...EN, label: 'En' },
    pin('Lap', 'La', tr('La: hold the time', 'La: держать время', 'La: aja hoidmine')),
    RESET,
  ],
  params: [
    choice('way', 1, tr('Unit at the output', 'Единица на выходе', 'Ühik väljundil'), [
      tr('0.01 s', '0,01 с', '0,01 s'),
      tr('Second', 'Секунда', 'Sekund'),
      tr('Minute', 'Минута', 'Minut'),
      tr('Hour', 'Час', 'Tund'),
    ]),
  ],
  out: 'number',
  icon: 'M51 44a11 11 0 1 1-22 0a11 11 0 1 1 22 0M40 33v-7M35 26h10M40 44l5-6',
  picture: { d: `${TWO}M32 21a7 7 0 1 1-14 0a7 7 0 1 1 14 0M25 14v-5M22 9h6M25 21l3-4` },
  reads: 'time',
  isSource: true,
  work,
  logo: { name: 'StopWatchBlock' },
});
