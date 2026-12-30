import { block, ONE, tr } from '../kit.ts';
import { AX, limits, SCALE } from '../numbers.ts';
import { comparing, scaled } from '../work.ts';

export const DIFF = block({
  type: 'DIFF',
  code: 'DIFF',
  group: 'analog',
  names: tr('Analog differential trigger', 'Аналоговый диффе­ренци­альный выключатель', 'Analoogne diferents­lüliti'),
  hint: tr(
    'Like TRIG, but the second threshold is "On" plus the difference Δ. With a negative Δ it switches off lower than on.',
    'Как TRIG, но второй порог это «Включить» плюс разница Δ. С отрицательной Δ выключается ниже, чем включился.',
    'Nagu TRIG, aga teine lävi on „Sisse“ pluss vahe Δ. Negatiivse Δ korral lülitub välja madalamal kui sisse.',
  ),
  pins: [AX],
  params: [
    limits('on', 500, tr('On', 'Включить', 'Sisse')),
    limits('delta', -100, tr('Difference, Δ', 'Разница, Δ', 'Vahe, Δ')),
    ...SCALE,
  ],
  icon: 'M12 56l18-34l18 34M12 32h36M12 46h36',
  picture: { d: `${ONE}M16 27l9-16l9 16M16 14h18M16 21h18` },
  reads: 'number',
  isSource: true,
  words: ({ own, scale }) => [`${own('on')}, Δ ${own('delta')}`, ...scale()],
  work: comparing(
    (i) => scaled(i, 'Ax'),
    ({ param }) => param('on') + param('delta'),
  ),
  logo: { name: 'AnalogDeltaTriggerBlock', amounts: { fOnTrigger: 'on' }, hasScale: true, twins: { on: ['fTrigger'] } },
});
