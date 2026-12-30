import { block, numbered, TWO, tr } from '../kit.ts';
import { simple } from '../work.ts';

export const XOR = block({
  type: 'XOR',
  code: 'XOR',
  group: 'logic',
  names: tr('Exclusive OR', 'Исключающее ИЛИ', 'Välistav VÕI'),
  hint: tr('1 when the two inputs differ.', 'Равен 1, когда входы разные.', 'On 1, kui sisendid erinevad.'),
  pins: numbered.slice(0, 2),
  mark: '=1',
  picture: { d: TWO, mark: '=1' },
  work: simple(({ on }) => on('1') !== on('2')),
  logo: { name: 'XorBlock' },
});
