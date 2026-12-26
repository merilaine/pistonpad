import type { Lang, Translated } from '../i18n/lang.ts';
import type { Circuit, Stamp, StampCell } from './types.ts';

/*
 * Texts the program puts in by itself. They change together with the language
 * until the user writes something else.
 */

const UNTITLED: Translated = { en: 'New circuit', ru: 'Новая схема', et: 'Uus skeem' };
const OLD_UNTITLED = 'New scheme';

export const isUntitled = (name: string): boolean =>
  name.trim() === '' || name === OLD_UNTITLED || Object.values(UNTITLED).includes(name);

export const titleOf = (circuit: Pick<Circuit, 'name'>, lang: Lang): string =>
  isUntitled(circuit.name) ? UNTITLED[lang] : circuit.name;

export const STAMP_LABELS = {
  title: { en: 'Title', ru: 'Название схемы', et: 'Skeemi nimi' },
  designer: { en: 'Designed by', ru: 'Проектировщик', et: 'Koostaja' },
  group: { en: 'Group', ru: 'Группа', et: 'Rühm' },
  teacher: { en: 'Teacher', ru: 'Преподаватель', et: 'Õpetaja' },
  school: { en: 'School', ru: 'Школа', et: 'Kool' },
  date: { en: 'Date', ru: 'Дата', et: 'Kuupäev' },
  scale: { en: 'Scale', ru: 'Масштаб', et: 'Mõõtkava' },
  sheet: { en: 'Sheet', ru: 'Лист', et: 'Leht' },
} as const satisfies Record<string, Translated>;
export type StampLabelId = keyof typeof STAMP_LABELS;

const isLabelId = (id: string): id is StampLabelId => id in STAMP_LABELS;

/** Name of a field of the title block: a standard one follows the language, a written one stays */
export const stampLabel = (stamp: Pick<Stamp, 'lang'>, cell: StampCell, lang: Lang): string => {
  if (!isLabelId(cell.id)) return cell.label;
  const names = STAMP_LABELS[cell.id];
  return Object.values<string>(names).includes(cell.label) ? names[stamp.lang ?? lang] : cell.label;
};
