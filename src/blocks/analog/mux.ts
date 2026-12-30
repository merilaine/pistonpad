import { block, pin, TWO, tr } from '../kit.ts';
import { EN_WORD, operand } from '../numbers.ts';
import { type BlockInput, givingNow } from '../work.ts';

const multiplexer = ({ on, param }: BlockInput): number =>
  on('En') ? param(on('S1') ? (on('S2') ? 'V4' : 'V3') : on('S2') ? 'V2' : 'V1') : 0;

export const MUX = block({
  type: 'MUX',
  code: 'MUX',
  group: 'analog',
  names: tr('Analog multiplexer', 'Аналоговый мульти­плексор', 'Analoog­multiplekser'),
  hint: tr(
    'S1 and S2 choose one of four values: 00 is V1, 01 is V2, 10 is V3, 11 is V4. Without En it gives 0.',
    'S1 и S2 выбирают одно из четырёх значений: 00 это V1, 01 это V2, 10 это V3, 11 это V4. Без En даёт 0.',
    'S1 ja S2 valivad ühe neljast väärtusest: 00 on V1, 01 on V2, 10 on V3, 11 on V4. Ilma En-ita annab 0.',
  ),
  pins: [
    EN_WORD,
    pin('S1', 'S1', tr('S1: choice', 'S1: выбор', 'S1: valik')),
    pin('S2', 'S2', tr('S2: choice', 'S2: выбор', 'S2: valik')),
  ],
  params: [operand('V1', 0), operand('V2', 250), operand('V3', 500), operand('V4', 1000)],
  out: 'number',
  icon: 'M34 18v44l12-12v-20z',
  picture: { d: `${TWO}M16 10h5M16 15h5M16 21h5M16 26h5M21 8v20l8-6v-8zM29 18h5` },
  isSource: true,
  words: ({ own }) => [`${own('V1')} / ${own('V2')}`, `${own('V3')} / ${own('V4')}`],
  work: givingNow(multiplexer),
  logo: { name: 'AnalogMuxBlock', amounts: { fP1: 'V1', fP2: 'V2', fP3: 'V3', fP4: 'V4' } },
});
