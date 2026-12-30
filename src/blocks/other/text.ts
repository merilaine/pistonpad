import { block, choice, EN, ONE, tr } from '../kit.ts';
import type { BlockWork } from '../work.ts';

/** While En is 1 the text is shown. With a confirmation it waits for a click, which counts only when En is 0 again */
const work = (): BlockWork => {
  let isShown = false;
  return {
    step: ({ on, param, pressed }) => {
      if (on('En')) isShown = true;
      else if (param('ack') === 0 || pressed) isShown = false;
      return isShown;
    },
  };
};

export const TEXT = block({
  type: 'TEXT',
  code: 'TEXT',
  group: 'other',
  names: tr('Message text', 'Текст сообщения', 'Teatetekst'),
  hint: tr(
    'Shows its text while En is 1, the output is 1 for as long. With a confirmation it stays until you click the block.',
    'Показывает свой текст, пока на En 1, столько же на выходе 1. С подтверждением остаётся, пока не щёлкнешь по блоку.',
    'Näitab oma teksti, kuni En on 1, sama kaua on väljund 1. Kinnitusega jääb alles, kuni klõpsad plokil.',
  ),
  pins: [EN],
  params: [
    choice('ack', 0, tr('Confirmation', 'Подтверждение', 'Kinnitus'), [
      tr('Not needed', 'Не нужно', 'Pole vaja'),
      tr('Click the block', 'Щелчок по блоку', 'Klõps plokil'),
    ]),
  ],
  icon: 'M12 24h36M12 36h36M12 48h22',
  picture: { d: `${ONE}M17 11h16M17 17h16M17 23h10` },
  words: ({ message }) => message,
  work,
  logo: { name: 'MessageBlock' },
});
