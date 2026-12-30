import { block, ONE, tr } from '../kit.ts';
import { NUMBER_IN } from '../numbers.ts';

export const AQ = block({
  type: 'AQ',
  code: 'AQ',
  group: 'io',
  names: tr('Analog output', 'Аналоговый выход', 'Analoogväljund'),
  hint: tr(
    'Gives 0–10 V to the terminal: 0 is 0 V, 1000 is 10 V. Less than 0 stays 0 V, more than 1000 stays 10 V.',
    'Даёт на клемму 0–10 В: 0 это 0 В, 1000 это 10 В. Меньше 0 останется 0 В, больше 1000 останется 10 В.',
    'Annab klemmile 0–10 V: 0 on 0 V, 1000 on 10 V. Alla 0 jääb 0 V, üle 1000 jääb 10 V.',
  ),
  pins: NUMBER_IN,
  out: 'number',
  picture: { d: ONE, mark: 'AQ', size: 12 },
  logo: { name: 'AnalogOutputBlock' },
});
