import { block, number, RESET, TRG, TWO, time, tr } from '../kit.ts';
import type { Words } from '../words.ts';
import { type BlockWork, ENOUGH, rising } from '../work.ts';

const work = (): BlockWork => {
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

const impulse = ({ value, time }: Words): string[] => {
  const pause = value('TL') > 0 ? `${time('TL')} + ` : '';
  const times = value('N') > 1 ? ` × ${value('N')}` : '';
  return [`${pause}${time('TH')}${times}`];
};

export const TP = block({
  type: 'TP',
  code: 'TP',
  group: 'timers',
  names: tr('Interval relay, edge triggered', 'Интервальное реле по фронту', 'Frondiga käivitatav intervallrelee'),
  hint: tr(
    'One short signal gives N pulses: pause TL, pulse TH. A new signal starts again.',
    'Один короткий сигнал даёт N импульсов: пауза TL, импульс TH. Новый сигнал начинает сначала.',
    'Üks lühike signaal annab N impulssi: paus TL, impulss TH. Uus signaal alustab otsast.',
  ),
  pins: [TRG, RESET],
  params: [
    time('TH', 2, tr('Pulse, TH', 'Импульс, TH', 'Impulss, TH')),
    time('TL', 0, tr('Pause before it, TL', 'Пауза перед ним, TL', 'Paus enne seda, TL')),
    number('N', 1, 1, 9, tr('Pulses, N', 'Импульсов, N', 'Impulsse, N')),
  ],
  icon: 'M10 24h6v-14h8v14h26M10 50h6v-14h20v14h14',
  picture: { d: `${TWO}M16 15h3v-6h3v6h12M16 28h3v-6h9v6h6` },
  reads: 'time',
  isSource: true,
  words: impulse,
  work,
  logo: { name: 'WipingRelayPECBlock', times: { fTimer: 'TH', fBreakTimer: 'TL' }, counts: { fCycles: 'N' } },
});
