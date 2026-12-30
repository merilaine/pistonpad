import { block, ONE, tr } from '../kit.ts';
import { NUMBER_IN } from '../numbers.ts';

export const AM = block({
  type: 'AM',
  code: 'AM',
  group: 'io',
  names: tr('Analog flag', 'Аналоговый флаг', 'Analoogne mälu'),
  hint: tr(
    'Passes a number on inside the program, one cycle later. One flag can stand in several places.',
    'Передаёт число внутри программы, на один цикл позже. Один флаг можно поставить в нескольких местах.',
    'Annab arvu programmi sees edasi, ühe tsükli võrra hiljem. Sama mälu võib olla mitmes kohas.',
  ),
  pins: NUMBER_IN,
  out: 'number',
  picture: { d: ONE, mark: 'AM', size: 12 },
  howMany: 64,
  logo: { name: 'AnalogMarkerBlock' },
});
