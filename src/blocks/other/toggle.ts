import { block, choice, RESET, SET, TRG_WORD, TWO, tr } from '../kit.ts';
import { type BlockWork, rising } from '../work.ts';

const work = (): BlockWork => {
  const presses = rising();
  let out = false;
  return {
    step: ({ on, param }) => {
      const [s, r] = [on('S'), on('R')];
      const isEdge = presses(on('Trg'));
      if (s || r) out = s && (!r || param('way') === 1);
      else if (isEdge) out = !out;
      return out;
    },
  };
};

export const TOGGLE = block({
  type: 'TOGGLE',
  code: 'TOGGLE',
  group: 'other',
  names: tr('Pulse relay', 'Импульсное реле', 'Impulssrelee'),
  hint: tr(
    'Every press changes it over: on, off, on. S switches on, R switches off.',
    'Каждое нажатие переключает: включено, выключено, включено. S включает, R выключает.',
    'Iga vajutus lülitab ümber: sees, väljas, sees. S lülitab sisse, R välja.',
  ),
  pins: [TRG_WORD, SET, RESET],
  params: [
    choice('way', 0, tr('When S and R are both 1', 'Если на S и R сразу 1', 'Kui S ja R on korraga 1'), [
      tr('R wins', 'Сильнее R', 'Võidab R'),
      tr('S wins', 'Сильнее S', 'Võidab S'),
    ]),
  ],
  icon: 'M26 54h6v-24h12v24h6',
  picture: { d: `${TWO}M17 23h5v-9h6v9h5` },
  work,
  logo: { name: 'PulseRelayBlock' },
});
