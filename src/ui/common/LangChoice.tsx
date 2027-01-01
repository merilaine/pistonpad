import { LANG_NAMES, LANGS } from '../../i18n/index.ts';
import { setPrefs, usePrefs } from '../state/prefs.ts';
import { useT } from '../state/text.ts';
import { Choice } from './Choice.tsx';

export const LangChoice = () => {
  const lang = usePrefs((s) => s.lang);
  const t = useT();
  return (
    <Choice
      className="lang"
      label={t('language')}
      value={lang}
      short={{ icon: 'globe', text: lang.toUpperCase() }}
      options={LANGS.map((l) => ({ value: l, label: LANG_NAMES[l] }))}
      onChange={(l) => setPrefs({ lang: l })}
    />
  );
};
