import { block, referred, TWO, tr } from '../kit.ts';
import { AX_WORD, limits, numberPin, SCALE } from '../numbers.ts';
import { comparing, scaled } from '../work.ts';

const AY = numberPin('Ay', 'Ay', tr('Ay: second value', 'Ay: второе значение', 'Ay: teine väärtus'));

export const CMP = block({
  type: 'CMP',
  code: 'CMP',
  group: 'analog',
  names: tr('Analog comparator', 'Аналоговый компаратор', 'Analoogne võrdleja'),
  hint: tr(
    'Compares the difference Ax − Ay with the thresholds. On when it is more than "On", off when it is "Off" or less. When "On" is less than "Off", it is on between them.',
    'Сравнивает разность Ax − Ay с порогами. Включается, когда она больше числа «Включить», выключается, когда она «Выключить» или меньше. Если «Включить» меньше, чем «Выключить», включён между ними.',
    'Võrdleb vahet Ax − Ay lävedega. Lülitub sisse, kui see on üle „Sisse“, välja, kui see on „Välja“ või alla selle. Kui „Sisse“ on väiksem kui „Välja“, on sees nende vahel.',
  ),
  pins: [AX_WORD, AY],
  params: [
    referred(limits('on', 0, tr('On, more than', 'Включить, больше', 'Sisse, üle'))),
    referred(limits('off', 0, tr('Off, up to', 'Выключить до', 'Välja, kuni'))),
    ...SCALE,
  ],
  mark: 'A–B',
  markX: 42,
  picture: { d: TWO, mark: 'A–B', size: 10.5, y: 22 },
  reads: 'number',
  isSource: true,
  words: ({ limits, scale }) => [limits(), ...scale()],
  work: comparing(
    (i) => scaled(i, 'Ax') - scaled(i, 'Ay'),
    ({ param }) => param('off'),
  ),
  logo: {
    name: 'AnalogComparatorBlock',
    amounts: { fOnTrigger: 'on', fOffTrigger: 'off' },
    hasScale: true,
    twins: { on: ['fOn', 'fTrigger'], off: ['fOff'] },
  },
});
