import { block, MOST_PINS, number, numbered, PINS, TWO, tr } from '../kit.ts';
import { simple } from '../work.ts';

export const OTHER = block({
  type: 'OTHER',
  code: '?',
  group: 'other',
  names: tr('Block without a calculation', 'Блок без расчёта', 'Arvutuseta plokk'),
  hint: tr(
    'PistonPad does not count this block. In the simulation click it to switch its output on and off by hand.',
    'Этот блок PistonPad не считает. В симуляции щёлкай по нему, чтобы включать и выключать его выход рукой.',
    'Seda plokki PistonPad ei arvuta. Simulatsioonis klõpsa sellel, et väljundit käsitsi sisse ja välja lülitada.',
  ),
  pins: numbered,
  params: [number('pins', 0, 0, MOST_PINS, PINS.names)],
  mark: '?',
  picture: { d: TWO, mark: '?' },
  work: simple(({ pressed }) => pressed),
  logo: undefined,
});
