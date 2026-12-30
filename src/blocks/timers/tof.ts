import { block, ONE, RESET, T, TRG, tr } from '../kit.ts';
import { type BlockWork, ENOUGH, rising } from '../work.ts';

const work = (): BlockWork => {
  const starts = rising();
  let [waited, out, runs] = [0, false, false];
  return {
    step: ({ on, param, dt }) => {
      const trg = on('Trg');
      if (starts(trg)) out = true;
      runs = out && !trg;
      waited = runs ? waited + dt : 0;
      if (on('R') || (runs && waited >= param('T') - ENOUGH)) out = false;
      return out;
    },
    reading: () => (runs && out ? waited : undefined),
  };
};

export const TOF = block({
  type: 'TOF',
  code: 'TOF',
  group: 'timers',
  names: tr('Off-delay', 'Задержка выключения', 'Väljalülitus­viide'),
  hint: tr(
    'Switches on at once. Switches off when the time T has passed after the input.',
    'Включается сразу. Выключается через время T после входа.',
    'Lülitub sisse kohe. Lülitub välja aja T pärast sisendit.',
  ),
  pins: [TRG, RESET],
  params: [T(2)],
  icon: 'M10 24h6v-14h14v14h20M10 50h6v-14h28v14h6',
  picture: { d: `${ONE}M16 15h3v-6h6v6h9M16 28h3v-6h12v6h3` },
  reads: 'time',
  isTimeInside: true,
  isSource: true,
  words: ({ time }) => [time('T')],
  work,
  logo: { name: 'OffDelayBlock', times: { fTimer: 'T' } },
});
