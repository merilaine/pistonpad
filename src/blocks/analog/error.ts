import { block, choice, number, RESET, TWO, tr } from '../kit.ts';
import { EN_WORD } from '../numbers.ts';
import type { BlockWork } from '../work.ts';

const work = (): BlockWork => {
  let out = false;
  return {
    step: ({ on, param, faultOf }) => {
      const { byZero, tooGreat } = faultOf('math');
      const mode = param('mode');
      const isWrong = on('En') && ((byZero && mode !== 1) || (tooGreat && mode !== 0));
      if (isWrong) out = true;
      else if (param('erase') === 1) out = false;
      if (on('R')) out = false;
      return out;
    },
  };
};

export const ERROR = block({
  type: 'ERROR',
  code: 'ERROR',
  group: 'analog',
  names: tr('Mathematic instruction error', 'Ошибка арифме­тической инструкции', 'Aritmeetika viga'),
  hint: tr(
    'Switches on when the chosen block MATH has divided by zero or got too great a number.',
    'Включается, когда выбранный блок MATH поделил на ноль или получил слишком большое число.',
    'Lülitub sisse, kui valitud plokk MATH jagas nulliga või sai liiga suure arvu.',
  ),
  pins: [EN_WORD, RESET],
  params: [
    { ...number('math', 0, 0, 0, tr('Block MATH', 'Блок MATH', 'Plokk MATH')), kind: 'block' },
    choice('mode', 2, tr('Error', 'Ошибка', 'Viga'), [
      tr('Division by zero', 'Деление на ноль', 'Nulliga jagamine'),
      tr('Too great a number', 'Слишком большое число', 'Liiga suur arv'),
      tr('Any of the two', 'Любая из двух', 'Kumbki neist'),
    ]),
    choice('erase', 1, tr('Switches off', 'Выключается', 'Lülitub välja'), [
      tr('Only by R', 'Только по R', 'Ainult R-iga'),
      tr('By itself', 'Сам', 'Ise'),
    ]),
  ],
  mark: '=E',
  markX: 44,
  picture: { d: TWO, mark: '=E', size: 12 },
  words: ({ isFrom, own }) => (isFrom('math') ? [own('math')] : []),
  work,
  logo: { name: 'MathDetectionBlock' },
});
