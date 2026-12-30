import { block, EN, ONE, time, tr } from '../kit.ts';
import { type BlockWork, ENOUGH } from '../work.ts';

const work = (): BlockWork => {
  let [left, out, aim] = [0, false, false];
  return {
    step: ({ on, param, dt }) => {
      const en = on('En');
      if (en !== aim) [aim, left] = [en, Math.random() * param(en ? 'TH' : 'TL')];
      else left -= dt;
      if (left <= ENOUGH) out = aim;
      return out;
    },
    reading: () => (out !== aim ? Math.max(0, left) : undefined),
  };
};

export const RANDOM = block({
  type: 'RANDOM',
  code: 'RANDOM',
  group: 'timers',
  names: tr('Random generator', 'Генератор случайных импульсов', 'Juhuimpulsside generaator'),
  hint: tr(
    'Switches on after a random time up to TH and off after a random time up to TL.',
    'Включается через случайное время до TH, выключается через случайное время до TL.',
    'Lülitub sisse juhusliku aja (kuni TH) ja välja juhusliku aja (kuni TL) pärast.',
  ),
  pins: [EN],
  params: [
    time('TH', 5, tr('Longest delay on, TH', 'Самая долгая задержка включения, TH', 'Pikim sisselülitusviide, TH')),
    time('TL', 5, tr('Longest delay off, TL', 'Самая долгая задержка выключения, TL', 'Pikim väljalülitusviide, TL')),
  ],
  mark: '?',
  icon: 'M10 26h6v-14h12v14h8v-14h6v14h8',
  picture: { d: `${ONE}M16 15h3v-6h12v6h3`, mark: '?', y: 30 },
  words: ({ time }) => [`${time('TH')} / ${time('TL')}`],
  work,
  logo: { name: 'RandomBlock', times: { fHTimer: 'TH', fLTimer: 'TL' } },
});
