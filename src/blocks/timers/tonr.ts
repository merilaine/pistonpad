import { block, RESET, T, TRG, TWO, tr } from '../kit.ts';
import { type BlockWork, ENOUGH, rising } from '../work.ts';

const work = (): BlockWork => {
  const starts = rising();
  let [waited, runs, out] = [0, false, false];
  return {
    step: ({ on, param, dt }) => {
      if (runs) waited += dt;
      // another signal does not change the time that runs
      if (starts(on('Trg')) && !out && !runs) [runs, waited] = [true, 0];
      if (on('R')) [runs, out] = [false, false];
      if (runs && waited >= param('T') - ENOUGH) [runs, out] = [false, true];
      return out;
    },
    reading: () => (runs ? waited : undefined),
  };
};

export const TONR = block({
  type: 'TONR',
  code: 'TONR',
  group: 'timers',
  names: tr('On-delay with memory', 'Задержка включения с памятью', 'Mäluga sisselülitus­viide'),
  hint: tr(
    'One pulse starts the time T, then the output switches on and stays on until R.',
    'Один импульс запускает время T, потом выход включается и держится до сброса R.',
    'Üks impulss käivitab aja T, siis lülitub väljund sisse ja püsib kuni R-ini.',
  ),
  pins: [TRG, RESET],
  params: [T(2)],
  icon: 'M10 24h6v-14h8v14h26M10 50h20v-14h20',
  picture: { d: `${TWO}M16 15h3v-6h4v6h11M16 28h9v-6h9` },
  reads: 'time',
  isTimeInside: true,
  isSource: true,
  words: ({ time }) => [time('T')],
  work,
  logo: { name: 'RetentiveOnDelayBlock', times: { fTimer: 'T' } },
});
