import { block, ONE, referred, tr } from '../kit.ts';
import { AX, limits, SCALE } from '../numbers.ts';
import { comparing, scaled } from '../work.ts';

export const TRIG = block({
  type: 'TRIG',
  code: 'TRIG',
  group: 'analog',
  names: tr('Analog threshold trigger', 'Аналоговый пороговый выключатель', 'Analoogne lävilüliti'),
  hint: tr(
    'On when the value Ax × A + B is more than "On", off when it is "Off" or less. When "On" is less than "Off", it is on between them.',
    'Включается, когда значение Ax × A + B больше числа «Включить», выключается, когда оно «Выключить» или меньше. Если «Включить» меньше, чем «Выключить», включён между ними.',
    'Lülitub sisse, kui väärtus Ax × A + B on üle „Sisse“, välja, kui see on „Välja“ või alla selle. Kui „Sisse“ on väiksem kui „Välja“, on sees nende vahel.',
  ),
  pins: [AX],
  params: [
    referred(limits('on', 500, tr('On, more than', 'Включить, больше', 'Sisse, üle'))),
    referred(limits('off', 400, tr('Off, up to', 'Выключить до', 'Välja, kuni'))),
    ...SCALE,
  ],
  icon: 'M12 56l16-30h20M12 40h36',
  picture: { d: `${ONE}M16 26l8-14h10M16 19h18` },
  reads: 'number',
  isSource: true,
  words: ({ limits, scale }) => [limits(), ...scale()],
  work: comparing(
    (i) => scaled(i, 'Ax'),
    ({ param }) => param('off'),
  ),
  logo: {
    name: 'AnalogTriggerBlock',
    amounts: { fOnTrigger: 'on', fOffTrigger: 'off' },
    hasScale: true,
    twins: { on: ['fTrigger'], off: ['fLowTrigger'] },
  },
});
