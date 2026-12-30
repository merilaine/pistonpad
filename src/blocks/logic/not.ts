import { block, ONE, ONE_PIN, tr, turned } from '../kit.ts';
import { simple } from '../work.ts';

export const NOT = block({
  type: 'NOT',
  code: 'NOT',
  group: 'logic',
  names: tr('NOT', 'НЕ', 'EI'),
  hint: tr(
    'Turns the signal round: 1 out of 0.',
    'Переворачивает сигнал: из 0 делает 1.',
    'Pöörab signaali: 0-st saab 1.',
  ),
  pins: ONE_PIN,
  isInverted: true,
  mark: '1',
  picture: { d: turned(ONE), mark: '1' },
  work: simple(({ on }) => !on('1')),
  logo: { name: 'NotBlock' },
});
