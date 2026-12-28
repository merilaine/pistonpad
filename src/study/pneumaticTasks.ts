import type { Circuit } from '../circuit/types.ts';
import {
  anyButton,
  comesOut,
  electricOnly,
  goesBack,
  has,
  IN,
  isElectric,
  OUT,
  resting,
  tap,
  twoButtons,
  until,
} from './checks.ts';
import type { Task } from './tasks.ts';

/** A+ B+ B− A−: two cylinders, the second after the first, back the other way round */
export const sequence = (c: Circuit): readonly boolean[] => {
  const first = resting(c);
  const two = (first?.cylinders.length ?? 0) >= 2;
  let best = [two, false, false];
  if (!first || !two) return best;
  for (let i = 0; i < first.buttons.length; i++) {
    const bench = resting(c);
    const start = bench?.buttons[i];
    if (!bench || !start) continue;
    const [a, b] = [(): number => bench.stroke(0), (): number => bench.stroke(1)];
    tap(bench, start);
    // B may not leave its place before A has come to the end
    if (until(bench, () => a() > 0.95 || b() > 0.05) === undefined || a() <= 0.95) continue;
    if (until(bench, () => b() > 0.95) === undefined || a() < 0.95) continue;
    best = [true, true, false];
    if (until(bench, () => b() < 0.05 || a() < 0.95) === undefined || a() < 0.95) continue;
    if (until(bench, () => a() < 0.05) !== undefined && b() < 0.05) return [true, true, true];
  }
  return best;
};

/** Only air */
export const AIR_TASKS: readonly Task[] = [
  {
    id: 'single',
    domain: 'pneumatic',
    title: { en: 'Button and cylinder', ru: 'Кнопка и цилиндр', et: 'Nupp ja silinder' },
    text: {
      en: 'Move a single-acting cylinder with a 3/2 valve that has a button.',
      ru: 'Управляй цилиндром одностороннего действия через распределитель 3/2 с кнопкой.',
      et: 'Juhi ühepoolse toimega silindrit nupuga 3/2-jaoturi abil.',
    },
    goals: [
      {
        en: 'There is a single-acting cylinder',
        ru: 'Есть цилиндр одностороннего действия',
        et: 'On ühepoolse toimega silinder',
      },
      comesOut,
      goesBack,
    ],
    check: (c) => {
      const r = anyButton(c);
      return [has(c, /^air\.single-acting/), r.out !== undefined, r.back !== undefined];
    },
  },
  {
    id: 'double',
    domain: 'pneumatic',
    title: { en: 'Double-acting cylinder', ru: 'Цилиндр двустороннего действия', et: 'Kahepoolse toimega silinder' },
    text: {
      en: 'Move a double-acting cylinder with one button. Air must bring it back too.',
      ru: 'Управляй цилиндром двустороннего действия одной кнопкой. Назад его тоже должен вернуть воздух.',
      et: 'Juhi kahepoolse toimega silindrit ühe nupuga. Ka tagasi peab selle tooma õhk.',
    },
    goals: [
      {
        en: 'There is a double-acting cylinder',
        ru: 'Есть цилиндр двустороннего действия',
        et: 'On kahepoolse toimega silinder',
      },
      comesOut,
      goesBack,
    ],
    check: (c) => {
      const r = anyButton(c);
      return [has(c, /^air\.double-acting/), r.out !== undefined, r.back !== undefined];
    },
  },
  {
    id: 'and',
    domain: 'pneumatic',
    title: { en: 'Both buttons: AND', ru: 'Обе кнопки: И', et: 'Mõlemad nupud: JA' },
    text: {
      en: 'The rod may go out only while two buttons are pressed together.',
      ru: 'Шток может выйти, только пока нажаты сразу две кнопки.',
      et: 'Vars tohib välja minna ainult siis, kui kaks nuppu on korraga vajutatud.',
    },
    goals: [
      { en: 'There are two buttons', ru: 'Есть две кнопки', et: 'On kaks nuppu' },
      { en: 'One button alone does nothing', ru: 'Одна кнопка ничего не делает', et: 'Üks nupp üksi ei tee midagi' },
      { en: 'Both together bring the rod out', ru: 'Обе вместе выдвигают шток', et: 'Mõlemad koos viivad varre välja' },
    ],
    check: (c) => {
      const r = twoButtons(c);
      return [r !== undefined, r !== undefined && !r[0] && !r[1], r?.[2] ?? false];
    },
  },
  {
    id: 'or',
    domain: 'pneumatic',
    title: { en: 'Either button: OR', ru: 'Любая кнопка: ИЛИ', et: 'Kumbki nupp: VÕI' },
    text: {
      en: 'The rod must go out from either of two buttons, as if there were two workplaces.',
      ru: 'Шток должен выходить от любой из двух кнопок, как будто есть два рабочих места.',
      et: 'Vars peab välja minema kummastki nupust, nagu oleks kaks töökohta.',
    },
    goals: [
      { en: 'There are two buttons', ru: 'Есть две кнопки', et: 'On kaks nuppu' },
      { en: 'The first button works alone', ru: 'Первая кнопка работает одна', et: 'Esimene nupp töötab üksi' },
      { en: 'The second button works alone', ru: 'Вторая кнопка работает одна', et: 'Teine nupp töötab üksi' },
    ],
    check: (c) => {
      const r = twoButtons(c);
      return [r !== undefined, r?.[0] ?? false, r?.[1] ?? false];
    },
  },
  {
    id: 'speed',
    domain: 'pneumatic',
    title: {
      en: 'Slowly out, quickly back',
      ru: 'Медленно вперёд, быстро назад',
      et: 'Aeglaselt välja, kiiresti tagasi',
    },
    text: {
      en: 'The rod must go out slowly and come back at least twice as fast. Use one-way flow control valves.',
      ru: 'Шток должен выходить медленно, а возвращаться хотя бы вдвое быстрее. Поможет дроссель с обратным клапаном.',
      et: 'Vars peab välja minema aeglaselt ja tagasi tulema vähemalt kaks korda kiiremini. Abiks on tagasilöögiga drossel.',
    },
    goals: [
      comesOut,
      {
        en: 'It takes 1.5 seconds or more to go out',
        ru: 'Выходит 1,5 секунды или дольше',
        et: 'Väljub 1,5 sekundit või kauem',
      },
      { en: 'It comes back twice as fast', ru: 'Возвращается вдвое быстрее', et: 'Tuleb tagasi kaks korda kiiremini' },
    ],
    check: (c) => {
      const { out, back } = anyButton(c);
      return [
        out !== undefined,
        out !== undefined && out >= 1.5,
        out !== undefined && back !== undefined && back <= out / 2,
      ];
    },
  },
];

/** Valves with solenoids and a circuit of 24\u00a0V */
export const ELECTRO_AIR_TASKS: readonly Task[] = [
  {
    id: 'solenoid',
    domain: 'pneumatic',
    title: { en: 'Valve with a solenoid', ru: 'Распределитель с электромагнитом', et: 'Elektromagnetiga jaotur' },
    text: {
      en: 'Draw the pneumatic circuit and the 24\u00a0V circuit: a pushbutton switches the coil of the valve.',
      ru: 'Нарисуй пневмосхему и цепь 24\u00a0В: кнопка включает катушку распределителя.',
      et: 'Joonista pneumoskeem ja 24\u00a0V ahel: nupp lülitab jaoturi mähise.',
    },
    goals: [electricOnly, comesOut, goesBack],
    check: (c) => {
      const r = anyButton(c);
      return [isElectric(c), r.out !== undefined, r.back !== undefined];
    },
  },
  {
    id: 'hold',
    domain: 'pneumatic',
    title: { en: 'Relay that holds itself', ru: 'Реле с самоподхватом', et: 'Isehoidega relee' },
    text: {
      en: 'A short press on "Start" brings the rod out and it stays there. "Stop" brings it back.',
      ru: 'Короткое нажатие «Пуск» выдвигает шток, и он остаётся. «Стоп» возвращает его.',
      et: 'Lühike vajutus nupule „Start“ viib varre välja ja see jääb sinna. „Stopp“ toob tagasi.',
    },
    goals: [
      electricOnly,
      {
        en: 'After a short press the rod goes out and stays',
        ru: 'После короткого нажатия шток выходит и остаётся',
        et: 'Pärast lühikest vajutust läheb vars välja ja jääb sinna',
      },
      { en: '"Stop" brings it back', ru: '«Стоп» возвращает его', et: '„Stopp“ toob selle tagasi' },
    ],
    check: (c) => {
      const count = resting(c)?.buttons.length ?? 0;
      for (let i = 0; i < count; i++) {
        const bench = resting(c);
        const start = bench?.buttons[i];
        if (!bench || !start || start.breaks) continue;
        tap(bench, start);
        bench.wait(4);
        if (!(bench.stroke() > OUT)) continue;
        for (const stop of bench.buttons.filter((b) => b !== start)) {
          tap(bench, stop);
          if (until(bench, () => bench.stroke() < IN) !== undefined) {
            bench.wait(1);
            if (bench.stroke() < IN) return [isElectric(c), true, true];
          }
        }
        return [isElectric(c), true, false];
      }
      return [isElectric(c), false, false];
    },
  },
  {
    id: 'auto-return',
    domain: 'pneumatic',
    title: { en: 'Returns by itself', ru: 'Возвращается сам', et: 'Tuleb ise tagasi' },
    text: {
      en: 'A short press sends the rod out. A limit switch at the end sends it back without any other button.',
      ru: 'Короткое нажатие отправляет шток вперёд. Концевик в конце хода возвращает его без других кнопок.',
      et: 'Lühike vajutus saadab varre välja. Lõpulüliti käigu lõpus saadab selle tagasi ilma teise nuputa.',
    },
    goals: [
      {
        en: 'After a short press the rod goes out to the end',
        ru: 'После короткого нажатия шток выходит до конца',
        et: 'Pärast lühikest vajutust läheb vars lõpuni välja',
      },
      { en: 'Then it comes back by itself', ru: 'Потом сам возвращается', et: 'Siis tuleb ise tagasi' },
      {
        en: 'And waits there for the next press',
        ru: 'И ждёт следующего нажатия',
        et: 'Ja ootab seal järgmist vajutust',
      },
    ],
    check: (c) => {
      const count = resting(c)?.buttons.length ?? 0;
      let best = [false, false, false];
      for (let i = 0; i < count; i++) {
        const bench = resting(c);
        const start = bench?.buttons[i];
        if (!bench || !start) continue;
        tap(bench, start);
        if (until(bench, () => bench.stroke() > OUT - 0.02) === undefined) continue;
        const back = until(bench, () => bench.stroke() < IN) !== undefined;
        bench.wait(3);
        const now = [true, back, back && bench.stroke() < IN];
        if (now.every(Boolean)) return now;
        best = now;
      }
      return best;
    },
  },
  {
    id: 'sequence',
    domain: 'pneumatic',
    title: { en: 'Two cylinders: A+ B+ B− A−', ru: 'Два цилиндра: A+ B+ B− A−', et: 'Kaks silindrit: A+ B+ B− A−' },
    text: {
      en: 'After a short press the first cylinder goes out, then the second. The second comes back, then the first.',
      ru: 'После короткого нажатия выходит первый цилиндр, потом второй. Возвращается второй, потом первый.',
      et: 'Pärast lühikest vajutust väljub esimene silinder, siis teine. Tagasi tuleb teine, siis esimene.',
    },
    goals: [
      { en: 'There are two cylinders', ru: 'Есть два цилиндра', et: 'On kaks silindrit' },
      {
        en: 'The second goes out after the first',
        ru: 'Второй выходит после первого',
        et: 'Teine väljub pärast esimest',
      },
      {
        en: 'The second comes back first, then the other one',
        ru: 'Сначала возвращается второй, потом первый',
        et: 'Enne tuleb tagasi teine, siis esimene',
      },
    ],
    check: sequence,
  },
];
