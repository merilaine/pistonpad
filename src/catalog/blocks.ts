import type { Lang, Translated } from '../i18n/lang.ts';
import { ANALOG } from './analogBlocks.ts';
import {
  BLOCK_GROUPS,
  type BlockDef,
  type BlockType,
  block,
  choice,
  clock,
  DIR,
  date,
  days,
  EN,
  IN,
  MOST_PINS,
  number,
  numbered,
  OFF_TIME,
  ON_TIME,
  ONE,
  ONE_PIN,
  OUT,
  type ParamDef,
  PINS,
  pin,
  REGISTER,
  RESET,
  referred,
  SET,
  T,
  TRG,
  TRG_WORD,
  TWO,
  time,
  tr,
  turned,
  WARN,
} from './blockKit.ts';

export type { BlockDef, BlockGroup, BlockType, ParamDef, ParamId, PinDef } from './blockKit.ts';
export { BLOCK_GROUPS, BLOCK_TYPES, PARAM_IDS } from './blockKit.ts';

/* Blocks of the program of a logic module. How they work is in simulation/logicBlocks.ts and analogBlocks.ts */

const logic = (
  type: BlockType,
  code: string,
  names: Translated,
  hint: Translated,
  mark: string,
  isInverted: boolean,
  openIsOne: boolean,
): BlockDef =>
  block('logic', type, code, names, hint, {
    pins: numbered,
    params: [PINS],
    mark,
    t: mark,
    isInverted,
    openIsOne,
    d: isInverted ? turned(TWO) : TWO,
  });

const DIGITAL: readonly BlockDef[] = [
  // ---- inputs and outputs
  block(
    'io',
    'I',
    'I',
    tr('Input', 'Вход', 'Sisend'),
    tr(
      '1 while there is voltage at the terminal of the module.',
      'Равен 1, пока на клемме модуля есть напряжение.',
      'On 1, kuni mooduli klemmil on pinge.',
    ),
    { d: OUT, t: 'I' },
  ),
  block(
    'io',
    'Q',
    'Q',
    tr('Output', 'Выход', 'Väljund'),
    tr(
      'Gives +24 V to the terminal of the module while its input is 1. Its signal can go on into the program.',
      'Даёт +24 В на клемму модуля, пока на входе 1. Его сигнал можно вести дальше в программу.',
      'Annab mooduli klemmile +24 V, kuni sisendil on 1. Selle signaali saab viia programmis edasi.',
    ),
    { pins: ONE_PIN, d: ONE, t: 'Q' },
  ),
  block(
    'io',
    'M',
    'M',
    tr('Flag', 'Флаг', 'Mälubitt'),
    tr(
      'Passes the signal on inside the program, one cycle later. One flag can stand in several places. M8 is 1 in the first cycle after the start.',
      'Передаёт сигнал внутри программы, на один цикл позже. Один флаг можно поставить в нескольких местах. M8 равен 1 в первом цикле после пуска.',
      'Annab signaali programmi sees edasi, ühe tsükli võrra hiljem. Sama mälubitt võib olla mitmes kohas. M8 on 1 esimeses tsüklis pärast käivitust.',
    ),
    { pins: ONE_PIN, d: ONE, t: 'M' },
  ),
  block('io', 'LO', 'LO', tr('Constant 0', 'Постоянный 0', 'Püsiv 0'), tr('Always 0.', 'Всегда 0.', 'Alati 0.'), {
    mark: '0',
    d: OUT,
    t: '0',
  }),
  block('io', 'HI', 'HI', tr('Constant 1', 'Постоянная 1', 'Püsiv 1'), tr('Always 1.', 'Всегда 1.', 'Alati 1.'), {
    mark: '1',
    d: OUT,
    t: '1',
  }),
  block(
    'io',
    'C',
    'C1–C4',
    tr('Arrow buttons', 'Кнопки со стрелками', 'Nooleklahvid'),
    tr(
      'Button of the module with an arrow. In the simulation press it at the bottom or right here.',
      'Кнопка модуля со стрелкой. В симуляции нажимай её внизу или прямо на блоке.',
      'Mooduli nooleklahv. Simulatsioonis vajuta seda all või otse plokil.',
    ),
    { d: OUT, t: 'C' },
  ),
  block(
    'io',
    'F',
    'F1–F4',
    tr('Function buttons', 'Функцио­нальные кнопки', 'Funktsiooni­klahvid'),
    tr(
      'Button of the module. In the simulation press it at the bottom or right here.',
      'Кнопка модуля. В симуляции нажимай её внизу или прямо на блоке.',
      'Mooduli klahv. Simulatsioonis vajuta seda all või otse plokil.',
    ),
    { d: OUT, t: 'F' },
  ),
  block(
    'io',
    'S',
    'S1–S8',
    tr('Bit of a shift register', 'Бит регистра сдвига', 'Nihkeregistri bitt'),
    tr(
      'Shows one bit of the shift register SHIFT.',
      'Показывает один бит регистра сдвига SHIFT.',
      'Näitab nihkeregistri SHIFT üht bitti.',
    ),
    { params: [REGISTER], d: OUT, t: 'S' },
  ),
  block(
    'io',
    'X',
    'X',
    tr('Open output', 'Пустой выход', 'Vaba väljund'),
    tr(
      'Closes an output that is not needed. It does nothing.',
      'Закрывает выход, который не нужен. Ничего не делает.',
      'Sulgeb väljundi, mida ei vajata. Ei tee midagi.',
    ),
    { pins: ONE_PIN, out: 'none', mark: 'X', d: IN, t: 'X' },
  ),
  block(
    'io',
    'NI',
    'NI',
    tr('Network input', 'Сетевой вход', 'Võrgusisend'),
    tr(
      'Takes the signal of the network output with the same number in another module: NI3 is NQ3 there. In the simulation it can also be clicked.',
      'Берёт сигнал сетевого выхода с тем же номером в другом модуле: NI3 это NQ3 там. В симуляции по нему можно и щёлкнуть.',
      'Võtab teise mooduli sama numbriga võrguväljundi signaali: NI3 on seal NQ3. Simulatsioonis saab sellel ka klõpsata.',
    ),
    { d: OUT, t: 'NI', size: 12 },
  ),
  block(
    'io',
    'NQ',
    'NQ',
    tr('Network output', 'Сетевой выход', 'Võrguväljund'),
    tr(
      'Gives its signal to the network inputs with the same number in the other modules of the circuit.',
      'Отдаёт сигнал сетевым входам с тем же номером в других модулях схемы.',
      'Annab signaali skeemi teiste moodulite sama numbriga võrgusisenditele.',
    ),
    { pins: ONE_PIN, d: ONE, t: 'NQ', size: 12 },
  ),

  // ---- logic
  logic(
    'AND',
    'AND',
    tr('AND', 'И', 'JA'),
    tr(
      '1 when all inputs are 1. An input without a line does not count.',
      'Равен 1, когда на всех входах 1. Вход без линии не считается.',
      'On 1, kui kõik sisendid on 1. Jooneta sisendit ei arvestata.',
    ),
    '&',
    false,
    true,
  ),
  logic(
    'AND_EDGE',
    'AND ↑',
    tr('AND with edge', 'И по фронту', 'JA frondiga'),
    tr(
      'A short pulse at the moment when all inputs become 1.',
      'Короткий импульс в момент, когда на всех входах стало 1.',
      'Lühike impulss hetkel, kui kõik sisendid said 1.',
    ),
    '&↑',
    false,
    true,
  ),
  logic(
    'NAND',
    'NAND',
    tr('NOT AND', 'И-НЕ', 'JA-EI'),
    tr(
      '0 only when all inputs are 1.',
      'Равен 0, только когда на всех входах 1.',
      'On 0 ainult siis, kui kõik sisendid on 1.',
    ),
    '&',
    true,
    true,
  ),
  logic(
    'NAND_EDGE',
    'NAND ↓',
    tr('NOT AND with edge', 'И-НЕ по фронту', 'JA-EI frondiga'),
    tr(
      'A short pulse at the moment when one of the inputs stops being 1.',
      'Короткий импульс в момент, когда один из входов перестал быть 1.',
      'Lühike impulss hetkel, kui üks sisenditest ei ole enam 1.',
    ),
    '&↓',
    true,
    true,
  ),
  logic(
    'OR',
    'OR',
    tr('OR', 'ИЛИ', 'VÕI'),
    tr(
      '1 when at least one input is 1.',
      'Равен 1, когда хотя бы на одном входе 1.',
      'On 1, kui vähemalt üks sisend on 1.',
    ),
    '≥1',
    false,
    false,
  ),
  logic(
    'NOR',
    'NOR',
    tr('NOT OR', 'ИЛИ-НЕ', 'VÕI-EI'),
    tr('1 only when all inputs are 0.', 'Равен 1, только когда на всех входах 0.', 'On 1 ainult siis, kui kõik on 0.'),
    '≥1',
    true,
    false,
  ),
  block(
    'logic',
    'XOR',
    'XOR',
    tr('Exclusive OR', 'Исключающее ИЛИ', 'Välistav VÕI'),
    tr('1 when the two inputs differ.', 'Равен 1, когда входы разные.', 'On 1, kui sisendid erinevad.'),
    { pins: numbered.slice(0, 2), mark: '=1', d: TWO, t: '=1' },
  ),
  block(
    'logic',
    'NOT',
    'NOT',
    tr('NOT', 'НЕ', 'EI'),
    tr('Turns the signal round: 1 out of 0.', 'Переворачивает сигнал: из 0 делает 1.', 'Pöörab signaali: 0-st saab 1.'),
    { pins: ONE_PIN, isInverted: true, mark: '1', d: turned(ONE), t: '1' },
  ),

  // ---- timers
  block(
    'timers',
    'TON',
    'TON',
    tr('On-delay', 'Задержка включения', 'Sisselülitus­viide'),
    tr(
      'Switches on when the input has been 1 for the time T. Switches off together with the input.',
      'Включается, когда на входе 1 дольше времени T. Выключается вместе со входом.',
      'Lülitub sisse, kui sisend on olnud 1 aja T. Lülitub välja koos sisendiga.',
    ),
    {
      pins: [TRG],
      params: [T(2)],
      icon: 'M10 24h6v-14h28v14h6M10 50h20v-14h14v14h6',
      d: `${ONE}M16 15h3v-6h12v6h3M16 28h9v-6h6v6h3`,
    },
  ),
  block(
    'timers',
    'TOF',
    'TOF',
    tr('Off-delay', 'Задержка выключения', 'Väljalülitus­viide'),
    tr(
      'Switches on at once. Switches off when the time T has passed after the input.',
      'Включается сразу. Выключается через время T после входа.',
      'Lülitub sisse kohe. Lülitub välja aja T pärast sisendit.',
    ),
    {
      pins: [TRG, RESET],
      params: [T(2)],
      icon: 'M10 24h6v-14h14v14h20M10 50h6v-14h28v14h6',
      d: `${ONE}M16 15h3v-6h6v6h9M16 28h3v-6h12v6h3`,
    },
  ),
  block(
    'timers',
    'TONOF',
    'TON/TOF',
    tr('On- and off-delay', 'Задержка включения и выключения', 'Sisse- ja väljalülitus­viide'),
    tr(
      'Switches on after the time TH and switches off after the time TL.',
      'Включается через время TH, выключается через время TL.',
      'Lülitub sisse aja TH pärast ja välja aja TL pärast.',
    ),
    {
      pins: [TRG],
      params: [
        time('TH', 1, tr('Delay on, TH', 'Задержка включения, TH', 'Sisselülitusviide, TH')),
        time('TL', 1, tr('Delay off, TL', 'Задержка выключения, TL', 'Väljalülitusviide, TL')),
      ],
      icon: 'M10 24h6v-14h18v14h16M10 50h14v-14h20v14h6',
      d: `${ONE}M16 15h3v-6h8v6h7M16 28h7v-6h8v6h3`,
    },
  ),
  block(
    'timers',
    'TONR',
    'TONR',
    tr('On-delay with memory', 'Задержка включения с памятью', 'Mäluga sisselülitus­viide'),
    tr(
      'One pulse starts the time T, then the output switches on and stays on until R.',
      'Один импульс запускает время T, потом выход включается и держится до сброса R.',
      'Üks impulss käivitab aja T, siis lülitub väljund sisse ja püsib kuni R-ini.',
    ),
    {
      pins: [TRG, RESET],
      params: [T(2)],
      icon: 'M10 24h6v-14h8v14h26M10 50h20v-14h20',
      d: `${TWO}M16 15h3v-6h4v6h11M16 28h9v-6h9`,
    },
  ),
  block(
    'timers',
    'WIPE',
    'WIPE',
    tr('Interval relay, pulse output', 'Интервальное реле, выдача импульса', 'Intervallrelee, impulsi väljastus'),
    tr(
      'Gives a pulse of the length T. It ends earlier when the input goes off.',
      'Выдаёт импульс длиной T. Если вход пропал раньше, импульс тоже кончается.',
      'Annab impulsi pikkusega T. Kui sisend kaob varem, lõpeb ka impulss.',
    ),
    {
      pins: [TRG],
      params: [T(2)],
      icon: 'M10 24h6v-14h28v14h6M10 50h6v-14h12v14h22',
      d: `${ONE}M16 15h3v-6h12v6h3M16 28h3v-6h5v6h10`,
    },
  ),
  block(
    'timers',
    'TP',
    'TP',
    tr('Interval relay, edge triggered', 'Интервальное реле по фронту', 'Frondiga käivitatav intervallrelee'),
    tr(
      'One short signal gives N pulses: pause TL, pulse TH. A new signal starts again.',
      'Один короткий сигнал даёт N импульсов: пауза TL, импульс TH. Новый сигнал начинает сначала.',
      'Üks lühike signaal annab N impulssi: paus TL, impulss TH. Uus signaal alustab otsast.',
    ),
    {
      pins: [TRG, RESET],
      params: [
        time('TH', 2, tr('Pulse, TH', 'Импульс, TH', 'Impulss, TH')),
        time('TL', 0, tr('Pause before it, TL', 'Пауза перед ним, TL', 'Paus enne seda, TL')),
        number('N', 1, 1, 9, tr('Pulses, N', 'Импульсов, N', 'Impulsse, N')),
      ],
      icon: 'M10 24h6v-14h8v14h26M10 50h6v-14h20v14h14',
      d: `${TWO}M16 15h3v-6h3v6h12M16 28h3v-6h9v6h6`,
    },
  ),
  block(
    'timers',
    'CLK',
    'CLK',
    tr('Pulse generator', 'Асинхронный генератор импульсов', 'Asünkroonne impulsi­generaator'),
    tr(
      'Blinks while En is 1: on for TH, off for TL. INV turns the output round.',
      'Мигает, пока на En 1: включён TH, выключен TL. INV переворачивает выход.',
      'Vilgub, kuni En on 1: sees TH, väljas TL. INV pöörab väljundi ümber.',
    ),
    {
      pins: [EN, pin('INV', 'INV', tr('INV: turn round', 'INV: перевернуть', 'INV: pööramine'))],
      params: [time('TH', 1, ON_TIME), time('TL', 1, OFF_TIME)],
      icon: 'M10 44v-24h9v24h9v-24h9v24h9v-24h4',
      d: `${TWO}M17 22v-8h4v8h4v-8h4v8h4v-8`,
    },
  ),
  block(
    'timers',
    'RANDOM',
    'RANDOM',
    tr('Random generator', 'Генератор случайных импульсов', 'Juhuimpulsside generaator'),
    tr(
      'Switches on after a random time up to TH and off after a random time up to TL.',
      'Включается через случайное время до TH, выключается через случайное время до TL.',
      'Lülitub sisse juhusliku aja (kuni TH) ja välja juhusliku aja (kuni TL) pärast.',
    ),
    {
      pins: [EN],
      params: [
        time('TH', 5, tr('Longest delay on, TH', 'Самая долгая задержка включения, TH', 'Pikim sisselülitusviide, TH')),
        time(
          'TL',
          5,
          tr('Longest delay off, TL', 'Самая долгая задержка выключения, TL', 'Pikim väljalülitusviide, TL'),
        ),
      ],
      mark: '?',
      icon: 'M10 26h6v-14h12v14h8v-14h6v14h8',
      d: `${ONE}M16 15h3v-6h12v6h3`,
      t: '?',
      y: 30,
    },
  ),
  block(
    'timers',
    'STAIR',
    'STAIR',
    tr('Stairway light switch', 'Выключатель света на лестнице', 'Trepi­valgustuse lüliti'),
    tr(
      'A press switches the light on for the time T. Before the end it goes off for a moment as a warning.',
      'Нажатие включает свет на время T. Перед концом свет мигнёт и предупредит.',
      'Vajutus lülitab valguse ajaks T sisse. Enne lõppu vilgub see hoiatuseks.',
    ),
    {
      pins: [TRG],
      params: [T(10), ...WARN],
      icon: 'M12 52h9v-13h10v-13h10v-13h9',
      d: `${ONE}M17 28h5v-6h5v-6h6v-6`,
    },
  ),
  block(
    'timers',
    'MULTI',
    'MULTI',
    tr('Multiple function switch', 'Много­функцио­нальный выключатель', 'Mitme­funktsiooniline lüliti'),
    tr(
      'A short press switches on for the time T, a long one, longer than TL, for good. The next press switches off.',
      'Короткое нажатие включает на время T, долгое, дольше TL, включает насовсем. Следующее нажатие выключает.',
      'Lühike vajutus lülitab sisse ajaks T, pikk, üle TL, püsivalt. Järgmine vajutus lülitab välja.',
    ),
    {
      pins: [TRG, RESET],
      params: [T(10), time('TL', 2, tr('Long press, TL', 'Долгое нажатие, TL', 'Pikk vajutus, TL')), ...WARN],
      icon: 'M10 22h14l16-11M40 22h10M10 50h6v-14h28v14h6',
      d: `${TWO}M18 15h5l7-5M31 15h3M16 28h3v-6h12v6h3`,
    },
  ),
  block(
    'timers',
    'STOPW',
    'STOPW',
    tr('Stopwatch', 'Секундомер', 'Stopper'),
    tr(
      'Counts the time while En is 1. La holds the shown time, R starts from zero.',
      'Считает время, пока на En 1. La держит показанное время, R начинает с нуля.',
      'Loeb aega, kuni En on 1. La hoiab näidatud aega, R alustab nullist.',
    ),
    {
      pins: [
        { ...EN, label: 'En' },
        pin('Lap', 'La', tr('La: hold the time', 'La: держать время', 'La: aja hoidmine')),
        RESET,
      ],
      out: 'number',
      params: [
        choice('way', 1, tr('Unit at the output', 'Единица на выходе', 'Ühik väljundil'), [
          tr('0.01 s', '0,01 с', '0,01 s'),
          tr('Second', 'Секунда', 'Sekund'),
          tr('Minute', 'Минута', 'Minut'),
          tr('Hour', 'Час', 'Tund'),
        ]),
      ],
      icon: 'M51 44a11 11 0 1 1-22 0a11 11 0 1 1 22 0M40 33v-7M35 26h10M40 44l5-6',
      d: `${TWO}M32 21a7 7 0 1 1-14 0a7 7 0 1 1 14 0M25 14v-5M22 9h6M25 21l3-4`,
    },
  ),

  // ---- counters
  block(
    'counters',
    'CTUD',
    'CTUD',
    tr('Up and down counter', 'Счётчик вверх и вниз', 'Edasi-tagasi loendur'),
    tr(
      'Counts pulses at Cnt, with Dir down. The output is on from the number "On" until less than "Off".',
      'Считает импульсы на Cnt, с Dir вниз. Выход включён от числа «Включить» и пока не меньше «Выключить».',
      'Loeb impulsse sisendil Cnt, Dir korral alla. Väljund on sees alates arvust „Sisse“, kuni arv on alla „Välja“.',
    ),
    {
      pins: [RESET, pin('Cnt', 'Cnt', tr('Cnt: count', 'Cnt: считать', 'Cnt: loendamine')), DIR],
      params: [
        referred(number('on', 5, 0, 999999, tr('On, from', 'Включить от', 'Sisse, alates'))),
        referred(number('off', 5, 0, 999999, tr('Off, below', 'Выключить ниже', 'Välja, alla'))),
        number('start', 0, 0, 999999, tr('Starts from', 'Начинать с', 'Algab arvust')),
      ],
      mark: '+/−',
      markX: 44,
      d: TWO,
      t: '+/−',
    },
  ),
  block(
    'counters',
    'HOURS',
    'HOURS',
    tr('Hours counter', 'Счётчик рабочих часов', 'Töötundide loendur'),
    tr(
      'Adds up the time while En is 1. After the interval the output switches on: time for service. R starts the interval again, Ral clears everything.',
      'Складывает время, пока на En 1. После интервала включает выход: пора обслужить. R начинает интервал заново, Ral стирает всё.',
      'Liidab aega, kuni En on 1. Intervalli järel lülitub väljund sisse: aeg hooldada. R alustab intervalli uuesti, Ral kustutab kõik.',
    ),
    {
      pins: [
        RESET,
        { ...EN, label: 'En' },
        pin('Ral', 'Ral', tr('Ral: clear everything', 'Ral: стереть всё', 'Ral: kustuta kõik')),
      ],
      params: [
        {
          ...time('T', 3600, tr('Service interval', 'Интервал обслуживания', 'Hooldusintervall')),
          unit: 'h',
          most: 9999 * 3600 + 59 * 60,
        },
        choice('way', 0, tr('The output goes off', 'Выход выключает', 'Väljundi lülitab välja'), [
          tr('Only R', 'Только R', 'Ainult R'),
          tr('R, or En = 0', 'R или En = 0', 'R või En = 0'),
        ]),
      ],
      mark: 'h',
      markX: 44,
      d: TWO,
      t: 'h',
    },
  ),
  block(
    'counters',
    'FREQ',
    'FREQ',
    tr('Threshold switch by frequency', 'Пороговый выключатель по частоте', 'Sageduse lävilüliti'),
    tr(
      'Counts pulses during the time T. On when there are more than "On", off when there are "Off" or less.',
      'Считает импульсы за время T. Включается, когда их больше числа «Включить», выключается, когда их «Выключить» или меньше.',
      'Loeb impulsse aja T jooksul. Lülitub sisse, kui neid on rohkem kui „Sisse“, välja, kui neid on „Välja“ või vähem.',
    ),
    {
      pins: [pin('Fre', '', tr('Fre: pulses', 'Fre: импульсы', 'Fre: impulsid'))],
      params: [
        number('on', 5, 0, 9999, tr('On, more than', 'Включить, больше', 'Sisse, rohkem kui')),
        number('off', 3, 0, 9999, tr('Off, up to', 'Выключить до', 'Välja, kuni')),
        time('T', 1, tr('Counts during, T', 'Считать за время, T', 'Loendusaeg, T')),
      ],
      icon: 'M12 52l18-36l18 36',
      d: `${ONE}M17 24l8-11l8 11`,
    },
  ),

  // ---- other
  block(
    'other',
    'RS',
    'RS',
    tr('Latching relay', 'Реле с само­блокировкой', 'Isehoidega relee'),
    tr(
      'S switches on, R switches off, between them it remembers. When both are 1, R wins.',
      'S включает, R выключает, между ними помнит. Если на обоих 1, сильнее R.',
      'S lülitab sisse, R välja, vahepeal jätab meelde. Kui mõlemad on 1, võidab R.',
    ),
    { pins: [SET, RESET], mark: 'RS', markX: 34, d: TWO, t: 'RS' },
  ),
  block(
    'other',
    'TOGGLE',
    'TOGGLE',
    tr('Pulse relay', 'Импульсное реле', 'Impulssrelee'),
    tr(
      'Every press changes it over: on, off, on. S switches on, R switches off.',
      'Каждое нажатие переключает: включено, выключено, включено. S включает, R выключает.',
      'Iga vajutus lülitab ümber: sees, väljas, sees. S lülitab sisse, R välja.',
    ),
    {
      pins: [TRG_WORD, SET, RESET],
      params: [
        choice('way', 0, tr('When S and R are both 1', 'Если на S и R сразу 1', 'Kui S ja R on korraga 1'), [
          tr('R wins', 'Сильнее R', 'Võidab R'),
          tr('S wins', 'Сильнее S', 'Võidab S'),
        ]),
      ],
      icon: 'M26 54h6v-24h12v24h6',
      d: `${TWO}M17 23h5v-9h6v9h5`,
    },
  ),
  block(
    'other',
    'SHIFT',
    'SHIFT',
    tr('Shift register', 'Регистр сдвига', 'Nihkeregister'),
    tr(
      'Every pulse at Trg moves eight bits on by one place, the first one takes the signal of In. R clears them all. The bits are the blocks S1–S8.',
      'Каждый импульс на Trg сдвигает восемь битов на одно место, в первый входит сигнал In. R стирает все. Биты стоят в блоках S1–S8.',
      'Iga impulss sisendil Trg nihutab kaheksat bitti ühe koha võrra, esimesse tuleb In signaal. R kustutab kõik. Bitid on plokid S1–S8.',
    ),
    {
      pins: [pin('In', 'In', tr('In: signal', 'In: сигнал', 'In: signaal')), TRG_WORD, DIR, RESET],
      params: [REGISTER, number('bit', 8, 1, 8, tr('Bit at the output', 'Бит на выходе', 'Bitt väljundil'))],
      mark: '>>',
      markX: 44,
      d: TWO,
      t: '>>',
    },
  ),
  block(
    'other',
    'SOFTKEY',
    'SOFTKEY',
    tr('Switch in the program', 'Программный выключатель', 'Programmi­lüliti'),
    tr(
      'A switch inside the program, or a button that gives one short pulse. In the simulation click the block. It works only while En is 1, so join En with something, HI for example.',
      'Выключатель внутри программы или кнопка, которая даёт один короткий импульс. В симуляции щёлкни по блоку. Работает, только пока на En 1, поэтому подключи En, например к HI.',
      'Lüliti programmi sees või nupp, mis annab ühe lühikese impulsi. Simulatsioonis klõpsa plokil. Töötab ainult siis, kui En on 1, seega ühenda En näiteks plokiga HI.',
    ),
    {
      pins: [EN],
      params: [
        choice('way', 1, tr('Kind', 'Вид', 'Liik'), [
          tr('Button', 'Кнопка', 'Nupp'),
          tr('Switch', 'Выключатель', 'Lüliti'),
        ]),
        choice('start', 0, tr('At the start', 'В начале', 'Alguses'), [
          tr('Off', 'Выключен', 'Väljas'),
          tr('On', 'Включён', 'Sees'),
        ]),
      ],
      icon: 'M10 44h12l18-15M40 44h10',
      d: `${ONE}M16 23h5l9-8M30 23h4`,
    },
  ),
  block(
    'other',
    'TEXT',
    'TEXT',
    tr('Message text', 'Текст сообщения', 'Teatetekst'),
    tr(
      'Shows its text while En is 1, the output is 1 for as long. With a confirmation it stays until you click the block.',
      'Показывает свой текст, пока на En 1, столько же на выходе 1. С подтверждением остаётся, пока не щёлкнешь по блоку.',
      'Näitab oma teksti, kuni En on 1, sama kaua on väljund 1. Kinnitusega jääb alles, kuni klõpsad plokil.',
    ),
    {
      pins: [EN],
      params: [
        choice('ack', 0, tr('Confirmation', 'Подтверждение', 'Kinnitus'), [
          tr('Not needed', 'Не нужно', 'Pole vaja'),
          tr('Click the block', 'Щелчок по блоку', 'Klõps plokil'),
        ]),
      ],
      icon: 'M12 24h36M12 36h36M12 48h22',
      d: `${ONE}M17 11h16M17 17h16M17 23h10`,
    },
  ),
];

const cam = (n: 1 | 2 | 3, usual: readonly [days: number, from: number, to: number]): ParamDef[] => [
  days(`days${n}`, usual[0], tr(`Days ${n}`, `Дни ${n}`, `Päevad ${n}`)),
  clock(`from${n}`, usual[1], tr(`On ${n}`, `Включить ${n}`, `Sisse ${n}`)),
  clock(`to${n}`, usual[2], tr(`Off ${n}`, `Выключить ${n}`, `Välja ${n}`)),
];
const PULSE = choice('pulse', 0, tr('Output', 'Выход', 'Väljund'), [
  tr('Stays on', 'Остаётся включён', 'Jääb sisse'),
  tr('Short pulse', 'Короткий импульс', 'Lühike impulss'),
]);
const WHOLE_DEGREES = { digits: 2 } as const;

/** Blocks that look at the clock of the module */
const CLOCKS: readonly BlockDef[] = [
  block(
    'timers',
    'WEEK',
    'WEEK',
    tr('Weekly timer', 'Недельный таймер', 'Nädalataimer'),
    tr(
      'Switches on and off at set times on the chosen days. There are three pairs of times, the last switching counts. The clock is set in the simulation on the right.',
      'Включает и выключает в заданное время по выбранным дням. Есть три пары времён, действует последнее переключение. Часы ставятся в симуляции справа.',
      'Lülitab valitud päevadel määratud ajal sisse ja välja. Aegu on kolm paari, kehtib viimane lülitus. Kella saab seada simulatsioonis paremal.',
    ),
    {
      params: [...cam(1, [31, 480, 960]), ...cam(2, [0, -1, -1]), ...cam(3, [0, -1, -1]), PULSE],
      icon: 'M12 18h36v34H12zM12 27h36M21 12v10M39 12v10M30 32v8h7',
      d: `${OUT}M17 11h16v15H17zM17 15h16M25 18v4h4`,
    },
  ),
  block(
    'timers',
    'YEAR',
    'YEAR',
    tr('Yearly timer', 'Годовой таймер', 'Aastataimer'),
    tr(
      'Is on from one date to another, from 0:00 to 0:00. Every year, every month, or once from the first year to the last one.',
      'Включён от одной даты до другой, с 0:00 до 0:00. Каждый год, каждый месяц или один раз от первого года до последнего.',
      'On sees ühest kuupäevast teiseni, kella 0.00-st kella 0.00-ni. Igal aastal, iga kuu või üks kord esimesest aastast viimaseni.',
    ),
    {
      params: [
        date('from', 501, tr('On from', 'Включить с', 'Sisse alates')),
        date('to', 1001, tr('Off from', 'Выключить с', 'Välja alates')),
        choice('every', 0, tr('Repeats', 'Повторять', 'Kordub'), [
          tr('Every year', 'Каждый год', 'Igal aastal'),
          tr('Every month', 'Каждый месяц', 'Iga kuu'),
          tr('Once', 'Один раз', 'Üks kord'),
        ]),
        number('year1', 2000, 2000, 2099, tr('First year', 'Первый год', 'Esimene aasta')),
        number('year2', 2099, 2000, 2099, tr('Last year', 'Последний год', 'Viimane aasta')),
        PULSE,
      ],
      icon: 'M12 18h36v34H12zM12 27h36M21 12v10M39 12v10M19 34h5M28 34h5M37 34h5M19 43h5M28 43h5',
      d: `${OUT}M17 11h16v15H17zM17 15h16M20 19h3M26 19h3M20 23h3`,
    },
  ),
  block(
    'timers',
    'ASTRO',
    'ASTRO',
    tr('Astronomical clock', 'Астрономические часы', 'Astronoomiline kell'),
    tr(
      'Is on from sunrise to sunset at a place on the Earth. Both can be moved by up to 59 minutes. Tallinn at first.',
      'Включён от восхода до заката в точке на Земле. Оба времени можно сдвинуть до 59 минут. Сначала стоит Таллинн.',
      'On sees päikesetõusust loojanguni valitud kohas Maal. Mõlemat aega saab nihutada kuni 59 minutit. Alguses on Tallinn.',
    ),
    {
      params: [
        {
          ...number('lat', 59.44, -90, 90, tr('Latitude, north is +', 'Широта, север это +', 'Laius, põhi on +')),
          ...WHOLE_DEGREES,
        },
        {
          ...number('lon', 24.75, -180, 180, tr('Longitude, east is +', 'Долгота, восток это +', 'Pikkus, ida on +')),
          ...WHOLE_DEGREES,
        },
        number('zone', 2, -11, 14, tr('Time zone, hours', 'Часовой пояс, часы', 'Ajavöönd, tunnid')),
        number('rise', 0, -59, 59, tr('Move sunrise, minutes', 'Сдвиг восхода, минуты', 'Päikesetõusu nihe, minutid')),
        number('set', 0, -59, 59, tr('Move sunset, minutes', 'Сдвиг заката, минуты', 'Loojangu nihe, minutid')),
      ],
      icon: 'M10 46h40M18 46a12 12 0 0 1 24 0M30 24v6M14 30l4 4M46 30l-4 4',
      d: `${OUT}M16 24h18M20 24a5 5 0 0 1 10 0M25 13v3M18 16l2 2M32 16l-2 2`,
    },
  ),
];

/** Stands for a block of another program that this one cannot count. It is not in the library */
const FOREIGN: BlockDef = block(
  'other',
  'OTHER',
  '?',
  tr('Block without a calculation', 'Блок без расчёта', 'Arvutuseta plokk'),
  tr(
    'PistonPad does not count this block. In the simulation click it to switch its output on and off by hand.',
    'Этот блок PistonPad не считает. В симуляции щёлкай по нему, чтобы включать и выключать его выход рукой.',
    'Seda plokki PistonPad ei arvuta. Simulatsioonis klõpsa sellel, et väljundit käsitsi sisse ja välja lülitada.',
  ),
  {
    pins: numbered,
    params: [number('pins', 0, 0, MOST_PINS, PINS.names)],
    mark: '?',
    d: TWO,
    t: '?',
  },
);

/** Every block of the library, group by group */
export const BLOCKS: readonly BlockDef[] = BLOCK_GROUPS.flatMap((g) =>
  [...DIGITAL, ...CLOCKS, ...ANALOG].filter((b) => b.group === g.id),
);

const byType = new Map([...BLOCKS, FOREIGN].map((b) => [b.type, b]));
export const blockDef = (type: BlockType): BlockDef => byType.get(type) as BlockDef;

const plain = (s: string): string => s.replaceAll('\u00AD', '').toLowerCase();
/** The search knows the code and the full names in every language */
export const matchesBlock = (def: BlockDef, words: string): boolean => {
  const q = plain(words.trim());
  return !q || [def.code, def.type, ...Object.values(def.names)].some((n) => plain(n).includes(q));
};

export const blockName = (def: BlockDef, lang: Lang): string => def.names[lang].replaceAll('\u00AD', '');
