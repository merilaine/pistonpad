import { block, DIR, number, pin, REGISTER, RESET, TRG_WORD, TWO, tr } from '../kit.ts';
import { type BlockWork, rising } from '../work.ts';

const work = (): BlockWork => {
  const moves = rising();
  const clears = rising();
  return {
    step: ({ on, param, bits }) => {
      if (moves(on('Trg'))) {
        if (on('Dir')) bits.push(on('In'));
        else bits.unshift(on('In'));
        if (on('Dir')) bits.shift();
        else bits.pop();
      }
      if (clears(on('R'))) bits.fill(false);
      return bits[param('bit') - 1] ?? false;
    },
  };
};

export const SHIFT = block({
  type: 'SHIFT',
  code: 'SHIFT',
  group: 'other',
  names: tr('Shift register', 'Регистр сдвига', 'Nihkeregister'),
  hint: tr(
    'Every pulse at Trg moves eight bits on by one place, the first one takes the signal of In. R clears them all. The bits are the blocks S1–S8.',
    'Каждый импульс на Trg сдвигает восемь битов на одно место, в первый входит сигнал In. R стирает все. Биты стоят в блоках S1–S8.',
    'Iga impulss sisendil Trg nihutab kaheksat bitti ühe koha võrra, esimesse tuleb In signaal. R kustutab kõik. Bitid on plokid S1–S8.',
  ),
  pins: [pin('In', 'In', tr('In: signal', 'In: сигнал', 'In: signaal')), TRG_WORD, DIR, RESET],
  params: [REGISTER, number('bit', 8, 1, 8, tr('Bit at the output', 'Бит на выходе', 'Bitt väljundil'))],
  mark: '>>',
  markX: 44,
  picture: { d: TWO, mark: '>>' },
  words: ({ value }) => [`S${value('reg')}.${value('bit')}`],
  work,
  logo: { name: 'ShiftRegisterBlock' },
});
