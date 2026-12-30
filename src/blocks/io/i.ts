import { block, OUT, tr } from '../kit.ts';

export const I = block({
  type: 'I',
  code: 'I',
  group: 'io',
  names: tr('Input', 'Вход', 'Sisend'),
  hint: tr(
    '1 while there is voltage at the terminal of the module.',
    'Равен 1, пока на клемме модуля есть напряжение.',
    'On 1, kuni mooduli klemmil on pinge.',
  ),
  picture: { d: OUT, mark: 'I' },
  logo: { name: 'InputBlock' },
});
