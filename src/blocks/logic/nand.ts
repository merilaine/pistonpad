import { gate, tr } from '../kit.ts';
import { every, simple } from '../work.ts';

export const NAND = gate({
  type: 'NAND',
  code: 'NAND',
  names: tr('NOT AND', 'И-НЕ', 'JA-EI'),
  hint: tr(
    '0 only when all inputs are 1.',
    'Равен 0, только когда на всех входах 1.',
    'On 0 ainult siis, kui kõik sisendid on 1.',
  ),
  isInverted: true,
  openIsOne: true,
  mark: '&',
  work: simple((i) => !every(i)),
  logo: { name: 'NandBlock' },
});
