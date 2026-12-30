import { block, OUT, tr } from '../kit.ts';

export const NAI = block({
  type: 'NAI',
  code: 'NAI',
  group: 'io',
  names: tr('Analog network input', 'Аналоговый сетевой вход', 'Analoogvõrgusisend'),
  hint: tr(
    'Takes the number of the analog network output with the same number in another module. Without one it is set by a slider in the simulation.',
    'Берёт число аналогового сетевого выхода с тем же номером в другом модуле. Если его нет, число задаётся ползунком в симуляции.',
    'Võtab teise mooduli sama numbriga analoogvõrguväljundi arvu. Kui seda pole, seatakse arv simulatsioonis liuguriga.',
  ),
  out: 'number',
  picture: { d: OUT, mark: 'NAI', size: 9 },
  howMany: 32,
  logo: { name: 'AnalogNetworkNodeBlock' },
});
