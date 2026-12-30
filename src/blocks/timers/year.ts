import { looking, type Param, PULSE } from '../clock.ts';
import { block, choice, date, number, OUT, tr } from '../kit.ts';
import { dateText, type Words } from '../words.ts';

/** From 0:00 of the first date to 0:00 of the second one */
const isYearOn = (param: Param, ms: number): boolean => {
  const d = new Date(ms);
  const [year, month, day] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
  const [from, to, first, last] = [param('from'), param('to'), param('year1'), param('year2')];
  if (year < first || year > last) return false;
  const between = (now: number, a: number, b: number): boolean => (a <= b ? now >= a && now < b : now >= a || now < b);
  switch (param('every')) {
    case 1:
      return between(day, from % 100, to % 100);
    case 2: {
      const now = year * 10_000 + month * 100 + day;
      return now >= first * 10_000 + from && now < last * 10_000 + to;
    }
    default:
      return between(month * 100 + day, from, to);
  }
};

const dates = ({ value }: Words): string[] =>
  value('every') === 1
    ? [`${value('from') % 100} – ${value('to') % 100}`]
    : [`${dateText(value('from'))}–${dateText(value('to'))}`];

export const YEAR = block({
  type: 'YEAR',
  code: 'YEAR',
  group: 'timers',
  names: tr('Yearly timer', 'Годовой таймер', 'Aastataimer'),
  hint: tr(
    'Is on from one date to another, from 0:00 to 0:00. Every year, every month, or once from the first year to the last one.',
    'Включён от одной даты до другой, с 0:00 до 0:00. Каждый год, каждый месяц или один раз от первого года до последнего.',
    'On sees ühest kuupäevast teiseni, kella 0.00-st kella 0.00-ni. Igal aastal, iga kuu või üks kord esimesest aastast viimaseni.',
  ),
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
  picture: { d: `${OUT}M17 11h16v15H17zM17 15h16M20 19h3M26 19h3M20 23h3` },
  looks: isYearOn,
  words: dates,
  work: looking(isYearOn),
  logo: { name: 'YearClockBlock' },
});
