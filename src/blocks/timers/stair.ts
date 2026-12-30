import { block, ONE, T, TRG, tr, WARN } from '../kit.ts';
import { type BlockWork, ENOUGH, isWarning, rising } from '../work.ts';

const work = (): BlockWork => {
  const starts = rising();
  let [passed, runs] = [0, false];
  return {
    step: (i) => {
      const trg = i.on('Trg');
      if (starts(trg)) runs = true;
      passed = trg || !runs ? 0 : passed + i.dt;
      const left = i.param('T') - passed;
      if (left <= ENOUGH) runs = false;
      return runs && !isWarning(left, i);
    },
    reading: () => (runs && passed > 0 ? passed : undefined),
  };
};

export const STAIR = block({
  type: 'STAIR',
  code: 'STAIR',
  group: 'timers',
  names: tr('Stairway light switch', 'Выключатель света на лестнице', 'Trepi­valgustuse lüliti'),
  hint: tr(
    'A press switches the light on for the time T. Before the end it goes off for a moment as a warning.',
    'Нажатие включает свет на время T. Перед концом свет мигнёт и предупредит.',
    'Vajutus lülitab valguse ajaks T sisse. Enne lõppu vilgub see hoiatuseks.',
  ),
  pins: [TRG],
  params: [T(10), ...WARN],
  icon: 'M12 52h9v-13h10v-13h10v-13h9',
  picture: { d: `${ONE}M17 28h5v-6h5v-6h6v-6` },
  reads: 'time',
  isSource: true,
  words: ({ time }) => [time('T')],
  work,
  logo: { name: 'StairsSwitchBlock', times: { fTimer: 'T', fTimerToWarning: 'TW', fWarningTimer: 'TWL' } },
});
