export const LANGS = ['en', 'ru', 'et'] as const;
export type Lang = (typeof LANGS)[number];
/** A text that must exist in every language: a missing one does not compile */
export type Translated = Readonly<Record<Lang, string>>;
