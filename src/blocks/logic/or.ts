import { gate, tr } from '../kit.ts';
import { simple, some } from '../work.ts';

export const OR = gate({
  type: 'OR',
  code: 'OR',
  names: tr('OR', 'ИЛИ', 'VÕI'),
  hint: tr(
    '1 when at least one input is 1.',
    'Равен 1, когда хотя бы на одном входе 1.',
    'On 1, kui vähemalt üks sisend on 1.',
  ),
  mark: '≥1',
  work: simple(some),
  // coils B1, B2 … of a ladder diagram hand their signal on. The one that is turned round is turned at its input
  logo: { name: 'OrBlock', also: ['InternMarkerBlock', 'NegativInternMarkerBlock'] },
});
