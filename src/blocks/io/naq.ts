import { block, ONE, tr } from '../kit.ts';
import { NUMBER_IN } from '../numbers.ts';

export const NAQ = block({
  type: 'NAQ',
  code: 'NAQ',
  group: 'io',
  names: tr('Analog network output', 'Аналоговый сетевой выход', 'Analoogvõrguväljund'),
  hint: tr(
    'Gives its number to the analog network inputs with the same number in the other modules of the circuit.',
    'Отдаёт число аналоговым сетевым входам с тем же номером в других модулях схемы.',
    'Annab arvu skeemi teiste moodulite sama numbriga analoogvõrgusisenditele.',
  ),
  pins: NUMBER_IN,
  out: 'number',
  picture: { d: ONE, mark: 'NAQ', size: 9 },
  howMany: 16,
  logo: { name: 'SAnalogOutputBlock' },
});
