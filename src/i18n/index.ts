import { en, type MessageKey, type Messages } from './en.ts';
import { et } from './et.ts';
import type { Lang } from './lang.ts';
import { ru } from './ru.ts';

export { LANGS, type Lang } from './lang.ts';
export type { MessageKey };

const ALL: Readonly<Record<Lang, Messages>> = { en, ru, et };

/** Text in the chosen language; {0}, {1}… are replaced with the values */
export const translate = (lang: Lang, key: MessageKey, ...values: readonly (string | number)[]): string =>
  ALL[lang][key].replace(/\{(\d)\}/g, (_, i: string) => String(values[Number(i)] ?? ''));

export const LANG_NAMES: Readonly<Record<Lang, string>> = { en: 'English', ru: 'Русский', et: 'Eesti' };
