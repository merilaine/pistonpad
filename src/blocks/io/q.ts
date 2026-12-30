import { block, ONE, ONE_PIN, tr } from '../kit.ts';

export const Q = block({
  type: 'Q',
  code: 'Q',
  group: 'io',
  names: tr('Output', 'Выход', 'Väljund'),
  hint: tr(
    'Gives +24 V to the terminal of the module while its input is 1. Its signal can go on into the program.',
    'Даёт +24 В на клемму модуля, пока на входе 1. Его сигнал можно вести дальше в программу.',
    'Annab mooduli klemmile +24 V, kuni sisendil on 1. Selle signaali saab viia programmis edasi.',
  ),
  pins: ONE_PIN,
  picture: { d: ONE, mark: 'Q' },
  logo: { name: 'OutputBlock' },
});
