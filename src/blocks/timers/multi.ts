import { block, RESET, T, TRG, TWO, time, tr, WARN } from '../kit.ts';
import { type BlockWork, ENOUGH, isWarning, rising } from '../work.ts';

const work = (): BlockWork => {
  const starts = rising();
  let [held, passed] = [0, 0];
  let mode: 'off' | 'held' | 'runs' | 'stays' = 'off';
  return {
    step: (i) => {
      const trg = i.on('Trg');
      if (starts(trg)) [mode, held, passed] = [mode === 'off' ? 'held' : 'off', 0, 0];
      else if (mode === 'held') {
        held += i.dt;
        if (held >= i.param('TL') - ENOUGH) mode = 'stays';
        else if (!trg) mode = 'runs';
      } else if (mode === 'runs') {
        passed += i.dt;
        if (passed >= i.param('T') - ENOUGH) mode = 'off';
      }
      if (i.on('R')) mode = 'off';
      return mode !== 'off' && !(mode === 'runs' && isWarning(i.param('T') - passed, i));
    },
    reading: () => (mode === 'runs' ? passed : undefined),
  };
};

export const MULTI = block({
  type: 'MULTI',
  code: 'MULTI',
  group: 'timers',
  names: tr('Multiple function switch', 'Много­функцио­нальный выключатель', 'Mitme­funktsiooniline lüliti'),
  hint: tr(
    'A short press switches on for the time T, a long one, longer than TL, for good. The next press switches off.',
    'Короткое нажатие включает на время T, долгое, дольше TL, включает насовсем. Следующее нажатие выключает.',
    'Lühike vajutus lülitab sisse ajaks T, pikk, üle TL, püsivalt. Järgmine vajutus lülitab välja.',
  ),
  pins: [TRG, RESET],
  params: [T(10), time('TL', 2, tr('Long press, TL', 'Долгое нажатие, TL', 'Pikk vajutus, TL')), ...WARN],
  icon: 'M10 22h14l16-11M40 22h10M10 50h6v-14h28v14h6',
  picture: { d: `${TWO}M18 15h5l7-5M31 15h3M16 28h3v-6h12v6h3` },
  reads: 'time',
  isSource: true,
  words: ({ time }) => [time('T')],
  work,
  logo: {
    name: 'ComfortSwitchBlock',
    times: { fHTimer: 'T', fLTimer: 'TL', fTimerToWarning: 'TW', fWarningTimer: 'TWL' },
  },
});
