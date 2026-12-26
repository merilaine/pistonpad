import type { Domain } from '../../catalog/types.ts';
import { type Lang, type MessageKey, translate } from '../../i18n/index.ts';
import { usePrefs } from './prefs.ts';

export type T = (key: MessageKey, ...values: readonly (string | number)[]) => string;

export const useT = (): T => {
  const lang = usePrefs((s) => s.lang);
  return (key, ...values) => translate(lang, key, ...values);
};

export const useLang = (): Lang => usePrefs((s) => s.lang);

/** Sections of the program in the order of the start screen */
export const DOMAINS: readonly Domain[] = ['pneumatic', 'hydraulic', 'electric'];
export const DOMAIN_NAMES: Readonly<Record<Domain, MessageKey>> = {
  pneumatic: 'pneumatics',
  hydraulic: 'hydraulics',
  electric: 'electrics',
};
