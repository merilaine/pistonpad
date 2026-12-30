import { block, choice, EN, pin, RESET, TWO, time, tr } from '../kit.ts';
import { type BlockWork, ENOUGH } from '../work.ts';

const work = (): BlockWork => {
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

export const HOURS = block({
  type: 'HOURS',
  code: 'HOURS',
  group: 'counters',
  names: tr('Hours counter', 'Счётчик рабочих часов', 'Töötundide loendur'),
  hint: tr(
    'Adds up the time while En is 1. After the interval the output switches on: time for service. R starts the interval again, Ral clears everything.',
    'Складывает время, пока на En 1. После интервала включает выход: пора обслужить. R начинает интервал заново, Ral стирает всё.',
    'Liidab aega, kuni En on 1. Intervalli järel lülitub väljund sisse: aeg hooldada. R alustab intervalli uuesti, Ral kustutab kõik.',
  ),
  pins: [
    RESET,
    { ...EN, label: 'En' },
    pin('Ral', 'Ral', tr('Ral: clear everything', 'Ral: стереть всё', 'Ral: kustuta kõik')),
  ],
  params: [
    {
      ...time('T', 3600, tr('Service interval', 'Интервал обслуживания', 'Hooldusintervall')),
      unit: 'h',
      most: 9999 * 3600 + 59 * 60,
    },
    choice('way', 0, tr('The output goes off', 'Выход выключает', 'Väljundi lülitab välja'), [
      tr('Only R', 'Только R', 'Ainult R'),
      tr('R, or En = 0', 'R или En = 0', 'R või En = 0'),
    ]),
  ],
  mark: 'h',
  markX: 44,
  picture: { d: TWO, mark: 'h' },
  reads: 'timeOfLimit',
  isSource: true,
  words: ({ time }) => [time('T')],
  work,
  logo: { name: 'HoursCounterBlock', times: { fMI_Timer: 'T' } },
});
