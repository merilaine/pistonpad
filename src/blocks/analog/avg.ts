import { block, number, RESET, TWO, time, tr } from '../kit.ts';
import { AX_WORD, EN_WORD } from '../numbers.ts';
import { type BlockWork, ENOUGH, giving, whole } from '../work.ts';

const work = (): BlockWork => {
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

export const AVG = block({
  type: 'AVG',
  code: 'AVG',
  group: 'analog',
  names: tr('Average value', 'Среднее значение', 'Keskmine väärtus'),
  hint: tr(
    'Gives the average of Ax over the time T, a new one after every T. Without En it holds the last one, R gives 0.',
    'Даёт среднее Ax за время T, новое после каждого T. Без En держит последнее, R даёт 0.',
    'Annab Ax keskmise aja T kohta, uue iga T järel. Ilma En-ita hoiab viimast, R annab 0.',
  ),
  pins: [EN_WORD, RESET, AX_WORD],
  params: [
    { ...time('T', 2, tr('Time T', 'Время T', 'Aeg T')), least: 1 },
    number('Sn', 100, 1, 32_767, tr('Samples in T', 'Отсчётов за T', 'Mõõtmisi ajas T')),
  ],
  out: 'number',
  icon: 'M39 33l11 15M50 33l-11 15M38 26h13',
  picture: { d: `${TWO}M19 9h12`, mark: 'Ax', y: 25 },
  isSource: true,
  words: ({ time }) => [time('T')],
  work,
  logo: { name: 'AverageValueBlock' },
});
