import { block, ONE, tr } from '../kit.ts';
import { AX, SCALE } from '../numbers.ts';
import { givingNow, scaled } from '../work.ts';

export const AMP = block({
  type: 'AMP',
  code: 'AMP',
  group: 'analog',
  names: tr('Analog amplifier', 'Аналоговый усилитель', 'Analoogvõimendi'),
  hint: tr(
    'Gives Ax × A + B. With it a signal of 0–1000 becomes bars, litres or degrees.',
    'Даёт Ax × A + B. Так из сигнала 0–1000 получаются бары, литры или градусы.',
    'Annab Ax × A + B. Nii saab signaalist 0–1000 baarid, liitrid või kraadid.',
  ),
  pins: [AX],
  params: SCALE,
  out: 'number',
  icon: 'M20 20v40l26-20z',
  picture: { d: `${ONE}M18 9v18l15-9z` },
  isSource: true,
  words: ({ scale }) => scale(),
  work: givingNow((i) => scaled(i, 'Ax')),
  logo: { name: 'AmplifierBlock', hasScale: true },
});
