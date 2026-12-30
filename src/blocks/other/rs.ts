import { block, RESET, SET, TWO, tr } from '../kit.ts';
import type { BlockWork } from '../work.ts';

const work = (): BlockWork => {
  let out = false;
  return {
    step: ({ on }) => {
      if (on('S')) out = true;
      if (on('R')) out = false;
      return out;
    },
  };
};

export const RS = block({
  type: 'RS',
  code: 'RS',
  group: 'other',
  names: tr('Latching relay', 'Реле с само­блокировкой', 'Isehoidega relee'),
  hint: tr(
    'S switches on, R switches off, between them it remembers. When both are 1, R wins.',
    'S включает, R выключает, между ними помнит. Если на обоих 1, сильнее R.',
    'S lülitab sisse, R välja, vahepeal jätab meelde. Kui mõlemad on 1, võidab R.',
  ),
  pins: [SET, RESET],
  mark: 'RS',
  markX: 34,
  picture: { d: TWO, mark: 'RS' },
  work,
  logo: { name: 'LatchingRelayBlock' },
});
