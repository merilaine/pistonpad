import { LANG_NAMES, LANGS, type Lang } from '../../i18n/index.ts';
import { useT } from '../state/text.ts';
import { Choice } from './Choice.tsx';

/** Labels of the title block can stay in one language while the program speaks another */
export const StampLangChoice = ({
  value,
  onChange,
}: {
  readonly value: Lang | 'auto';
  readonly onChange: (value: Lang | 'auto') => void;
}) => {
  const t = useT();
  return (
    <Choice<Lang | 'auto'>
      label={t('stampLang')}
      value={value}
      options={[{ value: 'auto', label: t('asProgram') }, ...LANGS.map((l) => ({ value: l, label: LANG_NAMES[l] }))]}
      onChange={onChange}
    />
  );
};
