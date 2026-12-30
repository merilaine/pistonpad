import { block, choice, EN, ONE, tr } from '../kit.ts';
import { type BlockWork, rising } from '../work.ts';

/** A switch stays, a button gives a pulse of one cycle. Without a signal at En nothing comes out */
const work = (): BlockWork => {
  const presses = rising();
  return {
    step: ({ on, param, pressed }) => {
      const isEdge = presses(pressed);
      return on('En') && (param('way') === 1 ? pressed !== (param('start') === 1) : isEdge);
    },
  };
};

export const SOFTKEY = block({
  type: 'SOFTKEY',
  code: 'SOFTKEY',
  group: 'other',
  names: tr('Switch in the program', 'Программный выключатель', 'Programmi­lüliti'),
  hint: tr(
    'A switch inside the program, or a button that gives one short pulse. In the simulation click the block. It works only while En is 1, so join En with something, HI for example.',
    'Выключатель внутри программы или кнопка, которая даёт один короткий импульс. В симуляции щёлкни по блоку. Работает, только пока на En 1, поэтому подключи En, например к HI.',
    'Lüliti programmi sees või nupp, mis annab ühe lühikese impulsi. Simulatsioonis klõpsa plokil. Töötab ainult siis, kui En on 1, seega ühenda En näiteks plokiga HI.',
  ),
  pins: [EN],
  params: [
    choice('way', 1, tr('Kind', 'Вид', 'Liik'), [
      tr('Button', 'Кнопка', 'Nupp'),
      tr('Switch', 'Выключатель', 'Lüliti'),
    ]),
    choice('start', 0, tr('At the start', 'В начале', 'Alguses'), [
      tr('Off', 'Выключен', 'Väljas'),
      tr('On', 'Включён', 'Sees'),
    ]),
  ],
  icon: 'M10 44h12l18-15M40 44h10',
  picture: { d: `${ONE}M16 23h5l9-8M30 23h4` },
  work,
  logo: { name: 'SoftkeyBlock' },
});
