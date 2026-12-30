import { block, EN, OFF_TIME, ON_TIME, pin, TWO, time, tr } from '../kit.ts';
import { type BlockWork, ENOUGH } from '../work.ts';

const work = (): BlockWork => {
  let [passed, was] = [0, false];
  return {
    step: ({ on, param, dt }) => {
      const length = param('TH') + param('TL');
      const en = on('En');
      passed = en && was ? passed + dt : 0;
      was = en;
      if (!en || length <= 0) return false;
      return (passed + ENOUGH) % length < param('TH') !== on('INV');
    },
  };
};

export const CLK = block({
  type: 'CLK',
  code: 'CLK',
  group: 'timers',
  names: tr('Pulse generator', 'Асинхронный генератор импульсов', 'Asünkroonne impulsi­generaator'),
  hint: tr(
    'Blinks while En is 1: on for TH, off for TL. INV turns the output round.',
    'Мигает, пока на En 1: включён TH, выключен TL. INV переворачивает выход.',
    'Vilgub, kuni En on 1: sees TH, väljas TL. INV pöörab väljundi ümber.',
  ),
  pins: [EN, pin('INV', 'INV', tr('INV: turn round', 'INV: перевернуть', 'INV: pööramine'))],
  params: [time('TH', 1, ON_TIME), time('TL', 1, OFF_TIME)],
  icon: 'M10 44v-24h9v24h9v-24h9v24h9v-24h4',
  picture: { d: `${TWO}M17 22v-8h4v8h4v-8h4v8h4v-8` },
  words: ({ time }) => [`${time('TH')} / ${time('TL')}`],
  work,
  logo: { name: 'AsymPulseGeneratorBlock', times: { fHTimer: 'TH', fLTimer: 'TL' } },
});
