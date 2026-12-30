import { block, OUT, REGISTER, tr } from '../kit.ts';

export const S = block({
  type: 'S',
  code: 'S1–S8',
  group: 'io',
  names: tr('Bit of a shift register', 'Бит регистра сдвига', 'Nihkeregistri bitt'),
  hint: tr(
    'Shows one bit of the shift register SHIFT.',
    'Показывает один бит регистра сдвига SHIFT.',
    'Näitab nihkeregistri SHIFT üht bitti.',
  ),
  params: [REGISTER],
  picture: { d: OUT, mark: 'S' },
  howMany: 8,
  logo: { name: 'ShiftRegisterInputBlock' },
});
