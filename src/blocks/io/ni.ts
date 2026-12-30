import { block, OUT, tr } from '../kit.ts';

export const NI = block({
  type: 'NI',
  code: 'NI',
  group: 'io',
  names: tr('Network input', 'Сетевой вход', 'Võrgusisend'),
  hint: tr(
    'Takes the signal of the network output with the same number in another module: NI3 is NQ3 there. In the simulation it can also be clicked.',
    'Берёт сигнал сетевого выхода с тем же номером в другом модуле: NI3 это NQ3 там. В симуляции по нему можно и щёлкнуть.',
    'Võtab teise mooduli sama numbriga võrguväljundi signaali: NI3 on seal NQ3. Simulatsioonis saab sellel ka klõpsata.',
  ),
  picture: { d: OUT, mark: 'NI', size: 12 },
  howMany: 64,
  logo: { name: 'NetworkNodeBlock' },
});
