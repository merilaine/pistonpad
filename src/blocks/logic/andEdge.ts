import { gate, tr } from '../kit.ts';
import { type BlockWork, every, rising } from '../work.ts';

const work = (): BlockWork => {
  const comes = rising();
  return { step: (i) => comes(every(i)) };
};

export const AND_EDGE = gate({
  type: 'AND_EDGE',
  code: 'AND ↑',
  names: tr('AND with edge', 'И по фронту', 'JA frondiga'),
  hint: tr(
    'A short pulse at the moment when all inputs become 1.',
    'Короткий импульс в момент, когда на всех входах стало 1.',
    'Lühike impulss hetkel, kui kõik sisendid said 1.',
  ),
  openIsOne: true,
  mark: '&↑',
  work,
  logo: { name: 'PecAndBlock' },
});
