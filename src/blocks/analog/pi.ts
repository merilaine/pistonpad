import { block, choice, number, pin, RESET, referred, TWO, time, tr } from '../kit.ts';
import { numberPin, SCALE } from '../numbers.ts';
import { type BlockWork, between, ENOUGH, giving, scaled, whole } from '../work.ts';

/** The controller counts so often, seconds */
const PI_S = 0.5;

/** 99:59 minutes switch the integral off */
const NO_INTEGRAL_S = 5999;

const work = (): BlockWork => {
  let [out, sum, late, wasAuto] = [0, 0, PI_S, false];
  return giving((i) => {
    const { on, param, dt } = i;
    late += dt;
    if (on('R')) {
      [out, sum, wasAuto] = [0, 0, false];
      return out;
    }
    if (!on('AM')) {
      wasAuto = false;
      sum = between(param('Mq'), 0, 1000);
      out = whole(sum);
      return out;
    }
    if (wasAuto && late < PI_S - ENOUGH) return out;
    // it goes on evenly from the value given by hand
    if (!wasAuto) sum = out;
    [wasAuto, late] = [true, 0];
    const value = between(scaled(i, 'PV'), param('min'), param('max'));
    const error = (param('SP') - value) * (param('way') === 1 ? -1 : 1);
    const gain = param('KC');
    const part = gain * error;
    if (param('TI') < NO_INTEGRAL_S) sum += (gain || 1) * (PI_S / Math.max(PI_S, param('TI'))) * error;
    // the sum waits at the ends: otherwise it would need long to come back
    if (part + sum > 1000) sum = between(1000 - part, 0, 1000);
    else if (part + sum < 0) sum = between(-part, 0, 1000);
    out = whole(between(part + sum, 0, 1000));
    return out;
  });
};

export const PI = block({
  type: 'PI',
  code: 'PI',
  group: 'analog',
  names: tr('PI controller', 'ПИ-регулятор', 'PI-regulaator'),
  hint: tr(
    'Holds the value PV at the set point SP: gives more when PV is too small. A/M = 1 is automatic, 0 gives the number Mq. R gives 0. It counts anew every half a second.',
    'Держит значение PV на уставке SP: даёт больше, когда PV мало. A/M = 1 автоматика, 0 выдаёт число Mq. R даёт 0. Считает заново каждые полсекунды.',
    'Hoiab väärtust PV seadeväärtusel SP: annab rohkem, kui PV on väike. A/M = 1 on automaatika, 0 annab arvu Mq. R annab 0. Arvutab iga poole sekundi järel.',
  ),
  pins: [
    pin('AM', 'A/M', tr('A/M: automatic', 'A/M: автоматика', 'A/M: automaatika')),
    RESET,
    numberPin('PV', 'PV', tr('PV: measured value', 'PV: измеренное значение', 'PV: mõõdetud väärtus')),
  ],
  params: [
    referred(number('SP', 500, -10_000, 20_000, tr('Set point, SP', 'Уставка, SP', 'Seadeväärtus, SP'))),
    { ...number('KC', 1, 0, 99.99, tr('Gain, KC', 'Усиление, KC', 'Võimendus, KC')), digits: 2 },
    { ...time('TI', 10, tr('Integral time, TI', 'Время интеграла, TI', 'Integraali aeg, TI')), least: 1 },
    choice('way', 0, tr('Direction', 'Направление', 'Suund'), [
      tr('+: PV too small, more', '+: PV мало, даёт больше', '+: PV väike, annab rohkem'),
      tr('−: PV too small, less', '−: PV мало, даёт меньше', '−: PV väike, annab vähem'),
    ]),
    referred(number('Mq', 0, 0, 1000, tr('By hand, Mq', 'Вручную, Mq', 'Käsitsi, Mq'))),
    number('min', 0, -10_000, 20_000, tr('Least PV', 'Наименьшее PV', 'Vähim PV')),
    number('max', 1000, -10_000, 20_000, tr('Greatest PV', 'Наибольшее PV', 'Suurim PV')),
    ...SCALE,
  ],
  out: 'number',
  mark: 'PI',
  markX: 45,
  picture: { d: TWO, mark: 'PI' },
  isSource: true,
  words: ({ own, time }) => [`SP ${own('SP')}`, `KC ${own('KC')}`, `TI ${time('TI')}`],
  work,
  logo: {
    name: 'PIDBlock',
    times: { fIntegralTimer: 'TI' },
    amounts: { fSetpoint: 'SP', fManualOutput: 'Mq' },
    hasScale: true,
  },
});
