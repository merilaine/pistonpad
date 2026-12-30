import { block, OUT, tr } from '../kit.ts';

export const HI = block({
  type: 'HI',
  code: 'HI',
  group: 'io',
  names: tr('Constant 1', 'Постоянная 1', 'Püsiv 1'),
  hint: tr('Always 1.', 'Всегда 1.', 'Alati 1.'),
  mark: '1',
  picture: { d: OUT, mark: '1' },
  isNameless: true,
  logo: { name: 'HighBlock' },
});
