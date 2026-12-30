import { block, choice, ONE, tr } from '../kit.ts';
import { AX, same } from '../numbers.ts';
import { type BlockWork, giving, whole } from '../work.ts';

const work = (): BlockWork => {
  let last: number[] = [];
  return giving(({ num, param }) => {
    const size = 8 * 2 ** param('Sn');
    // it begins with the first value, not with zeros
    if (last.length === 0) last = Array.from({ length: size }, () => num('Ax'));
    last = [...last, num('Ax')].slice(-size);
    return whole(last.reduce((a, b) => a + b, 0) / last.length);
  });
};

export const FILTER = block({
  type: 'FILTER',
  code: 'FILTER',
  group: 'analog',
  names: tr('Analog filter', 'Аналоговый фильтр', 'Analoogfilter'),
  hint: tr(
    'Smooths a signal that trembles: gives the average of the last cycles. One cycle lasts 0.01 s.',
    'Сглаживает дрожащий сигнал: даёт среднее за последние циклы. Один цикл длится 0,01 с.',
    'Silub värisevat signaali: annab viimaste tsüklite keskmise. Üks tsükkel kestab 0,01 s.',
  ),
  pins: [AX],
  params: [choice('Sn', 0, tr('Samples', 'Отсчётов', 'Mõõtmisi'), ['8', '16', '32', '64', '128', '256'].map(same))],
  out: 'number',
  icon: 'M12 54c8-32 12-32 18-16s10 6 18 2',
  picture: { d: `${ONE}M16 25c4-14 6-14 9-7s5 3 9 1` },
  isSource: true,
  words: ({ choice }) => [choice('Sn')],
  work,
  logo: { name: 'AnalogFilterBlock' },
});
