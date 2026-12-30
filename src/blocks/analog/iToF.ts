import { block, number, ONE, tr } from '../kit.ts';
import { ADDRESS, AX } from '../numbers.ts';
import { givingNow } from '../work.ts';

export const I_TO_F = block({
  type: 'I_TO_F',
  code: 'I → F',
  group: 'analog',
  names: tr('Integer to float', 'Целое число в дробное', 'Täisarv murdarvuks'),
  hint: tr(
    'Writes Ax × Res into the memory VM of the module as a number with a fraction. F → I takes it from there.',
    'Записывает Ax × Res в память VM модуля как дробное число. Оттуда его берёт F → I.',
    'Kirjutab Ax × Res mooduli mällu VM murdarvuna. Sealt võtab selle F → I.',
  ),
  pins: [AX],
  params: [
    ADDRESS,
    { ...number('Res', 1, 0.001, 1000, tr('Multiply by, Res', 'Умножить на, Res', 'Korruta, Res')), digits: 3 },
  ],
  out: 'number',
  mark: 'I/F',
  picture: { d: ONE, mark: 'I/F', size: 11 },
  isSource: true,
  words: ({ own, value }) => [`VM ${own('address')}`, ...(value('Res') === 1 ? [] : [`× ${own('Res')}`])],
  work: givingNow(({ num, param, memory }) => {
    memory.set(param('address'), num('Ax') * param('Res'));
    return num('Ax');
  }),
  logo: { name: 'Integer2FloatBlock', amounts: { address: 'address', resolution: 'Res' } },
});
