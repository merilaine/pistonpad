import { block, OUT, tr } from '../kit.ts';

export const LO = block({
  type: 'LO',
  code: 'LO',
  group: 'io',
  names: tr('Constant 0', 'Постоянный 0', 'Püsiv 0'),
  hint: tr('Always 0.', 'Всегда 0.', 'Alati 0.'),
  mark: '0',
  picture: { d: OUT, mark: '0' },
  isNameless: true,
  logo: { name: 'LowBlock' },
});
