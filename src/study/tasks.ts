import type { Domain } from '../catalog/types.ts';
import { valveOf } from '../circuit/parts.ts';
import type { Circuit } from '../circuit/types.ts';
import type { Translated } from '../i18n/lang.ts';
import { Bench, type Button } from './bench.ts';

/** A circuit to build, and what it must do. The program tries it out by itself */
export interface Task {
  readonly id: string;
  readonly domain: Domain;
  readonly title: Translated;
  readonly text: Translated;
  readonly goals: readonly Translated[];
  /** One answer for every goal */
  readonly check: (circuit: Circuit) => readonly boolean[];
}

const OUT = 0.98;
const IN = 0.02;
/** Time a rod gets for its way, seconds */
const LONG_S = 8;

const has = (circuit: Circuit, type: RegExp): boolean => circuit.parts.some((p) => type.test(p.type));

/** Waits until something is true, at most "limit" seconds. Returns the time, or undefined */
const until = (bench: Bench, isTrue: () => boolean, limit = LONG_S): number | undefined => {
  for (let t = 0; t <= limit; t += 0.02) {
    if (isTrue()) return t;
    bench.wait(0.02);
  }
  return undefined;
};

/** A cylinder on the bench whose rod is in and stays in while nobody touches anything */
const resting = (circuit: Circuit): Bench | undefined => {
  const bench = new Bench(circuit);
  if (bench.cylinders.length === 0) return undefined;
  bench.wait(2);
  return bench.stroke() < IN && !bench.isShort ? bench : undefined;
};

/** Holds buttons until the rod is out, then lets them go and waits until it is in again */
const outAndBack = (
  circuit: Circuit,
  choose: (b: Bench) => readonly Button[],
): { readonly out?: number | undefined; readonly back?: number | undefined } => {
  const bench = resting(circuit);
  const buttons = bench ? choose(bench) : [];
  if (!bench || buttons.length === 0) return {};
  bench.press(...buttons);
  const out = until(bench, () => bench.stroke() > OUT);
  bench.wait(0.3);
  if (out === undefined || bench.stroke() < OUT) return {};
  bench.release(...buttons);
  return { out, back: until(bench, () => bench.stroke() < IN) };
};

const anyButton = (circuit: Circuit): ReturnType<typeof outAndBack> => {
  const count = resting(circuit)?.buttons.length ?? 0;
  let best: ReturnType<typeof outAndBack> = {};
  for (let i = 0; i < count; i++) {
    const now = outAndBack(circuit, (b) => b.buttons.slice(i, i + 1));
    if (now.back !== undefined) return now;
    if (now.out !== undefined) best = now;
  }
  return best;
};

/** Presses a button for a moment, as a hand does */
const tap = (bench: Bench, button: Button): void => {
  bench.press(button);
  bench.wait(0.4);
  bench.release(button);
};

/** Which of two buttons brings the rod out: the first alone, the second alone, both */
const twoButtons = (circuit: Circuit): readonly [boolean, boolean, boolean] | undefined => {
  if ((resting(circuit) ? new Bench(circuit).buttons.length : 0) < 2) return undefined;
  const moves = (pick: readonly number[]): boolean =>
    outAndBack(circuit, (b) => pick.flatMap((i) => b.buttons[i] ?? [])).out !== undefined;
  return [moves([0]), moves([1]), moves([0, 1])];
};

const comesOut: Translated = {
  en: 'While the button is pressed the rod goes out to the end',
  ru: 'Пока кнопка нажата, шток выдвигается до конца',
  et: 'Kuni nuppu hoitakse, liigub vars lõpuni välja',
};
const goesBack: Translated = {
  en: 'When the button is released the rod goes back',
  ru: 'Кнопку отпустили, и шток вернулся',
  et: 'Kui nupp lahti lastakse, läheb vars tagasi',
};
const electricOnly: Translated = {
  en: 'The valve is moved by a solenoid, not by hand',
  ru: 'Распределитель переключает электромагнит, а не рука',
  et: 'Jaoturit lülitab elektromagnet, mitte käsi',
};
const isElectric = (c: Circuit): boolean =>
  has(c, /^el\.(valve-solenoid|proportional-valve-solenoid)/) &&
  new Bench(c).buttons.every((b) => b.electric) &&
  c.parts.some((p) => valveOf(p));

export const TASKS: readonly Task[] = [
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
  {
    id: 'solenoid',
    domain: 'pneumatic',
    title: { en: 'Valve with a solenoid', ru: 'Распределитель с электромагнитом', et: 'Elektromagnetiga jaotur' },
    text: {
      en: 'Draw the pneumatic circuit and the 24 V circuit: a pushbutton switches the coil of the valve.',
      ru: 'Нарисуй пневмосхему и цепь 24 В: кнопка включает катушку распределителя.',
      et: 'Joonista pneumoskeem ja 24 V ahel: nupp lülitab jaoturi mähise.',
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
    check: (c) => {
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
    },
  },
  {
    id: 'lift',
    domain: 'hydraulic',
    title: { en: 'Hydraulic lift', ru: 'Гидравлический подъёмник', et: 'Hüdrauliline tõstuk' },
    text: {
      en: 'A valve with three positions moves the cylinder both ways. When nobody presses anything, the rod stays where it is.',
      ru: 'Распределитель с тремя положениями двигает цилиндр в обе стороны. Когда никто ничего не нажимает, шток стоит на месте.',
      et: 'Kolme asendiga jaotur liigutab silindrit mõlemas suunas. Kui keegi midagi ei vajuta, seisab vars paigal.',
    },
    goals: [
      {
        en: 'One control sends the rod out',
        ru: 'Одно управление выдвигает шток',
        et: 'Üks juhtimine viib varre välja',
      },
      {
        en: 'When it is released halfway, the rod stops and holds',
        ru: 'Отпустили на полпути, и шток остановился и держит',
        et: 'Kui see poolel teel lahti lasta, vars seisab ja hoiab',
      },
      { en: 'The other one brings it back', ru: 'Второе возвращает его', et: 'Teine toob selle tagasi' },
    ],
    check: (c) => {
      const count = resting(c)?.buttons.length ?? 0;
      let best = [false, false, false];
      for (let i = 0; i < count; i++) {
        const bench = resting(c);
        const out = bench?.buttons[i];
        if (!bench || !out) continue;
        bench.press(out);
        if (until(bench, () => bench.stroke() > 0.4) === undefined) continue;
        bench.release(out);
        bench.wait(0.3);
        const place = bench.stroke();
        bench.wait(3);
        const holds = place < 0.95 && Math.abs(bench.stroke() - place) < 0.01;
        if (holds || !best[0]) best = [true, holds, false];
        for (const back of bench.buttons.filter((b) => b !== out)) {
          bench.press(back);
          const isBack = until(bench, () => bench.stroke() < 0.05) !== undefined;
          bench.release(back);
          if (isBack && holds) return [true, true, true];
        }
      }
      return best;
    },
  },
  {
    id: 'motor',
    domain: 'electric',
    title: { en: 'Motor starter', ru: 'Пускатель мотора', et: 'Mootori käiviti' },
    text: {
      en: 'A three-phase motor with a breaker, a contactor and an overload relay or a motor breaker. "Start" and "Stop" are short presses.',
      ru: 'Трёхфазный мотор с автоматом, контактором и тепловым реле или автоматом защиты двигателя. «Пуск» и «Стоп» нажимаются коротко.',
      et: 'Kolmefaasiline mootor kaitselüliti, kontaktori ja termorelee või mootorikaitselülitiga. „Start“ ja „Stopp“ on lühikesed vajutused.',
    },
    goals: [
      {
        en: 'The motor is protected from a short circuit and from overload',
        ru: 'Мотор защищён от замыкания и от перегрузки',
        et: 'Mootor on lühise ja ülekoormuse eest kaitstud',
      },
      {
        en: 'After a short press on "Start" it runs on',
        ru: 'После короткого «Пуск» мотор продолжает работать',
        et: 'Pärast lühikest vajutust „Start“ töötab mootor edasi',
      },
      { en: '"Stop" stops it', ru: '«Стоп» останавливает его', et: '„Stopp“ peatab selle' },
    ],
    check: (c) => {
      const isSafe =
        has(c, /^el\.motor-breaker/) || (has(c, /^el\.overload-relay/) && has(c, /^el\.(breaker|fuse|rcbo)/));
      const motor = c.parts.find((p) => p.type.startsWith('el.motor-three-phase'));
      if (!motor) return [false, false, false];
      const first = new Bench(c);
      for (const [i, b] of first.buttons.entries()) {
        if (b.breaks) continue;
        const bench = new Bench(c);
        const [start] = bench.buttons.slice(i, i + 1);
        if (!start) continue;
        const speed = (): number => Math.abs(bench.state(motor).value?.amount ?? 0);
        bench.wait(0.5);
        if (speed() > 100) return [isSafe, false, false];
        tap(bench, start);
        bench.wait(3);
        if (speed() < 500 || bench.tripped) continue;
        for (const stop of bench.buttons.filter((x) => x !== start)) {
          tap(bench, stop);
          bench.wait(6);
          if (speed() < 100) return [isSafe, true, true];
        }
        return [isSafe, true, false];
      }
      return [isSafe, false, false];
    },
  },
];
