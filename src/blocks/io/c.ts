import { block, OUT, tr } from '../kit.ts';

export const C = block({
  type: 'C',
  code: 'C1–C4',
  group: 'io',
  names: tr('Arrow buttons', 'Кнопки со стрелками', 'Nooleklahvid'),
  hint: tr(
    'Button of the module with an arrow. In the simulation press it at the bottom or right here.',
    'Кнопка модуля со стрелкой. В симуляции нажимай её внизу или прямо на блоке.',
    'Mooduli nooleklahv. Simulatsioonis vajuta seda all või otse plokil.',
  ),
  picture: { d: OUT, mark: 'C' },
  howMany: 4,
  logo: { name: 'KeyInputBlock' },
});
