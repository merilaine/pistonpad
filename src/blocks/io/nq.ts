import { block, ONE, ONE_PIN, tr } from '../kit.ts';

export const NQ = block({
  type: 'NQ',
  code: 'NQ',
  group: 'io',
  names: tr('Network output', 'Сетевой выход', 'Võrguväljund'),
  hint: tr(
    'Gives its signal to the network inputs with the same number in the other modules of the circuit.',
    'Отдаёт сигнал сетевым входам с тем же номером в других модулях схемы.',
    'Annab signaali skeemi teiste moodulite sama numbriga võrgusisenditele.',
  ),
  pins: ONE_PIN,
  picture: { d: ONE, mark: 'NQ', size: 12 },
  howMany: 64,
  logo: { name: 'SOutputBlock' },
});
