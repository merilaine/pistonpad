import { blockDef, type ParamDef, type ParamId } from '../blocks/index.ts';
import { clockText, dateText, daysText } from '../blocks/words.ts';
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

/** Longest text of a block TEXT */
export const MESSAGE_MAX = 400;
/** The text of a block TEXT, line by line, without empty ones */
export const messageLines = (b: LogicBlock): string[] =>
  (b.text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);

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
  const def = blockDef(b.type);
  const value = (id: ParamId): number => paramOf(b, id);
  const amount = (v: number): string => formatNumber(v, lang).replace('-', '−');
  const own = (id: ParamId): string => {
    const source = b.refs?.[id];
    return source ? nameOf(source) : amount(value(id));
  };
  const isFrom = (id: ParamId): boolean => b.refs?.[id] !== undefined;
  const scale = (): string[] => {
    const [a, shift] = [value('A'), value('B')];
    const parts = [
      a === 1 ? '' : `× ${amount(a)}`,
      shift === 0 ? '' : `${shift > 0 ? '+' : '−'} ${amount(Math.abs(shift))}`,
    ];
    const words = parts.filter(Boolean).join(' ');
    return words ? [words] : [];
  };
  return [
    ...(def.words?.({
      lang,
      value,
      isFrom,
      own,
      time: (id) => (isFrom(id) ? own(id) : timeText(value(id), unitOf(b, id), lang)),
      choice: (id) => def.params.find((p) => p.id === id)?.choices?.[value(id)]?.[lang] ?? '',
      limits: () => (own('on') === own('off') ? own('on') : `${own('on')} / ${own('off')}`),
      scale,
      second: UNIT_NAMES.s[lang],
      message: messageLines(b),
    }) ?? []),
  ];
};

/** The block shows a number while the program runs */
export const showsNumber = (b: LogicBlock): boolean => {
  const { reads } = blockDef(b.type);
  return reads === 'number' || (reads === undefined && givesNumber(b));
};

/** The same while the program runs: first what the block counts now, then the settings */
export const runningLines = (b: LogicBlock, reading: number, lang: Lang, nameOf: NameOf): string[] => {
  const settings = settingsLines(b, lang, nameOf);
  if (showsNumber(b)) {
    const volts = `${formatNumber(Math.round(reading / 10) / 10, lang)} ${lang === 'ru' ? 'В' : 'V'}`;
    const amount = formatNumber(reading, lang).replace('-', '−');
    return b.type === 'AI' || b.type === 'AQ' ? [`${amount} (${volts})`] : [amount, ...settings];
  }
  const { reads, params } = blockDef(b.type);
  if (reads === 'count') return [`${reading} (${settings.join()})`];
  // the first time of a block is the one that it counts
  const time = params.find((p) => p.kind === 'time');
  const unit = time ? unitOf(b, time.id) : 's';
  const value = `${runningTime(reading, unit, lang)} ${UNIT_NAMES[unit][lang]}`;
  return [reads === 'timeOfLimit' ? `${value} (${settings.join()})` : value];
};

/** Blocks with one time show it inside */
export const isTimeInside = (b: LogicBlock): boolean => blockDef(b.type).isTimeInside === true;

/** Lines of text a block needs under it at most, so that the wires keep away */
export const linesBelow = (b: LogicBlock): number =>
  (isTimeInside(b) ? 0 : settingsLines(b, 'en', () => 'B10').length) + (showsNumber(b) ? 1 : 0) + (b.note ? 1 : 0);
