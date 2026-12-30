import { block, ONE, T, TRG, tr } from '../kit.ts';
import { type BlockWork, ENOUGH } from '../work.ts';

const work = (): BlockWork => {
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

export const WIPE = block({
  type: 'WIPE',
  code: 'WIPE',
  group: 'timers',
  names: tr('Interval relay, pulse output', 'Интервальное реле, выдача импульса', 'Intervallrelee, impulsi väljastus'),
  hint: tr(
    'Gives a pulse of the length T. It ends earlier when the input goes off.',
    'Выдаёт импульс длиной T. Если вход пропал раньше, импульс тоже кончается.',
    'Annab impulsi pikkusega T. Kui sisend kaob varem, lõpeb ka impulss.',
  ),
  pins: [TRG],
  params: [T(2)],
  icon: 'M10 24h6v-14h28v14h6M10 50h6v-14h12v14h22',
  picture: { d: `${ONE}M16 15h3v-6h12v6h3M16 28h3v-6h5v6h10` },
  reads: 'time',
  isTimeInside: true,
  isSource: true,
  words: ({ time }) => [time('T')],
  work,
  logo: { name: 'WipingRelayBlock', times: { fTimer: 'T' } },
});
