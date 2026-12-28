import { Bench } from './bench.ts';
import { bestButton, has, lampOf, tap, until } from './checks.ts';
import type { Task } from './tasks.ts';

export const ELECTRIC_TASKS: readonly Task[] = [
  {
    id: 'el-lamp',
    domain: 'electric',
    title: { en: 'Button and lamp', ru: 'Кнопка и лампа', et: 'Nupp ja lamp' },
    text: {
      en: 'The lamp shines while the button is pressed. 24\u00a0V, no relay.',
      ru: 'Лампа горит, пока нажата кнопка. 24\u00a0В, без реле.',
      et: 'Lamp põleb, kuni nuppu hoitakse. 24\u00a0V, ilma releeta.',
    },
    goals: [
      { en: 'There is a lamp', ru: 'Есть лампа', et: 'On lamp' },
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
      has(c, /^el\.indicator-light/),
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
    id: 'el-hold',
    domain: 'electric',
    title: { en: 'Relay that holds itself', ru: 'Реле с самоподхватом', et: 'Isehoidega relee' },
    text: {
      en: '"Start" switches the lamp on, "Stop" switches it off, both with a short press. One contact of the relay holds the relay itself.',
      ru: '«Пуск» включает лампу, «Стоп» выключает, оба коротким нажатием. Один контакт реле держит само реле.',
      et: '„Start“ lülitab lambi sisse, „Stopp“ välja, mõlemad lühikese vajutusega. Üks relee kontakt hoiab releed ennast.',
    },
    goals: [
      { en: 'There is a relay', ru: 'Есть реле', et: 'On relee' },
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
      has(c, /^el\.relay/),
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
    id: 'el-two',
    domain: 'electric',
    title: { en: 'Lamp from two places', ru: 'Лампа из двух мест', et: 'Lamp kahest kohast' },
    text: {
      en: 'Two switches, at the bottom and at the top of the stairs. Each of them switches the lamp on and off.',
      ru: 'Два выключателя, внизу и наверху лестницы. Любой из них включает и выключает лампу.',
      et: 'Kaks lülitit, trepi all ja üleval. Kumbki lülitab lambi sisse ja välja.',
    },
    goals: [
      {
        en: 'There are two switches that stay',
        ru: 'Есть два выключателя, которые остаются нажатыми',
        et: 'On kaks lülitit, mis jäävad asendisse',
      },
      { en: 'Each of them switches the lamp on', ru: 'Каждый включает лампу', et: 'Kumbki lülitab lambi sisse' },
      {
        en: 'Each of them switches it off, wherever it was switched on',
        ru: 'Каждый выключает её, где бы её ни включили',
        et: 'Kumbki lülitab selle välja, ükskõik kust see sisse lülitati',
      },
    ],
    check: (c) => {
      const bench = new Bench(c);
      const lit = lampOf(c, bench);
      const [a, b] = bench.buttons.filter((x) => x.stays);
      if (!a || !b) return [false, false, false];
      // the lamp after every click: first, second, second, first, second, first
      bench.wait(0.4);
      const start = lit();
      const seen = [a, b, b, a, b, a].map((x) => {
        bench.press(x);
        bench.wait(0.4);
        return lit() !== start;
      });
      const changes = seen.every((s, i) => s === (i % 2 === 0));
      return [true, seen.some(Boolean) && changes, changes];
    },
  },
  {
    id: 'el-off-delay',
    domain: 'electric',
    title: { en: 'The light stays on for a while', ru: 'Свет горит ещё немного', et: 'Valgus põleb veel veidi' },
    text: {
      en: 'When the button is released, the lamp shines 3 more seconds and goes off by itself. A relay with off-delay helps.',
      ru: 'Кнопку отпустили, а лампа горит ещё 3 секунды и гаснет сама. Поможет реле с выдержкой на выключение.',
      et: 'Kui nupp lahti lastakse, põleb lamp veel 3 sekundit ja kustub ise. Abiks on väljalülitusviitega relee.',
    },
    goals: [
      {
        en: 'The lamp shines while the button is pressed',
        ru: 'Лампа горит, пока кнопка нажата',
        et: 'Lamp põleb, kuni nuppu hoitakse',
      },
      {
        en: 'Then it shines about 3 more seconds',
        ru: 'Потом горит ещё около 3 секунд',
        et: 'Siis põleb veel umbes 3 sekundit',
      },
      { en: 'And goes off by itself', ru: 'И гаснет сама', et: 'Ja kustub ise' },
    ],
    check: (c) =>
      bestButton(c, 3, (bench, button) => {
        const lit = lampOf(c, bench);
        bench.wait(0.5);
        const rests = !lit();
        bench.press(button);
        bench.wait(1);
        const on = rests && lit();
        bench.release(button);
        const after = on ? until(bench, () => !lit(), 8) : undefined;
        return [on, after !== undefined && after > 2.6 && after < 3.5, after !== undefined];
      }),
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
