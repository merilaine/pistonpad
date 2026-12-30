import { block, number, OUT, tr } from '../kit.ts';
import { ADDRESS } from '../numbers.ts';
import { givingNow, whole } from '../work.ts';

export const F_TO_I = block({
  type: 'F_TO_I',
  code: 'F → I',
  group: 'analog',
  names: tr('Float to integer', 'Дробное число в целое', 'Murdarv täisarvuks'),
  hint: tr(
    'Takes a number with a fraction from the memory VM of the module, divides it by Res and rounds it.',
    'Берёт дробное число из памяти VM модуля, делит на Res и округляет.',
    'Võtab murdarvu mooduli mälust VM, jagab Res-iga ja ümardab.',
  ),
  params: [
    ADDRESS,
    { ...number('Res', 1, 0.001, 1000, tr('Divide by, Res', 'Разделить на, Res', 'Jaga, Res')), digits: 3 },
  ],
  out: 'number',
  mark: 'F/I',
  picture: { d: OUT, mark: 'F/I', size: 11 },
  isSource: true,
  words: ({ own, value }) => [`VM ${own('address')}`, ...(value('Res') === 1 ? [] : [`÷ ${own('Res')}`])],
  work: givingNow(({ param, memory }) => whole((memory.get(param('address')) ?? 0) / param('Res'))),
  logo: { name: 'Float2IntegerBlock', amounts: { address: 'address', resolution: 'Res' } },
});
