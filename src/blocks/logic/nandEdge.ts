import { gate, tr } from '../kit.ts';
import { type BlockWork, every } from '../work.ts';

const work = (): BlockWork => {
  let before = false;
  return {
    step: (i) => {
      const now = every(i);
      const goes = before && !now;
      before = now;
      return goes;
    },
  };
};

export const NAND_EDGE = gate({
  type: 'NAND_EDGE',
  code: 'NAND ↓',
  names: tr('NOT AND with edge', 'И-НЕ по фронту', 'JA-EI frondiga'),
  hint: tr(
    'A short pulse at the moment when one of the inputs stops being 1.',
    'Короткий импульс в момент, когда один из входов перестал быть 1.',
    'Lühike impulss hetkel, kui üks sisenditest ei ole enam 1.',
  ),
  isInverted: true,
  openIsOne: true,
  mark: '&↓',
  work,
  logo: { name: 'PecNandBlock' },
});
