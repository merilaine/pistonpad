import { block, T, TWO, tr } from '../kit.ts';
import { AX_WORD, EN_WORD, limits, SCALE } from '../numbers.ts';
import { type BlockWork, between, ENOUGH, scaled } from '../work.ts';

const work = (): BlockWork => {
  let [passed, was, seen] = [0, false, 0];
  return {
    step: (i) => {
      const { on, param, dt } = i;
      const [least, most, length] = [param('min'), param('max'), param('T')];
      seen = scaled(i, 'Ax');
      const en = on('En');
      passed = en && was ? passed + dt : 0;
      was = en;
      if (!en || length <= 0 || most <= least) return false;
      const share = between((seen - least) / (most - least), 0, 1);
      return ((passed + ENOUGH) % length) + ENOUGH < share * length;
    },
    reading: () => seen,
  };
};

export const PWM = block({
  type: 'PWM',
  code: 'PWM',
  group: 'analog',
  names: tr('Pulse width modulation', 'Широтно-импульсная модуляция', 'Impulsi­laiusmodulatsioon'),
  hint: tr(
    'Turns a number into pulses: every period T it is on for the longer the greater Ax is. At "Least" it is always off, at "Greatest" always on.',
    'Превращает число в импульсы: в каждом периоде T включён тем дольше, чем больше Ax. На «Наименьшее» всегда выключен, на «Наибольшее» всегда включён.',
    'Teeb arvust impulsid: igas perioodis T on sees seda kauem, mida suurem on Ax. Väärtusel „Vähim“ alati väljas, „Suurim“ alati sees.',
  ),
  pins: [EN_WORD, AX_WORD],
  params: [
    T(4),
    limits('min', 0, tr('Least', 'Наименьшее', 'Vähim')),
    limits('max', 1000, tr('Greatest', 'Наибольшее', 'Suurim')),
    ...SCALE,
  ],
  icon: 'M31 46v-14h7v14h4v-14h4v14h4',
  picture: { d: `${TWO}M16 22v-8h6v8h2v-8h4v8h4v-8h2` },
  reads: 'number',
  words: ({ time, scale }) => [`T ${time('T')}`, ...scale()],
  work,
  logo: { name: 'PWMBlock', times: { fTimer: 'T' }, counts: { fRangeMax: 'max', fRangeMin: 'min' }, hasScale: true },
});
