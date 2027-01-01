import { skipUpdate, useUpdate } from '../state/desktop.ts';
import { useT } from '../state/text.ts';

/** Only in the installed program: a later version can be downloaded */
export const UpdateBar = () => {
  const t = useT();
  const update = useUpdate((s) => s.update);
  if (!update) return null;
  return (
    <div className="update" role="status">
      <strong>{t('updateOut', update.version)}</strong>
      <a className="words" href={update.page} target="_blank" rel="noreferrer">
        {t('updateNews')}
      </a>
      <span className="space" />
      <button type="button" className="link" onClick={skipUpdate}>
        {t('updateLater')}
      </button>
      <a className="main" href={update.get} target="_blank" rel="noreferrer">
        {t('updateGet')}
      </a>
    </div>
  );
};
