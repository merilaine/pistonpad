import {
  type BlockDef,
  block,
  choice,
  EN,
  number,
  ONE,
  OUT,
  type ParamDef,
  type ParamId,
  type PinDef,
  pin,
  RESET,
  referred,
  T,
  TWO,
  time,
  tr,
} from './blockKit.ts';

/* Blocks that work with numbers. 0…10 V at a terminal is 0…1000 in the program */

const numberPin = (id: string, label: string, names: PinDef['names']): PinDef => ({
  ...pin(id, label, names),
  isNumber: true,
});
const AX = numberPin('Ax', '', tr('Ax: value', 'Ax: значение', 'Ax: väärtus'));
const AX_WORD: PinDef = { ...AX, label: 'Ax' };
const AY = numberPin('Ay', 'Ay', tr('Ay: second value', 'Ay: второе значение', 'Ay: teine väärtus'));
const NUMBER_IN = [numberPin('1', '', tr('Value', 'Значение', 'Väärtus'))];
const EN_WORD: PinDef = { ...EN, label: 'En' };

const limits = (id: ParamId, usual: number, names: PinDef['names']): ParamDef =>
  number(id, usual, -20_000, 20_000, names);
/** Value = Ax × A + B */
const GAIN: ParamDef = { ...number('A', 1, -10, 10, tr('Gain, A', 'Усиление, A', 'Võimendus, A')), digits: 2 };
const OFFSET = number('B', 0, -10_000, 10_000, tr('Offset, B', 'Смещение, B', 'Nihe, B'));
const SCALE = [GAIN, OFFSET];
const operand = (id: ParamId, usual: number): ParamDef => referred(number(id, usual, -32_768, 32_767, tr(id, id, id)));
const SIGNS = ['+', '−', '×', '÷'].map((s) => tr(s, s, s));
const sign = (id: ParamId, usual: number, n: number): ParamDef =>
  choice(id, usual, tr(`Sign ${n}`, `Знак ${n}`, `Märk ${n}`), SIGNS);
const same = (s: string) => tr(s, s, s);
const ADDRESS = number('address', 0, 0, 847, tr('Address in VM', 'Адрес в памяти VM', 'Aadress mälus VM'));

export const ANALOG: readonly BlockDef[] = [
  // ---- terminals and flags
  block(
    'io',
    'AI',
    'AI',
    tr('Analog input', 'Аналоговый вход', 'Analoogsisend'),
    tr(
      'Voltage at the terminal as a number: 0 V is 0, 10 V is 1000. A sensor of 0–10 V comes here.',
      'Напряжение на клемме как число: 0 В это 0, 10 В это 1000. Сюда подключают датчик 0–10 В.',
      'Pinge klemmil arvuna: 0 V on 0, 10 V on 1000. Siia ühendatakse andur 0–10 V.',
    ),
    { out: 'number', d: OUT, t: 'AI' },
  ),
  block(
    'io',
    'AQ',
    'AQ',
    tr('Analog output', 'Аналоговый выход', 'Analoogväljund'),
    tr(
      'Gives 0–10 V to the terminal: 0 is 0 V, 1000 is 10 V. Less than 0 stays 0 V, more than 1000 stays 10 V.',
      'Даёт на клемму 0–10 В: 0 это 0 В, 1000 это 10 В. Меньше 0 останется 0 В, больше 1000 останется 10 В.',
      'Annab klemmile 0–10 V: 0 on 0 V, 1000 on 10 V. Alla 0 jääb 0 V, üle 1000 jääb 10 V.',
    ),
    { pins: NUMBER_IN, out: 'number', d: ONE, t: 'AQ', size: 12 },
  ),
  block(
    'io',
    'NAI',
    'NAI',
    tr('Analog network input', 'Аналоговый сетевой вход', 'Analoogvõrgusisend'),
    tr(
      'Takes the number of the analog network output with the same number in another module. Without one it is set by a slider in the simulation.',
      'Берёт число аналогового сетевого выхода с тем же номером в другом модуле. Если его нет, число задаётся ползунком в симуляции.',
      'Võtab teise mooduli sama numbriga analoogvõrguväljundi arvu. Kui seda pole, seatakse arv simulatsioonis liuguriga.',
    ),
    { out: 'number', d: OUT, t: 'NAI', size: 9 },
  ),
  block(
    'io',
    'NAQ',
    'NAQ',
    tr('Analog network output', 'Аналоговый сетевой выход', 'Analoogvõrguväljund'),
    tr(
      'Gives its number to the analog network inputs with the same number in the other modules of the circuit.',
      'Отдаёт число аналоговым сетевым входам с тем же номером в других модулях схемы.',
      'Annab arvu skeemi teiste moodulite sama numbriga analoogvõrgusisenditele.',
    ),
    { pins: NUMBER_IN, out: 'number', d: ONE, t: 'NAQ', size: 9 },
  ),
  block(
    'io',
    'AM',
    'AM',
    tr('Analog flag', 'Аналоговый флаг', 'Analoogne mälu'),
    tr(
      'Passes a number on inside the program, one cycle later. One flag can stand in several places.',
      'Передаёт число внутри программы, на один цикл позже. Один флаг можно поставить в нескольких местах.',
      'Annab arvu programmi sees edasi, ühe tsükli võrra hiljem. Sama mälu võib olla mitmes kohas.',
    ),
    { pins: NUMBER_IN, out: 'number', d: ONE, t: 'AM', size: 12 },
  ),

  // ---- compare
  block(
    'analog',
    'TRIG',
    'TRIG',
    tr('Analog threshold trigger', 'Аналоговый пороговый выключатель', 'Analoogne lävilüliti'),
    tr(
      'On when the value Ax × A + B is more than "On", off when it is "Off" or less. When "On" is less than "Off", it is on between them.',
      'Включается, когда значение Ax × A + B больше числа «Включить», выключается, когда оно «Выключить» или меньше. Если «Включить» меньше, чем «Выключить», включён между ними.',
      'Lülitub sisse, kui väärtus Ax × A + B on üle „Sisse“, välja, kui see on „Välja“ või alla selle. Kui „Sisse“ on väiksem kui „Välja“, on sees nende vahel.',
    ),
    {
      pins: [AX],
      params: [
        referred(limits('on', 500, tr('On, more than', 'Включить, больше', 'Sisse, üle'))),
        referred(limits('off', 400, tr('Off, up to', 'Выключить до', 'Välja, kuni'))),
        ...SCALE,
      ],
      icon: 'M12 56l16-30h20M12 40h36',
      d: `${ONE}M16 26l8-14h10M16 19h18`,
    },
  ),
  block(
    'analog',
    'DIFF',
    'DIFF',
    tr('Analog differential trigger', 'Аналоговый диффе­ренци­альный выключатель', 'Analoogne diferents­lüliti'),
    tr(
      'Like TRIG, but the second threshold is "On" plus the difference Δ. With a negative Δ it switches off lower than on.',
      'Как TRIG, но второй порог это «Включить» плюс разница Δ. С отрицательной Δ выключается ниже, чем включился.',
      'Nagu TRIG, aga teine lävi on „Sisse“ pluss vahe Δ. Negatiivse Δ korral lülitub välja madalamal kui sisse.',
    ),
    {
      pins: [AX],
      params: [
        limits('on', 500, tr('On', 'Включить', 'Sisse')),
        limits('delta', -100, tr('Difference, Δ', 'Разница, Δ', 'Vahe, Δ')),
        ...SCALE,
      ],
      icon: 'M12 56l18-34l18 34M12 32h36M12 46h36',
      d: `${ONE}M16 27l9-16l9 16M16 14h18M16 21h18`,
    },
  ),
  block(
    'analog',
    'CMP',
    'CMP',
    tr('Analog comparator', 'Аналоговый компаратор', 'Analoogne võrdleja'),
    tr(
      'Compares the difference Ax − Ay with the thresholds. On when it is more than "On", off when it is "Off" or less. When "On" is less than "Off", it is on between them.',
      'Сравнивает разность Ax − Ay с порогами. Включается, когда она больше числа «Включить», выключается, когда она «Выключить» или меньше. Если «Включить» меньше, чем «Выключить», включён между ними.',
      'Võrdleb vahet Ax − Ay lävedega. Lülitub sisse, kui see on üle „Sisse“, välja, kui see on „Välja“ või alla selle. Kui „Sisse“ on väiksem kui „Välja“, on sees nende vahel.',
    ),
    {
      pins: [AX_WORD, AY],
      params: [
        referred(limits('on', 0, tr('On, more than', 'Включить, больше', 'Sisse, üle'))),
        referred(limits('off', 0, tr('Off, up to', 'Выключить до', 'Välja, kuni'))),
        ...SCALE,
      ],
      mark: 'A–B',
      markX: 42,
      d: TWO,
      t: 'A–B',
      size: 10.5,
      y: 22,
    },
  ),
  block(
    'analog',
    'WATCH',
    'WATCH',
    tr('Analog watchdog', 'Контроль аналогового значения', 'Analoogväärtuse valve'),
    tr(
      'Remembers the value when En comes and switches on when Ax leaves the band around it: more by Δ1 or less by Δ2.',
      'Запоминает значение, когда на En пришла 1, и включается, когда Ax ушёл от него: больше на Δ1 или меньше на Δ2.',
      'Jätab En tulekul väärtuse meelde ja lülitub sisse, kui Ax sellest eemaldub: üle Δ1 võrra või alla Δ2 võrra.',
    ),
    {
      pins: [EN_WORD, AX_WORD],
      params: [
        number('above', 100, 0, 20_000, tr('Above, Δ1', 'Больше на, Δ1', 'Üle, Δ1')),
        number('below', 100, 0, 20_000, tr('Below, Δ2', 'Меньше на, Δ2', 'Alla, Δ2')),
        ...SCALE,
      ],
      mark: '±Δ',
      markX: 44,
      d: TWO,
      t: 'A±Δ',
      size: 10.5,
      y: 22,
    },
  ),

  // ---- numbers out of numbers
  block(
    'analog',
    'AMP',
    'AMP',
    tr('Analog amplifier', 'Аналоговый усилитель', 'Analoogvõimendi'),
    tr(
      'Gives Ax × A + B. With it a signal of 0–1000 becomes bars, litres or degrees.',
      'Даёт Ax × A + B. Так из сигнала 0–1000 получаются бары, литры или градусы.',
      'Annab Ax × A + B. Nii saab signaalist 0–1000 baarid, liitrid või kraadid.',
    ),
    { pins: [AX], out: 'number', params: SCALE, icon: 'M20 20v40l26-20z', d: `${ONE}M18 9v18l15-9z` },
  ),
  block(
    'analog',
    'MATH',
    'MATH',
    tr('Mathematic instruction', 'Арифме­тическая инструкция', 'Aritmeetika'),
    tr(
      'Counts with four values while En is 1. A value is a number or comes from another block: choose it on the right. The result is rounded. Division by zero gives 32767.',
      'Считает с четырьмя значениями, пока на En 1. Значение это число или другой блок: выбери справа. Результат округляется. Деление на ноль даёт 32767.',
      'Arvutab nelja väärtusega, kuni En on 1. Väärtus on arv või tuleb teisest plokist: vali paremalt. Tulemus ümardatakse. Nulliga jagamine annab 32767.',
    ),
    {
      pins: [EN],
      out: 'number',
      params: [
        operand('V1', 0),
        sign('op1', 0, 1),
        operand('V2', 0),
        sign('op2', 0, 2),
        operand('V3', 0),
        sign('op3', 0, 3),
        operand('V4', 0),
        choice('order', 0, tr('What is counted first', 'Что считать сначала', 'Mida arvutada enne'), [
          same('[(V1 ∘ V2) ∘ V3] ∘ V4'),
          same('(V1 ∘ V2) ∘ (V3 ∘ V4)'),
          same('[V1 ∘ (V2 ∘ V3)] ∘ V4'),
          same('V1 ∘ [(V2 ∘ V3) ∘ V4]'),
          same('V1 ∘ [V2 ∘ (V3 ∘ V4)]'),
        ]),
        choice('hold', 0, tr('When En is 0', 'Когда на En 0', 'Kui En on 0'), [
          tr('Gives 0', 'Даёт 0', 'Annab 0'),
          tr('Holds the last value', 'Держит последнее значение', 'Hoiab viimast väärtust'),
        ]),
      ],
      mark: '+ −',
      markX: 34,
      d: ONE,
      t: '+ =',
    },
  ),
  block(
    'analog',
    'MUX',
    'MUX',
    tr('Analog multiplexer', 'Аналоговый мульти­плексор', 'Analoog­multiplekser'),
    tr(
      'S1 and S2 choose one of four values: 00 is V1, 01 is V2, 10 is V3, 11 is V4. Without En it gives 0.',
      'S1 и S2 выбирают одно из четырёх значений: 00 это V1, 01 это V2, 10 это V3, 11 это V4. Без En даёт 0.',
      'S1 ja S2 valivad ühe neljast väärtusest: 00 on V1, 01 on V2, 10 on V3, 11 on V4. Ilma En-ita annab 0.',
    ),
    {
      pins: [
        EN_WORD,
        pin('S1', 'S1', tr('S1: choice', 'S1: выбор', 'S1: valik')),
        pin('S2', 'S2', tr('S2: choice', 'S2: выбор', 'S2: valik')),
      ],
      out: 'number',
      params: [operand('V1', 0), operand('V2', 250), operand('V3', 500), operand('V4', 1000)],
      icon: 'M34 18v44l12-12v-20z',
      d: `${TWO}M16 10h5M16 15h5M16 21h5M16 26h5M21 8v20l8-6v-8zM29 18h5`,
    },
  ),
  block(
    'analog',
    'RAMP',
    'RAMP',
    tr('Analog ramp', 'Аналоговая рампа', 'Analoogramp'),
    tr(
      'Goes evenly to the level L1, with Sel to L2, by the given number of steps in a second. St brings it slowly down to the start level and stops. En = 0 stops at once.',
      'Плавно идёт к уровню L1, а с Sel к L2, на заданное число шагов в секунду. St плавно опускает до начального уровня и останавливает. En = 0 останавливает сразу.',
      'Läheb sujuvalt tasemeni L1, Sel korral tasemeni L2, antud sammude arvuga sekundis. St viib sujuvalt algtasemeni ja peatab. En = 0 peatab kohe.',
    ),
    {
      pins: [
        EN_WORD,
        pin('Sel', 'Sel', tr('Sel: level L2', 'Sel: уровень L2', 'Sel: tase L2')),
        pin('St', 'St', tr('St: slow stop', 'St: плавный стоп', 'St: sujuv peatus')),
      ],
      out: 'number',
      params: [
        referred(number('L1', 1000, -10_000, 20_000, tr('Level L1', 'Уровень L1', 'Tase L1'))),
        referred(number('L2', 500, -10_000, 20_000, tr('Level L2', 'Уровень L2', 'Tase L2'))),
        number('rate', 200, 1, 10_000, tr('Steps in a second', 'Шагов в секунду', 'Samme sekundis')),
        number('StSp', 0, 0, 20_000, tr('Start level, StSp', 'Начальный уровень, StSp', 'Algtase, StSp')),
        number('most', 1000, -10_000, 20_000, tr('Highest level, MaxL', 'Высший уровень, MaxL', 'Kõrgeim tase, MaxL')),
        { ...GAIN, least: 0 },
        OFFSET,
      ],
      icon: 'M32 56h4l10-30h4',
      d: `${TWO}M16 26h4l9-14h5`,
    },
  ),
  block(
    'analog',
    'PI',
    'PI',
    tr('PI controller', 'ПИ-регулятор', 'PI-regulaator'),
    tr(
      'Holds the value PV at the set point SP: gives more when PV is too small. A/M = 1 is automatic, 0 gives the number Mq. R gives 0. It counts anew every half a second.',
      'Держит значение PV на уставке SP: даёт больше, когда PV мало. A/M = 1 автоматика, 0 выдаёт число Mq. R даёт 0. Считает заново каждые полсекунды.',
      'Hoiab väärtust PV seadeväärtusel SP: annab rohkem, kui PV on väike. A/M = 1 on automaatika, 0 annab arvu Mq. R annab 0. Arvutab iga poole sekundi järel.',
    ),
    {
      pins: [
        pin('AM', 'A/M', tr('A/M: automatic', 'A/M: автоматика', 'A/M: automaatika')),
        RESET,
        numberPin('PV', 'PV', tr('PV: measured value', 'PV: измеренное значение', 'PV: mõõdetud väärtus')),
      ],
      out: 'number',
      params: [
        referred(number('SP', 500, -10_000, 20_000, tr('Set point, SP', 'Уставка, SP', 'Seadeväärtus, SP'))),
        { ...number('KC', 1, 0, 99.99, tr('Gain, KC', 'Усиление, KC', 'Võimendus, KC')), digits: 2 },
        { ...time('TI', 10, tr('Integral time, TI', 'Время интеграла, TI', 'Integraali aeg, TI')), least: 1 },
        choice('way', 0, tr('Direction', 'Направление', 'Suund'), [
          tr('+: PV too small, more', '+: PV мало, даёт больше', '+: PV väike, annab rohkem'),
          tr('−: PV too small, less', '−: PV мало, даёт меньше', '−: PV väike, annab vähem'),
        ]),
        referred(number('Mq', 0, 0, 1000, tr('By hand, Mq', 'Вручную, Mq', 'Käsitsi, Mq'))),
        number('min', 0, -10_000, 20_000, tr('Least PV', 'Наименьшее PV', 'Vähim PV')),
        number('max', 1000, -10_000, 20_000, tr('Greatest PV', 'Наибольшее PV', 'Suurim PV')),
        ...SCALE,
      ],
      mark: 'PI',
      markX: 45,
      d: TWO,
      t: 'PI',
    },
  ),
  block(
    'analog',
    'PWM',
    'PWM',
    tr('Pulse width modulation', 'Широтно-импульсная модуляция', 'Impulsi­laiusmodulatsioon'),
    tr(
      'Turns a number into pulses: every period T it is on for the longer the greater Ax is. At "Least" it is always off, at "Greatest" always on.',
      'Превращает число в импульсы: в каждом периоде T включён тем дольше, чем больше Ax. На «Наименьшее» всегда выключен, на «Наибольшее» всегда включён.',
      'Teeb arvust impulsid: igas perioodis T on sees seda kauem, mida suurem on Ax. Väärtusel „Vähim“ alati väljas, „Suurim“ alati sees.',
    ),
    {
      pins: [EN_WORD, AX_WORD],
      params: [
        T(4),
        limits('min', 0, tr('Least', 'Наименьшее', 'Vähim')),
        limits('max', 1000, tr('Greatest', 'Наибольшее', 'Suurim')),
        ...SCALE,
      ],
      icon: 'M31 46v-14h7v14h4v-14h4v14h4',
      d: `${TWO}M16 22v-8h6v8h2v-8h4v8h4v-8h2`,
    },
  ),
  block(
    'analog',
    'FILTER',
    'FILTER',
    tr('Analog filter', 'Аналоговый фильтр', 'Analoogfilter'),
    tr(
      'Smooths a signal that trembles: gives the average of the last cycles. One cycle lasts 0.01 s.',
      'Сглаживает дрожащий сигнал: даёт среднее за последние циклы. Один цикл длится 0,01 с.',
      'Silub värisevat signaali: annab viimaste tsüklite keskmise. Üks tsükkel kestab 0,01 s.',
    ),
    {
      pins: [AX],
      out: 'number',
      params: [choice('Sn', 0, tr('Samples', 'Отсчётов', 'Mõõtmisi'), ['8', '16', '32', '64', '128', '256'].map(same))],
      icon: 'M12 54c8-32 12-32 18-16s10 6 18 2',
      d: `${ONE}M16 25c4-14 6-14 9-7s5 3 9 1`,
    },
  ),
  block(
    'analog',
    'MAXMIN',
    'MAX/MIN',
    tr('Maximum and minimum', 'Максимум и минимум', 'Maksimum ja miinimum'),
    tr(
      'Remembers the greatest and the least value while En is 1 and gives the chosen one.',
      'Запоминает наибольшее и наименьшее значение, пока на En 1, и выдаёт выбранное.',
      'Jätab suurima ja vähima väärtuse meelde, kuni En on 1, ja annab valitu.',
    ),
    {
      pins: [EN_WORD, pin('S1', 'S1', tr('S1: maximum', 'S1: максимум', 'S1: maksimum')), AX_WORD],
      out: 'number',
      params: [
        choice('mode', 1, tr('Gives', 'Выдаёт', 'Annab'), [
          tr('Minimum', 'Минимум', 'Miinimumi'),
          tr('Maximum', 'Максимум', 'Maksimumi'),
          tr('S1 = 0 minimum, 1 maximum', 'S1 = 0 минимум, 1 максимум', 'S1 = 0 miinimum, 1 maksimum'),
          tr('Value now', 'Значение сейчас', 'Praegune väärtus'),
        ]),
        choice('erase', 1, tr('When En is 0', 'Когда на En 0', 'Kui En on 0'), [
          tr('Holds the last value', 'Держит последнее значение', 'Hoiab viimast väärtust'),
          tr('Forgets and gives 0', 'Забывает и даёт 0', 'Unustab ja annab 0'),
        ]),
      ],
      icon: 'M32 22h18M32 58h18M32 44l5-14l5 18l4-10l4 4',
      d: `${TWO}M16 11h18M16 26h18M16 21l5-6l5 7l4-5l4 2`,
    },
  ),
  block(
    'analog',
    'AVG',
    'AVG',
    tr('Average value', 'Среднее значение', 'Keskmine väärtus'),
    tr(
      'Gives the average of Ax over the time T, a new one after every T. Without En it holds the last one, R gives 0.',
      'Даёт среднее Ax за время T, новое после каждого T. Без En держит последнее, R даёт 0.',
      'Annab Ax keskmise aja T kohta, uue iga T järel. Ilma En-ita hoiab viimast, R annab 0.',
    ),
    {
      pins: [EN_WORD, RESET, AX_WORD],
      out: 'number',
      params: [
        { ...time('T', 2, tr('Time T', 'Время T', 'Aeg T')), least: 1 },
        number('Sn', 100, 1, 32_767, tr('Samples in T', 'Отсчётов за T', 'Mõõtmisi ajas T')),
      ],
      icon: 'M39 33l11 15M50 33l-11 15M38 26h13',
      d: `${TWO}M19 9h12`,
      t: 'Ax',
      y: 25,
    },
  ),
  block(
    'analog',
    'ERROR',
    'ERROR',
    tr('Mathematic instruction error', 'Ошибка арифме­тической инструкции', 'Aritmeetika viga'),
    tr(
      'Switches on when the chosen block MATH has divided by zero or got too great a number.',
      'Включается, когда выбранный блок MATH поделил на ноль или получил слишком большое число.',
      'Lülitub sisse, kui valitud plokk MATH jagas nulliga või sai liiga suure arvu.',
    ),
    {
      pins: [EN_WORD, RESET],
      params: [
        { ...number('math', 0, 0, 0, tr('Block MATH', 'Блок MATH', 'Plokk MATH')), kind: 'block' },
        choice('mode', 2, tr('Error', 'Ошибка', 'Viga'), [
          tr('Division by zero', 'Деление на ноль', 'Nulliga jagamine'),
          tr('Too great a number', 'Слишком большое число', 'Liiga suur arv'),
          tr('Any of the two', 'Любая из двух', 'Kumbki neist'),
        ]),
        choice('erase', 1, tr('Switches off', 'Выключается', 'Lülitub välja'), [
          tr('Only by R', 'Только по R', 'Ainult R-iga'),
          tr('By itself', 'Сам', 'Ise'),
        ]),
      ],
      mark: '=E',
      markX: 44,
      d: TWO,
      t: '=E',
      size: 12,
    },
  ),
  block(
    'analog',
    'I_TO_F',
    'I → F',
    tr('Integer to float', 'Целое число в дробное', 'Täisarv murdarvuks'),
    tr(
      'Writes Ax × Res into the memory VM of the module as a number with a fraction. F → I takes it from there.',
      'Записывает Ax × Res в память VM модуля как дробное число. Оттуда его берёт F → I.',
      'Kirjutab Ax × Res mooduli mällu VM murdarvuna. Sealt võtab selle F → I.',
    ),
    {
      pins: [AX],
      out: 'number',
      params: [
        ADDRESS,
        { ...number('Res', 1, 0.001, 1000, tr('Multiply by, Res', 'Умножить на, Res', 'Korruta, Res')), digits: 3 },
      ],
      mark: 'I/F',
      d: ONE,
      t: 'I/F',
      size: 11,
    },
  ),
  block(
    'analog',
    'F_TO_I',
    'F → I',
    tr('Float to integer', 'Дробное число в целое', 'Murdarv täisarvuks'),
    tr(
      'Takes a number with a fraction from the memory VM of the module, divides it by Res and rounds it.',
      'Берёт дробное число из памяти VM модуля, делит на Res и округляет.',
      'Võtab murdarvu mooduli mälust VM, jagab Res-iga ja ümardab.',
    ),
    {
      out: 'number',
      params: [
        ADDRESS,
        { ...number('Res', 1, 0.001, 1000, tr('Divide by, Res', 'Разделить на, Res', 'Jaga, Res')), digits: 3 },
      ],
      mark: 'F/I',
      d: OUT,
      t: 'F/I',
      size: 11,
    },
  ),
];
