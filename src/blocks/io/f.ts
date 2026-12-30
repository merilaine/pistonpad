import { block, OUT, tr } from '../kit.ts';

export const F = block({
  type: 'F',
  code: 'F1–F4',
  group: 'io',
  names: tr('Function buttons', 'Функцио­нальные кнопки', 'Funktsiooni­klahvid'),
  hint: tr(
    'Button of the module. In the simulation press it at the bottom or right here.',
    'Кнопка модуля. В симуляции нажимай её внизу или прямо на блоке.',
    'Mooduli klahv. Simulatsioonis vajuta seda all või otse plokil.',
  ),
  picture: { d: OUT, mark: 'F' },
  howMany: 4,
  logo: { name: 'TDFunctionKeyInputBlock' },
});
