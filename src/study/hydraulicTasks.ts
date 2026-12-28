import { anyButton, comesOut, electricOnly, goesBack, has, isElectric, resting, until } from './checks.ts';
import type { Task } from './tasks.ts';

/** Only oil */
export const OIL_TASKS: readonly Task[] = [
  {
    id: 'oil-first',
    domain: 'hydraulic',
    title: { en: 'Pump, valve and cylinder', ru: 'Насос, распределитель и цилиндр', et: 'Pump, jaotur ja silinder' },
    text: {
      en: 'A 4/2 valve with a lever moves a double-acting cylinder. A relief valve protects the pump.',
      ru: 'Распределитель 4/2 с рычагом двигает цилиндр двустороннего действия. Предохранительный клапан защищает насос.',
      et: 'Hoovaga 4/2-jaotur liigutab kahepoolse toimega silindrit. Kaitseklapp kaitseb pumpa.',
    },
    goals: [
      {
        en: 'There is a pump and a pressure relief valve',
        ru: 'Есть насос и предохранительный клапан',
        et: 'On pump ja kaitseklapp',
      },
      comesOut,
      goesBack,
    ],
    check: (c) => {
      const r = anyButton(c);
      return [has(c, /^oil\..*pump/) && has(c, /^oil\.pressure-relief/), r.out !== undefined, r.back !== undefined];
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
    id: 'oil-speed',
    domain: 'hydraulic',
    title: {
      en: 'Slowly out, quickly back',
      ru: 'Медленно вперёд, быстро назад',
      et: 'Aeglaselt välja, kiiresti tagasi',
    },
    text: {
      en: 'The rod goes out slowly, like a feed, and comes back at least twice as fast. A one-way flow control valve helps.',
      ru: 'Шток выходит медленно, как подача, а возвращается хотя бы вдвое быстрее. Поможет дроссель с обратным клапаном.',
      et: 'Vars väljub aeglaselt nagu ettenihe ja tuleb tagasi vähemalt kaks korda kiiremini. Abiks on tagasilöögiga drossel.',
    },
    goals: [
      comesOut,
      {
        en: 'It takes 5 seconds or more to go out',
        ru: 'Выходит 5 секунд или дольше',
        et: 'Väljub 5 sekundit või kauem',
      },
      { en: 'It comes back twice as fast', ru: 'Возвращается вдвое быстрее', et: 'Tuleb tagasi kaks korda kiiremini' },
    ],
    check: (c) => {
      const { out, back } = anyButton(c);
      return [
        out !== undefined,
        out !== undefined && out >= 5,
        out !== undefined && back !== undefined && back <= out / 2,
      ];
    },
  },
];

/** Valves with solenoids and a circuit of 24\u00a0V */
export const ELECTRO_OIL_TASKS: readonly Task[] = [
  {
    id: 'oil-solenoid',
    domain: 'hydraulic',
    title: { en: 'Valve with a solenoid', ru: 'Распределитель с электромагнитом', et: 'Elektromagnetiga jaotur' },
    text: {
      en: 'Draw the hydraulic circuit and the 24\u00a0V circuit: a pushbutton switches the coil of the 4/2 valve.',
      ru: 'Нарисуй гидросхему и цепь 24\u00a0В: кнопка включает катушку распределителя 4/2.',
      et: 'Joonista hüdroskeem ja 24\u00a0V ahel: nupp lülitab 4/2-jaoturi mähise.',
    },
    goals: [electricOnly, comesOut, goesBack],
    check: (c) => {
      const r = anyButton(c);
      return [isElectric(c), r.out !== undefined, r.back !== undefined];
    },
  },
];
