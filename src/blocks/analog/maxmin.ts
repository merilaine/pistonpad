import { block, choice, pin, TWO, tr } from '../kit.ts';
import { AX_WORD, EN_WORD } from '../numbers.ts';
import { wrapped } from '../words.ts';
import { type BlockWork, giving } from '../work.ts';

const work = (): BlockWork => {
  let [least, most, out] = [Infinity, -Infinity, 0];
  return giving(({ on, num, param }) => {
    if (!on('En')) {
      if (param('erase') === 1) [least, most, out] = [Infinity, -Infinity, 0];
      return out;
    }
    const now = num('Ax');
    [least, most] = [Math.min(least, now), Math.max(most, now)];
    const mode = param('mode');
    out = mode === 3 ? now : mode === 1 || (mode === 2 && on('S1')) ? most : least;
    return out;
  });
};

export const MAXMIN = block({
  type: 'MAXMIN',
  code: 'MAX/MIN',
  group: 'analog',
  names: tr('Maximum and minimum', 'Максимум и минимум', 'Maksimum ja miinimum'),
  hint: tr(
    'Remembers the greatest and the least value while En is 1 and gives the chosen one.',
    'Запоминает наибольшее и наименьшее значение, пока на En 1, и выдаёт выбранное.',
    'Jätab suurima ja vähima väärtuse meelde, kuni En on 1, ja annab valitu.',
  ),
  pins: [EN_WORD, pin('S1', 'S1', tr('S1: maximum', 'S1: максимум', 'S1: maksimum')), AX_WORD],
  params: [
    choice('mode', 1, tr('Gives', 'Выдаёт', 'Annab'), [
      tr('Minimum', 'Минимум', 'Miinimumi'),
      tr('Maximum', 'Максимум', 'Maksimumi'),
      tr('S1 = 0 minimum, 1 maximum', 'S1 = 0 минимум, 1 максимум', 'S1 = 0 miinimum, 1 maksimum'),
      tr('Value now', 'Значение сейчас', 'Praegune väärtus'),
    ]),
    choice('erase', 1, tr('When En is 0', 'Когда на En 0', 'Kui En on 0'), [
      tr('Holds the last value', 'Держит последнее значение', 'Hoiab viimast väärtust'),
      tr('Forgets and gives 0', 'Забывает и даёт 0', 'Unustab ja annab 0'),
    ]),
  ],
  out: 'number',
  icon: 'M32 22h18M32 58h18M32 44l5-14l5 18l4-10l4 4',
  picture: { d: `${TWO}M16 11h18M16 26h18M16 21l5-6l5 7l4-5l4 2` },
  isSource: true,
  words: ({ value, choice }) => (value('mode') < 2 ? wrapped(choice('mode')) : []),
  work,
  logo: { name: 'MaxMinBlock', amounts: { fMode: 'mode' } },
});
