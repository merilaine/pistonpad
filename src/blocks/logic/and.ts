import { gate, tr } from '../kit.ts';
import { every, simple } from '../work.ts';

export const AND = gate({
  type: 'AND',
  code: 'AND',
  names: tr('AND', 'И', 'JA'),
  hint: tr(
    '1 when all inputs are 1. An input without a line does not count.',
    'Равен 1, когда на всех входах 1. Вход без линии не считается.',
    'On 1, kui kõik sisendid on 1. Jooneta sisendit ei arvestata.',
  ),
  openIsOne: true,
  mark: '&',
  work: simple(every),
  logo: { name: 'AndBlock' },
});
