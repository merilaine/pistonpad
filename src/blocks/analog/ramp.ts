import { block, number, pin, referred, TWO, tr } from '../kit.ts';
import { EN_WORD, GAIN, OFFSET } from '../numbers.ts';
import { type BlockWork, between, ENOUGH, giving, HIGHEST, whole } from '../work.ts';

/** The level changes so often, seconds */
const RAMP_S = 0.1;

const work = (): BlockWork => {
  let mode: 'off' | 'start' | 'runs' | 'falls' | 'last' = 'off';
  let [level, late, wasEn, wasSt] = [0, 0, false, false];
  return giving(({ on, param, dt }) => {
    const [en, st, gain, offset] = [on('En'), on('St'), param('A'), param('B')];
    const base = param('StSp') + offset;
    if (!en) mode = 'off';
    else if (!wasEn && !st) [mode, level, late] = ['start', base, 0];
    else if (st && !wasSt && (mode === 'start' || mode === 'runs')) mode = 'falls';
    [wasEn, wasSt] = [en, st];
    if (mode === 'off') level = offset;
    else late += dt;
    // St and En have to go before it can begin again: "off" waits for the next En
    if (late >= RAMP_S - ENOUGH && mode !== 'off') {
      late = 0;
      const aim = mode === 'runs' || mode === 'start' ? Math.min(param('most'), param(on('Sel') ? 'L2' : 'L1')) : base;
      if (mode === 'last') [mode, level] = ['off', offset];
      else if (mode === 'start') mode = 'runs';
      const step = param('rate') * RAMP_S;
      if (mode === 'runs' || mode === 'falls') level += between(aim - level, -step, step);
      if (mode === 'falls' && Math.abs(level - base) < ENOUGH) mode = 'last';
    }
    return gain === 0 ? 0 : between(whole((level - offset) / gain), 0, HIGHEST);
  });
};

export const RAMP = block({
  type: 'RAMP',
  code: 'RAMP',
  group: 'analog',
  names: tr('Analog ramp', 'Аналоговая рампа', 'Analoogramp'),
  hint: tr(
    'Goes evenly to the level L1, with Sel to L2, by the given number of steps in a second. St brings it slowly down to the start level and stops. En = 0 stops at once.',
    'Плавно идёт к уровню L1, а с Sel к L2, на заданное число шагов в секунду. St плавно опускает до начального уровня и останавливает. En = 0 останавливает сразу.',
    'Läheb sujuvalt tasemeni L1, Sel korral tasemeni L2, antud sammude arvuga sekundis. St viib sujuvalt algtasemeni ja peatab. En = 0 peatab kohe.',
  ),
  pins: [
    EN_WORD,
    pin('Sel', 'Sel', tr('Sel: level L2', 'Sel: уровень L2', 'Sel: tase L2')),
    pin('St', 'St', tr('St: slow stop', 'St: плавный стоп', 'St: sujuv peatus')),
  ],
  params: [
    referred(number('L1', 1000, -10_000, 20_000, tr('Level L1', 'Уровень L1', 'Tase L1'))),
    referred(number('L2', 500, -10_000, 20_000, tr('Level L2', 'Уровень L2', 'Tase L2'))),
    number('rate', 200, 1, 10_000, tr('Steps in a second', 'Шагов в секунду', 'Samme sekundis')),
    number('StSp', 0, 0, 20_000, tr('Start level, StSp', 'Начальный уровень, StSp', 'Algtase, StSp')),
    number('most', 1000, -10_000, 20_000, tr('Highest level, MaxL', 'Высший уровень, MaxL', 'Kõrgeim tase, MaxL')),
    { ...GAIN, least: 0 },
    OFFSET,
  ],
  out: 'number',
  icon: 'M32 56h4l10-30h4',
  picture: { d: `${TWO}M16 26h4l9-14h5` },
  isSource: true,
  words: ({ own, second }) => [`${own('L1')} / ${own('L2')}`, `${own('rate')} / ${second}`],
  work,
  logo: {
    name: 'RampControlBlock',
    amounts: { fRamp1: 'L1', fRamp2: 'L2', fRate: 'rate', fMaxOutput: 'most', fStartStopOffset: 'StSp' },
    hasScale: true,
  },
});
