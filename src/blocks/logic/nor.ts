import { gate, tr } from '../kit.ts';
import { simple, some } from '../work.ts';

export const NOR = gate({
  type: 'NOR',
  code: 'NOR',
  names: tr('NOT OR', 'ИЛИ-НЕ', 'VÕI-EI'),
  hint: tr(
    '1 only when all inputs are 0.',
    'Равен 1, только когда на всех входах 0.',
    'On 1 ainult siis, kui kõik on 0.',
  ),
  isInverted: true,
  mark: '≥1',
  work: simple((i) => !some(i)),
  logo: { name: 'NorBlock' },
});
