import { block, DIR, number, pin, RESET, referred, TWO, tr } from '../kit.ts';
import { type BlockWork, rising } from '../work.ts';

const HIGHEST = 999_999;

const work = (): BlockWork => {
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

export const CTUD = block({
  type: 'CTUD',
  code: 'CTUD',
  group: 'counters',
  names: tr('Up and down counter', 'Счётчик вверх и вниз', 'Edasi-tagasi loendur'),
  hint: tr(
    'Counts pulses at Cnt, with Dir down. The output is on from the number "On" until less than "Off".',
    'Считает импульсы на Cnt, с Dir вниз. Выход включён от числа «Включить» и пока не меньше «Выключить».',
    'Loeb impulsse sisendil Cnt, Dir korral alla. Väljund on sees alates arvust „Sisse“, kuni arv on alla „Välja“.',
  ),
  pins: [RESET, pin('Cnt', 'Cnt', tr('Cnt: count', 'Cnt: считать', 'Cnt: loendamine')), DIR],
  params: [
    referred(number('on', 5, 0, 999999, tr('On, from', 'Включить от', 'Sisse, alates'))),
    referred(number('off', 5, 0, 999999, tr('Off, below', 'Выключить ниже', 'Välja, alla'))),
    number('start', 0, 0, 999999, tr('Starts from', 'Начинать с', 'Algab arvust')),
  ],
  mark: '+/−',
  markX: 44,
  picture: { d: TWO, mark: '+/−' },
  reads: 'count',
  isSource: true,
  words: ({ limits }) => [limits()],
  work,
  logo: {
    name: 'CounterBlock',
    amounts: { fOn: 'on', fOff: 'off' },
    counts: { fStartValue: 'start' },
    twins: { start: ['fCount'] },
  },
});
