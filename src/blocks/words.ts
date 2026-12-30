import type { Lang } from '../i18n/lang.ts';
import type { ParamId } from './settings.ts';

/* What stands under a block: its settings in words */

/** The settings of a block on the sheet, for the function "words" of its description */
export interface Words {
  readonly lang: Lang;
  readonly value: (id: ParamId) => number;
  /** The setting takes its value from another block */
  readonly isFrom: (id: ParamId) => boolean;
  /** The number, or the name of the block it comes from: "20", "B3" */
  readonly own: (id: ParamId) => string;
  /** The same for a time: "2 s" */
  readonly time: (id: ParamId) => string;
  readonly choice: (id: ParamId) => string;
  /** "On / Off", or one number when they are the same */
  readonly limits: () => string;
  /** "× 0.5 + 20", or nothing when the value goes through as it is */
  readonly scale: () => readonly string[];
  /** "s" in the language of the user */
  readonly second: string;
  /** Lines of the text that the block shows */
  readonly message: readonly string[];
}

/** So many letters fit between two columns of blocks */
const WIDEST = 15;
/** Words in lines that are not too long */
export const wrapped = (words: string): string[] => {
  const lines: string[] = [];
  for (const word of words.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + word.length < WIDEST) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
};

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
