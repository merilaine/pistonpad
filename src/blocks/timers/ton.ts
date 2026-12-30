import { block, ONE, T, TRG, tr } from '../kit.ts';
import { type BlockWork, ENOUGH } from '../work.ts';

const work = (): BlockWork => {
  let [waited, was, out] = [0, false, false];
  return {
    step: ({ on, param, dt }) => {
      const trg = on('Trg');
      waited = trg && was ? waited + dt : 0;
      was = trg;
      out = trg && waited >= param('T') - ENOUGH;
      return out;
    },
    reading: () => (was && !out ? waited : undefined),
  };
};

export const TON = block({
  type: 'TON',
  code: 'TON',
  group: 'timers',
  names: tr('On-delay', 'Задержка включения', 'Sisselülitus­viide'),
  hint: tr(
    'Switches on when the input has been 1 for the time T. Switches off together with the input.',
    'Включается, когда на входе 1 дольше времени T. Выключается вместе со входом.',
    'Lülitub sisse, kui sisend on olnud 1 aja T. Lülitub välja koos sisendiga.',
  ),
  pins: [TRG],
  params: [T(2)],
  icon: 'M10 24h6v-14h28v14h6M10 50h20v-14h14v14h6',
  picture: { d: `${ONE}M16 15h3v-6h12v6h3M16 28h9v-6h6v6h3` },
  reads: 'time',
  isTimeInside: true,
  isSource: true,
  words: ({ time }) => [time('T')],
  work,
  logo: { name: 'OnDelayBlock', times: { fTimer: 'T' } },
});
