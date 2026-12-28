import { Bench } from './bench.ts';
import { bestButton, hasProgram, IN, lampOf, OUT, programOnly, tap, until } from './checks.ts';
import { sequence } from './pneumaticTasks.ts';
import type { Task } from './tasks.ts';

/** Programs for the logic module, from one button to two cylinders */
export const PLC_TASKS: readonly Task[] = [
  {
    id: 'plc-lamp',
    domain: 'electric',
    title: { en: 'Button and lamp', ru: 'Кнопка и лампа', et: 'Nupp ja lamp' },
    text: {
      en: 'The first program: the button at input I1 switches the lamp at output Q1.',
      ru: 'Первая программа: кнопка на входе I1 включает лампу на выходе Q1.',
      et: 'Esimene programm: nupp sisendil I1 lülitab lampi väljundil Q1.',
    },
    goals: [
      programOnly,
      {
        en: 'The lamp shines while the button is pressed',
        ru: 'Лампа горит, пока кнопка нажата',
        et: 'Lamp põleb, kuni nuppu hoitakse',
      },
      {
        en: 'It goes off when the button is released',
        ru: 'Кнопку отпустили, и лампа погасла',
        et: 'Kui nupp lahti lastakse, lamp kustub',
      },
    ],
    check: (c) => [
      hasProgram(c),
      ...bestButton(c, 2, (bench, button) => {
        const lit = lampOf(c, bench);
        bench.wait(0.5);
        const rests = !lit();
        bench.press(button);
        bench.wait(0.6);
        const on = rests && lit();
        bench.release(button);
        bench.wait(0.6);
        return [on, on && !lit()];
      }),
    ],
  },
  {
    id: 'plc-hold',
    domain: 'electric',
    title: { en: 'Start and Stop', ru: 'Пуск и стоп', et: 'Start ja stopp' },
    text: {
      en: 'One button switches the lamp on, another one off. Both are pressed for a moment. The block RS helps.',
      ru: 'Одна кнопка включает лампу, другая выключает. Обе нажимаются коротко. Поможет блок RS.',
      et: 'Üks nupp lülitab lambi sisse, teine välja. Mõlemat vajutatakse korraks. Abiks on plokk RS.',
    },
    goals: [
      programOnly,
      {
        en: 'After a short press on "Start" the lamp shines and stays on',
        ru: 'После короткого «Пуск» лампа горит и не гаснет',
        et: 'Pärast lühikest vajutust „Start“ lamp põleb ja jääb põlema',
      },
      {
        en: 'A short press on "Stop" switches it off',
        ru: 'Короткий «Стоп» выключает её',
        et: 'Lühike „Stopp“ lülitab selle välja',
      },
    ],
    check: (c) => [
      hasProgram(c),
      ...bestButton(c, 2, (bench, start) => {
        const lit = lampOf(c, bench);
        bench.wait(0.5);
        if (lit() || start.breaks) return [false, false];
        tap(bench, start);
        bench.wait(2);
        if (!lit()) return [false, false];
        for (const stop of bench.buttons.filter((b) => b !== start)) {
          tap(bench, stop);
          bench.wait(1);
          if (!lit()) return [true, true];
        }
        return [true, false];
      }),
    ],
  },
  {
    id: 'plc-toggle',
    domain: 'electric',
    title: { en: 'One button: on and off', ru: 'Одна кнопка: включить и выключить', et: 'Üks nupp: sisse ja välja' },
    text: {
      en: 'The first press switches the lamp on, the next one switches it off. The block TOGGLE helps.',
      ru: 'Первое нажатие включает лампу, следующее выключает. Поможет блок TOGGLE.',
      et: 'Esimene vajutus lülitab lambi sisse, järgmine välja. Abiks on plokk TOGGLE.',
    },
    goals: [
      programOnly,
      {
        en: 'The first press switches the lamp on, and it stays on',
        ru: 'Первое нажатие включает лампу, и она горит дальше',
        et: 'Esimene vajutus lülitab lambi sisse ja see jääb põlema',
      },
      {
        en: 'The second press of the same button switches it off',
        ru: 'Второе нажатие той же кнопки выключает её',
        et: 'Sama nupu teine vajutus lülitab selle välja',
      },
    ],
    check: (c) => [
      hasProgram(c),
      ...bestButton(c, 2, (bench, button) => {
        const lit = lampOf(c, bench);
        bench.wait(0.5);
        if (lit()) return [false, false];
        tap(bench, button);
        bench.wait(1.5);
        const on = lit();
        tap(bench, button);
        bench.wait(1.5);
        return [on, on && !lit()];
      }),
    ],
  },
  {
    id: 'plc-delay',
    domain: 'electric',
    title: { en: 'On after 3 seconds', ru: 'Включить через 3 секунды', et: 'Sisse 3 sekundi pärast' },
    text: {
      en: 'The lamp comes on when the button has been held for 3 seconds. The block TON helps.',
      ru: 'Лампа загорается, когда кнопку держат 3 секунды. Поможет блок TON.',
      et: 'Lamp süttib, kui nuppu on hoitud 3 sekundit. Abiks on plokk TON.',
    },
    goals: [
      programOnly,
      {
        en: 'The lamp comes on after 3 seconds, not earlier',
        ru: 'Лампа загорается через 3 секунды, не раньше',
        et: 'Lamp süttib 3 sekundi pärast, mitte varem',
      },
      { en: 'A short press does nothing', ru: 'Короткое нажатие ничего не делает', et: 'Lühike vajutus ei tee midagi' },
    ],
    check: (c) => [
      hasProgram(c),
      ...bestButton(c, 2, (bench, button) => {
        const lit = lampOf(c, bench);
        bench.wait(0.5);
        if (lit()) return [false, false];
        tap(bench, button);
        const early = until(bench, lit, 4) !== undefined;
        bench.press(button);
        const after = until(bench, lit, 6);
        return [after !== undefined && after > 2.7 && after < 3.4, after !== undefined && !early];
      }),
    ],
  },
  {
    id: 'plc-blink',
    domain: 'electric',
    title: { en: 'Blinking lamp', ru: 'Мигающая лампа', et: 'Vilkuv lamp' },
    text: {
      en: 'While the switch is on, the lamp blinks: a second on, a second off. The block CLK helps.',
      ru: 'Пока выключатель включён, лампа мигает: секунду горит, секунду нет. Поможет блок CLK.',
      et: 'Kuni lüliti on sees, vilgub lamp: sekund põleb, sekund mitte. Abiks on plokk CLK.',
    },
    goals: [
      programOnly,
      {
        en: 'The lamp blinks: a second on, a second off',
        ru: 'Лампа мигает: секунду горит, секунду нет',
        et: 'Lamp vilgub: sekund põleb, sekund mitte',
      },
      {
        en: 'When the switch is off, the lamp stays dark',
        ru: 'Выключатель выключен, и лампа не горит',
        et: 'Kui lüliti on väljas, lamp ei põle',
      },
    ],
    check: (c) => [
      hasProgram(c),
      ...bestButton(c, 2, (bench, button) => {
        const lit = lampOf(c, bench);
        const flashes = (seconds: number): number => {
          let [count, was] = [0, lit()];
          for (let t = 0; t < seconds; t += 0.02) {
            bench.wait(0.02);
            if (lit() && !was) count++;
            was = lit();
          }
          return count;
        };
        const isDark = flashes(2) === 0 && !lit();
        bench.press(button);
        const count = flashes(5.5);
        bench.release(button);
        bench.wait(1);
        const blinks = isDark && count >= 2 && count <= 4;
        return [blinks, blinks && flashes(2) === 0 && !lit()];
      }),
    ],
  },
  {
    id: 'plc-count',
    domain: 'electric',
    title: { en: 'Count to five', ru: 'Считать до пяти', et: 'Loe viieni' },
    text: {
      en: 'The lamp comes on after five presses. Another button starts the counting again. The block CTUD helps.',
      ru: 'Лампа загорается после пяти нажатий. Другая кнопка начинает счёт заново. Поможет блок CTUD.',
      et: 'Lamp süttib pärast viit vajutust. Teine nupp alustab loendust uuesti. Abiks on plokk CTUD.',
    },
    goals: [
      programOnly,
      {
        en: 'The lamp comes on at the fifth press, not earlier',
        ru: 'Лампа загорается на пятом нажатии, не раньше',
        et: 'Lamp süttib viienda vajutusega, mitte varem',
      },
      { en: 'Another button switches it off', ru: 'Другая кнопка выключает её', et: 'Teine nupp lülitab selle välja' },
    ],
    check: (c) => [
      hasProgram(c),
      ...bestButton(c, 2, (bench, button) => {
        const lit = lampOf(c, bench);
        const seen: boolean[] = [];
        for (let i = 0; i < 5; i++) {
          bench.wait(0.4);
          seen.push(lit());
          tap(bench, button);
        }
        bench.wait(0.4);
        if (seen.some(Boolean) || !lit()) return [false, false];
        for (const reset of bench.buttons.filter((b) => b !== button)) {
          tap(bench, reset);
          bench.wait(0.5);
          if (!lit()) return [true, true];
        }
        return [true, false];
      }),
    ],
  },
  {
    id: 'plc-pressure',
    domain: 'pneumatic',
    title: { en: 'Lamp by the pressure', ru: 'Лампа по давлению', et: 'Lamp rõhu järgi' },
    text: {
      en: 'An analog pressure sensor comes to AI1. The lamp comes on above 4 bar and goes off below 3 bar. The block TRIG helps: with a sensor for 10 bar, 4 bar is the number 400.',
      ru: 'Аналоговый датчик давления подключён к AI1. Лампа загорается выше 4 бар и гаснет ниже 3 бар. Поможет блок TRIG: у датчика на 10 бар число 400 это 4 бар.',
      et: 'Analoogne rõhuandur on ühendatud sisendisse AI1. Lamp süttib üle 4 bar ja kustub alla 3 bar. Abiks on plokk TRIG: 10-baarise anduri puhul on arv 400 ehk 4 bar.',
    },
    goals: [
      programOnly,
      {
        en: 'At 5 bar the lamp shines, at 2 bar it does not',
        ru: 'При 5 бар лампа горит, при 2 бар нет',
        et: 'Rõhul 5 bar lamp põleb, rõhul 2 bar mitte',
      },
      {
        en: 'At 3.5 bar it stays as it was before',
        ru: 'При 3,5 бар остаётся такой, какой была',
        et: 'Rõhul 3,5 bar jääb selliseks, nagu oli',
      },
    ],
    check: (c) => {
      const bench = new Bench(c);
      const lit = lampOf(c, bench);
      const at = (pressureBar: number): boolean => {
        bench.set('air.compressed-air-supply', { pressureBar });
        bench.wait(4);
        return lit();
      };
      const [low, rising, high, falling, end] = [at(2), at(3.5), at(5), at(3.5), at(2)];
      const switches = !low && high && !end;
      return [hasProgram(c), switches, switches && !rising && falling];
    },
  },
  {
    id: 'plc-ramp',
    domain: 'electric',
    title: { en: 'Slow start', ru: 'Плавный разгон', et: 'Sujuv käivitus' },
    text: {
      en: 'A switch at I1. The voltage at AQ1 rises evenly from 0 to 10 V in about 5 seconds, a voltmeter shows it. The block RAMP helps.',
      ru: 'Выключатель на I1. Напряжение на AQ1 плавно растёт от 0 до 10 В примерно за 5 секунд, его показывает вольтметр. Поможет блок RAMP.',
      et: 'Lüliti sisendil I1. Pinge väljundil AQ1 tõuseb ühtlaselt 0-lt 10 V-ni umbes 5 sekundiga, seda näitab voltmeeter. Abiks on plokk RAMP.',
    },
    goals: [
      {
        en: 'A program gives a number to an analog output',
        ru: 'Программа выдаёт число на аналоговый выход',
        et: 'Programm annab arvu analoogväljundile',
      },
      {
        en: 'The voltage rises to 10 V in 4 to 6 seconds',
        ru: 'Напряжение доходит до 10 В за 4–6 секунд',
        et: 'Pinge jõuab 10 V-ni 4–6 sekundiga',
      },
      {
        en: 'It rises evenly, and without the switch it is 0 V',
        ru: 'Растёт равномерно, а без выключателя там 0 В',
        et: 'Tõuseb ühtlaselt, ilma lülitita on seal 0 V',
      },
    ],
    check: (c) => {
      const meter = c.parts.find((p) => p.type === 'el.voltmeter');
      return [
        hasProgram(c, 'AQ'),
        ...bestButton(c, 2, (bench, button) => {
          const volts = (): number => (meter && bench.state(meter).value?.amount) ?? 0;
          bench.wait(0.5);
          const rests = Math.abs(volts()) < 0.2;
          bench.press(button);
          const half = until(bench, () => volts() > 5, 8);
          const rest = half === undefined ? undefined : until(bench, () => volts() > 9.8, 8);
          if (!rests || half === undefined || rest === undefined) return [false, false];
          const [whole, isEven] = [half + rest, Math.abs(half - rest) < 0.6];
          bench.release(button);
          bench.wait(8);
          const isGood = whole > 3.9 && whole < 6.1;
          return [isGood, isGood && isEven && Math.abs(volts()) < 0.2];
        }),
      ];
    },
  },
  {
    id: 'plc-cylinder',
    domain: 'pneumatic',
    title: { en: 'Cylinder that waits', ru: 'Цилиндр с выдержкой', et: 'Silinder, mis ootab' },
    text: {
      en: 'After a short press the rod goes out, stays there for 2 seconds and comes back by itself. Limit switches come to the inputs of the module.',
      ru: 'После короткого нажатия шток выходит, стоит 2 секунды и сам возвращается. Концевики подключаются ко входам модуля.',
      et: 'Pärast lühikest vajutust väljub vars, seisab 2 sekundit ja tuleb ise tagasi. Lõpulülitid lähevad mooduli sisenditesse.',
    },
    goals: [
      programOnly,
      {
        en: 'After a short press the rod goes out to the end',
        ru: 'После короткого нажатия шток выходит до конца',
        et: 'Pärast lühikest vajutust läheb vars lõpuni välja',
      },
      {
        en: 'It stays there for about 2 seconds and comes back by itself',
        ru: 'Стоит там около 2 секунд и сам возвращается',
        et: 'Seisab seal umbes 2 sekundit ja tuleb ise tagasi',
      },
    ],
    check: (c) => [
      hasProgram(c),
      ...bestButton(c, 2, (bench, button) => {
        bench.wait(2);
        if (!(bench.stroke() < IN)) return [false, false];
        tap(bench, button);
        if (until(bench, () => bench.stroke() > OUT) === undefined) return [false, false];
        const stays = until(bench, () => bench.stroke() < OUT, 5);
        const isBack = until(bench, () => bench.stroke() < IN) !== undefined;
        bench.wait(3);
        return [true, stays !== undefined && stays > 1.6 && stays < 2.8 && isBack && bench.stroke() < IN];
      }),
    ],
  },
  {
    id: 'plc-sequence',
    domain: 'pneumatic',
    title: { en: 'Two cylinders with a program', ru: 'Два цилиндра с программой', et: 'Kaks silindrit programmiga' },
    text: {
      en: 'The sequence A+ B+ B− A− after a short press, and the module does it.',
      ru: 'Цикл A+ B+ B− A− после короткого нажатия, и делает его модуль.',
      et: 'Tsükkel A+ B+ B− A− pärast lühikest vajutust, ja teeb seda moodul.',
    },
    goals: [
      programOnly,
      {
        en: 'The second cylinder goes out after the first',
        ru: 'Второй цилиндр выходит после первого',
        et: 'Teine silinder väljub pärast esimest',
      },
      {
        en: 'The second comes back first, then the other one',
        ru: 'Сначала возвращается второй, потом первый',
        et: 'Enne tuleb tagasi teine, siis esimene',
      },
    ],
    check: (c) => [hasProgram(c), ...sequence(c).slice(1)],
  },
];
