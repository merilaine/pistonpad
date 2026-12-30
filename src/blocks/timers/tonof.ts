import { block, ONE, TRG, time, tr } from '../kit.ts';
import { type BlockWork, ENOUGH } from '../work.ts';

const work = (): BlockWork => {
  let [waited, out] = [0, false];
  return {
    step: ({ on, param, dt }) => {
      const trg = on('Trg');
      waited = trg === out ? 0 : waited + dt;
      if (trg !== out && waited - dt >= param(trg ? 'TH' : 'TL') - ENOUGH) {
        out = trg;
        waited = 0;
      }
      return out;
    },
    reading: () => (waited > 0 ? waited : undefined),
  };
};

export const TONOF = block({
  type: 'TONOF',
  code: 'TON/TOF',
  group: 'timers',
  names: tr('On- and off-delay', 'Задержка включения и выключения', 'Sisse- ja väljalülitus­viide'),
  hint: tr(
    'Switches on after the time TH and switches off after the time TL.',
    'Включается через время TH, выключается через время TL.',
    'Lülitub sisse aja TH pärast ja välja aja TL pärast.',
  ),
  pins: [TRG],
  params: [
    time('TH', 1, tr('Delay on, TH', 'Задержка включения, TH', 'Sisselülitusviide, TH')),
    time('TL', 1, tr('Delay off, TL', 'Задержка выключения, TL', 'Väljalülitusviide, TL')),
  ],
  icon: 'M10 24h6v-14h18v14h16M10 50h14v-14h20v14h6',
  picture: { d: `${ONE}M16 15h3v-6h8v6h7M16 28h7v-6h8v6h3` },
  reads: 'time',
  isSource: true,
  words: ({ time }) => [`${time('TH')} / ${time('TL')}`],
  work,
  logo: { name: 'OnOffDelayBlock', times: { fHTimer: 'TH', fLTimer: 'TL' } },
});
