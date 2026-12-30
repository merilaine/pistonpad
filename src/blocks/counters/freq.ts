import { block, number, ONE, pin, time, tr } from '../kit.ts';
import { type BlockWork, ENOUGH, rising } from '../work.ts';

const work = (): BlockWork => {
  const counts = rising();
  let [passed, count, last, out] = [0, 0, 0, false];
  return {
    step: ({ on, param, dt }) => {
      passed += dt;
      if (counts(on('Fre'))) count++;
      if (passed >= param('T') - ENOUGH) {
        [last, count, passed] = [count, 0, 0];
        const [high, low] = [param('on'), param('off')];
        if (high < low) out = last >= high && last < low;
        else if (last > high) out = true;
        else if (last <= low) out = false;
      }
      return out;
    },
    reading: () => last,
  };
};

export const FREQ = block({
  type: 'FREQ',
  code: 'FREQ',
  group: 'counters',
  names: tr('Threshold switch by frequency', 'Пороговый выключатель по частоте', 'Sageduse lävilüliti'),
  hint: tr(
    'Counts pulses during the time T. On when there are more than "On", off when there are "Off" or less.',
    'Считает импульсы за время T. Включается, когда их больше числа «Включить», выключается, когда их «Выключить» или меньше.',
    'Loeb impulsse aja T jooksul. Lülitub sisse, kui neid on rohkem kui „Sisse“, välja, kui neid on „Välja“ või vähem.',
  ),
  pins: [pin('Fre', '', tr('Fre: pulses', 'Fre: импульсы', 'Fre: impulsid'))],
  params: [
    number('on', 5, 0, 9999, tr('On, more than', 'Включить, больше', 'Sisse, rohkem kui')),
    number('off', 3, 0, 9999, tr('Off, up to', 'Выключить до', 'Välja, kuni')),
    time('T', 1, tr('Counts during, T', 'Считать за время, T', 'Loendusaeg, T')),
  ],
  icon: 'M12 52l18-36l18 36',
  picture: { d: `${ONE}M17 24l8-11l8 11` },
  reads: 'count',
  isSource: true,
  words: ({ limits, time }) => [`${limits()}, ${time('T')}`],
  work,
  logo: { name: 'TriggerBlock', times: { fTimeInterval: 'T' }, counts: { fOnThreshold: 'on', fOffThreshold: 'off' } },
});
