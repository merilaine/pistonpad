import { block, ONE, ONE_PIN, tr } from '../kit.ts';

export const M = block({
  type: 'M',
  code: 'M',
  group: 'io',
  names: tr('Flag', 'Флаг', 'Mälubitt'),
  hint: tr(
    'Passes the signal on inside the program, one cycle later. One flag can stand in several places. M8 is 1 in the first cycle after the start.',
    'Передаёт сигнал внутри программы, на один цикл позже. Один флаг можно поставить в нескольких местах. M8 равен 1 в первом цикле после пуска.',
    'Annab signaali programmi sees edasi, ühe tsükli võrra hiljem. Sama mälubitt võib olla mitmes kohas. M8 on 1 esimeses tsüklis pärast käivitust.',
  ),
  pins: ONE_PIN,
  picture: { d: ONE, mark: 'M' },
  howMany: 64,
  logo: { name: 'MarkerBlock' },
});
