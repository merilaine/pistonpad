import { blockDef, type ParamDef, type ParamId } from '../catalog/blocks.ts';
import type { Lang, Translated } from '../i18n/lang.ts';
import { formatNumber } from './labels.ts';
import { givesNumber, nameOfBlock, paramOf } from './logic.ts';
import type { LogicBlock, LogicProgram, TimeUnit } from './types.ts';

/* What is written under the blocks of a program: their settings, and what they count while it runs */

const UNIT_S: Readonly<Record<TimeUnit, number>> = { s: 1, min: 60, h: 3600 };
export const UNIT_NAMES: Readonly<Record<TimeUnit, Translated>> = {
  s: { en: 's', ru: 'с', et: 's' },
  min: { en: 'min', ru: 'мин', et: 'min' },
  h: { en: 'h', ru: 'ч', et: 'h' },
};
export const secondsIn = (unit: TimeUnit): number => UNIT_S[unit];

/** "2 с", "1,5 мин": in the unit the user has chosen */
export const timeText = (seconds: number, unit: TimeUnit, lang: Lang): string =>
  `${formatNumber(Math.round((seconds / UNIT_S[unit]) * 100) / 100, lang)} ${UNIT_NAMES[unit][lang]}`;

/** Time of a block while it runs: always with one digit after the comma */
const runningTime = (seconds: number, unit: TimeUnit, lang: Lang): string => {
  const value = Math.floor((seconds / UNIT_S[unit]) * 10 + 1e-6) / 10;
  return value.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
};

export const unitOf = (block: LogicBlock, id: ParamId): TimeUnit =>
  block.units?.[id] ?? blockDef(block.type).params.find((p) => p.id === id)?.unit ?? 's';

/** Name of another block of the same program: "B3" */
export type NameOf = (id: string) => string;
export const namesIn =
  (program: LogicProgram): NameOf =>
  (id) => {
    const block = program.blocks.find((b) => b.id === id);
    return block ? nameOfBlock(block) : '?';
  };

// ---- the formula of MATH -----------------------------------------------------------
interface Term {
  readonly text: string;
  /** Sign that joins the two halves, 0…3 for + − × ÷ */
  readonly sign?: number;
  readonly value?: number;
}
const SIGNS = ['+', '−', '×', '÷'];
/** Brackets only where the result would be another one without them */
const joined = (a: Term, sign: number, b: Term): Term => {
  if (b.value === (sign < 2 ? 0 : 1)) return a;
  if (a.value === 0 && sign === 0) return b;
  const isStrong = sign > 1;
  const left = isStrong && a.sign !== undefined && a.sign < 2 ? `(${a.text})` : a.text;
  const right = b.sign !== undefined && (b.sign < 2 ? sign > 0 : sign === 3) ? `(${b.text})` : b.text;
  return { text: `${left} ${SIGNS[sign] ?? ''} ${right}`, sign };
};
const formula = (b: LogicBlock, textOf: (id: ParamId) => string): string => {
  const [v1, v2, v3, v4] = (['V1', 'V2', 'V3', 'V4'] as const).map((id): Term => {
    return b.refs?.[id] ? { text: textOf(id) } : { text: textOf(id), value: paramOf(b, id) };
  });
  const [x, y, z] = (['op1', 'op2', 'op3'] as const).map((id) => paramOf(b, id));
  if (!v1 || !v2 || !v3 || !v4 || x === undefined || y === undefined || z === undefined) return '';
  switch (paramOf(b, 'order')) {
    case 1:
      return joined(joined(v1, x, v2), y, joined(v3, z, v4)).text;
    case 2:
      return joined(joined(v1, x, joined(v2, y, v3)), z, v4).text;
    case 3:
      return joined(v1, x, joined(joined(v2, y, v3), z, v4)).text;
    case 4:
      return joined(v1, x, joined(v2, y, joined(v3, z, v4))).text;
    default:
      return joined(joined(joined(v1, x, v2), y, v3), z, v4).text;
  }
};

/** So many letters fit between two columns of blocks */
const WIDEST = 15;
const wrapped = (words: string): string[] => {
  const lines: string[] = [];
  for (const word of words.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + word.length < WIDEST) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
};

/** Longest text of a block TEXT */
export const MESSAGE_MAX = 400;
/** The text of a block TEXT, line by line, without empty ones */
export const messageLines = (b: LogicBlock): string[] =>
  (b.text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);

// ---- days, times of day and dates --------------------------------------------------
/** From Monday on */
export const DAY_NAMES: Readonly<Record<Lang, readonly string[]>> = {
  en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  et: ['E', 'T', 'K', 'N', 'R', 'L', 'P'],
};
const two = (n: number): string => String(n).padStart(2, '0');
/** "07:30", or "--:--" when nothing is switched */
export const clockText = (minutes: number): string =>
  minutes < 0 ? '--:--' : `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
/** "01.05": the day comes first */
export const dateText = (date: number): string => `${two(date % 100)}.${two(Math.floor(date / 100))}`;
/** "Mo–Fr", "Sa, Su" */
export const daysText = (days: number, lang: Lang): string => {
  const names = DAY_NAMES[lang];
  const runs: number[][] = [];
  for (let d = 0; d < 7; d++) {
    if ((days & (1 << d)) === 0) continue;
    const last = runs.at(-1);
    if (last?.at(-1) === d - 1) last.push(d);
    else runs.push([d]);
  }
  return runs
    .map((r) => [names[r[0] ?? 0], names[r.at(-1) ?? 0]])
    .map(([a, b], i) => (a === b ? a : `${a}${(runs[i]?.length ?? 0) > 2 ? '–' : ', '}${b}`))
    .join(', ');
};

const camLines = (b: LogicBlock, lang: Lang): string[] =>
  ([1, 2, 3] as const).flatMap((n) => {
    const [days, from, to] = [paramOf(b, `days${n}`), paramOf(b, `from${n}`), paramOf(b, `to${n}`)];
    return days === 0 || (from < 0 && to < 0) ? [] : [daysText(days, lang), `${clockText(from)}–${clockText(to)}`];
  });

/** The value of one setting in words: "5 s", "Mo–Fr", "On" */
export const settingWords = (b: LogicBlock, param: ParamDef, value: number, lang: Lang): string => {
  if (param.choices) return param.choices[value]?.[lang] ?? String(value);
  switch (param.kind) {
    case 'time':
      return timeText(value, unitOf(b, param.id), lang);
    case 'days':
      return daysText(value, lang) || '—';
    case 'clock':
      return clockText(value);
    case 'date':
      return dateText(value);
    default:
      return formatNumber(value, lang).replace('-', '−');
  }
};

/** Settings worth seeing on paper, line by line */
export const settingsLines = (b: LogicBlock, lang: Lang, nameOf: NameOf): string[] => {
  const amount = (v: number): string => formatNumber(v, lang).replace('-', '−');
  const own = (id: ParamId): string => {
    const source = b.refs?.[id];
    return source ? nameOf(source) : amount(paramOf(b, id));
  };
  const time = (id: ParamId): string => (b.refs?.[id] ? own(id) : timeText(paramOf(b, id), unitOf(b, id), lang));
  const limits = (): string => (own('on') === own('off') ? own('on') : `${own('on')} / ${own('off')}`);
  /** "× 0,5 + 20", or nothing when the value goes through as it is */
  const scale = (): string[] => {
    const [a, shift] = [paramOf(b, 'A'), paramOf(b, 'B')];
    const parts = [
      a === 1 ? '' : `× ${amount(a)}`,
      shift === 0 ? '' : `${shift > 0 ? '+' : '−'} ${amount(Math.abs(shift))}`,
    ];
    const words = parts.filter(Boolean).join(' ');
    return words ? [words] : [];
  };
  const choice = (id: ParamId): string =>
    blockDef(b.type).params.find((p) => p.id === id)?.choices?.[paramOf(b, id)]?.[lang] ?? '';
  switch (b.type) {
    case 'TEXT':
      return messageLines(b);
    case 'WEEK':
      return camLines(b, lang);
    case 'YEAR':
      return paramOf(b, 'every') === 1
        ? [`${paramOf(b, 'from') % 100} – ${paramOf(b, 'to') % 100}`]
        : [`${dateText(paramOf(b, 'from'))}–${dateText(paramOf(b, 'to'))}`];
    case 'ASTRO':
      return [`${own('lat')}° / ${own('lon')}°`];
    case 'TON':
    case 'TOF':
    case 'TONR':
    case 'WIPE':
    case 'STAIR':
    case 'MULTI':
    case 'HOURS':
    case 'AVG':
      return [time('T')];
    case 'TONOF':
    case 'CLK':
    case 'RANDOM':
      return [`${time('TH')} / ${time('TL')}`];
    case 'TP': {
      const pause = paramOf(b, 'TL') > 0 ? `${time('TL')} + ` : '';
      const times = paramOf(b, 'N') > 1 ? ` × ${paramOf(b, 'N')}` : '';
      return [`${pause}${time('TH')}${times}`];
    }
    case 'CTUD':
      return [limits()];
    case 'FREQ':
      return [`${limits()}, ${time('T')}`];
    case 'SHIFT':
      return [`S${paramOf(b, 'reg')}.${paramOf(b, 'bit')}`];
    case 'TRIG':
    case 'CMP':
      return [limits(), ...scale()];
    case 'DIFF':
      return [`${own('on')}, Δ ${own('delta')}`, ...scale()];
    case 'WATCH':
      return [`+${own('above')} / −${own('below')}`, ...scale()];
    case 'AMP':
      return scale();
    case 'MATH':
      return wrapped(formula(b, own));
    case 'MUX':
      return [`${own('V1')} / ${own('V2')}`, `${own('V3')} / ${own('V4')}`];
    case 'RAMP':
      return [`${own('L1')} / ${own('L2')}`, `${own('rate')} / ${UNIT_NAMES.s[lang]}`];
    case 'PI':
      return [`SP ${own('SP')}`, `KC ${own('KC')}`, `TI ${time('TI')}`];
    case 'PWM':
      return [`T ${time('T')}`, ...scale()];
    case 'FILTER':
      return [choice('Sn')];
    case 'MAXMIN':
      return paramOf(b, 'mode') < 2 ? wrapped(choice('mode')) : [];
    case 'ERROR':
      return b.refs?.math ? [own('math')] : [];
    case 'I_TO_F':
      return [`VM ${own('address')}`, ...(paramOf(b, 'Res') === 1 ? [] : [`× ${own('Res')}`])];
    case 'F_TO_I':
      return [`VM ${own('address')}`, ...(paramOf(b, 'Res') === 1 ? [] : [`÷ ${own('Res')}`])];
    default:
      return [];
  }
};

/** The block shows a number while the program runs */
export const showsNumber = (b: LogicBlock): boolean =>
  b.type !== 'STOPW' && (givesNumber(b) || b.type === 'AQ' || ['TRIG', 'DIFF', 'CMP', 'WATCH', 'PWM'].includes(b.type));

/** The same while the program runs: first what the block counts now, then the settings */
export const runningLines = (b: LogicBlock, reading: number, lang: Lang, nameOf: NameOf): string[] => {
  const settings = settingsLines(b, lang, nameOf);
  if (showsNumber(b)) {
    const volts = `${formatNumber(Math.round(reading / 10) / 10, lang)} ${lang === 'ru' ? 'В' : 'V'}`;
    const amount = formatNumber(reading, lang).replace('-', '−');
    return b.type === 'AI' || b.type === 'AQ' ? [`${amount} (${volts})`] : [amount, ...settings];
  }
  if (b.type === 'CTUD' || b.type === 'FREQ') return [`${reading} (${settings.join()})`];
  const unit = b.type === 'STOPW' ? 's' : unitOf(b, b.type === 'TONOF' || b.type === 'TP' ? 'TH' : 'T');
  const value = `${runningTime(reading, unit, lang)} ${UNIT_NAMES[unit][lang]}`;
  return [b.type === 'HOURS' ? `${value} (${settings.join()})` : value];
};

/** Blocks with one time show it inside */
const SHOWS_INSIDE: readonly LogicBlock['type'][] = ['TON', 'TOF', 'TONR', 'WIPE'];
export const isTimeInside = (b: LogicBlock): boolean => SHOWS_INSIDE.includes(b.type);

/** Lines of text a block needs under it at most, so that the wires keep away */
export const linesBelow = (b: LogicBlock): number =>
  (isTimeInside(b) ? 0 : settingsLines(b, 'en', () => 'B10').length) + (showsNumber(b) ? 1 : 0) + (b.note ? 1 : 0);
