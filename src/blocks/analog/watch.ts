import { block, number, TWO, tr } from '../kit.ts';
import { AX_WORD, EN_WORD, SCALE } from '../numbers.ts';
import { type BlockWork, scaled } from '../work.ts';

const work = (): BlockWork => {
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

export const WATCH = block({
  type: 'WATCH',
  code: 'WATCH',
  group: 'analog',
  names: tr('Analog watchdog', 'Контроль аналогового значения', 'Analoogväärtuse valve'),
  hint: tr(
    'Remembers the value when En comes and switches on when Ax leaves the band around it: more by Δ1 or less by Δ2.',
    'Запоминает значение, когда на En пришла 1, и включается, когда Ax ушёл от него: больше на Δ1 или меньше на Δ2.',
    'Jätab En tulekul väärtuse meelde ja lülitub sisse, kui Ax sellest eemaldub: üle Δ1 võrra või alla Δ2 võrra.',
  ),
  pins: [EN_WORD, AX_WORD],
  params: [
    number('above', 100, 0, 20_000, tr('Above, Δ1', 'Больше на, Δ1', 'Üle, Δ1')),
    number('below', 100, 0, 20_000, tr('Below, Δ2', 'Меньше на, Δ2', 'Alla, Δ2')),
    ...SCALE,
  ],
  mark: '±Δ',
  markX: 44,
  picture: { d: TWO, mark: 'A±Δ', size: 10.5, y: 22 },
  reads: 'number',
  isSource: true,
  words: ({ own, scale }) => [`+${own('above')} / −${own('below')}`, ...scale()],
  work,
  logo: { name: 'AnalogWatchdogBlock', amounts: { fDelta01Refer: 'above', fDelta02Refer: 'below' }, hasScale: true },
});
