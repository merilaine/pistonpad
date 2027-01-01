import { useEffect, useId, useState } from 'react';
import { type Cached, oneCached } from '../../account/cache.ts';
import { Icon } from '../common/Icon.tsx';
import { askVersion } from '../state/account.ts';
import { useAccount } from '../state/accountStore.ts';
import { setDialog, useEditor } from '../state/editor.ts';
import { useT } from '../state/text.ts';

/** Beside the name of the open circuit: whether it has reached the account */
export const SyncState = () => {
  const t = useT();
  const id = useId();
  const place = useEditor((s) => s.place);
  const fileId = useEditor((s) => s.fileId);
  const account = useAccount((s) => s.account);
  const link = useAccount((s) => s.link);
  const changes = useAccount((s) => s.changes);
  const [kept, setKept] = useState<Cached>();
  const owner = place === 'account' ? account?.id : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again when something has changed
  useEffect(() => {
    if (owner) void oneCached(owner, fileId).then(setKept);
  }, [owner, fileId, changes]);

  if (!owner || kept?.id !== fileId) return null;
  if (kept.other)
    return (
      <button type="button" className="sync alarm" onClick={() => askVersion(fileId)}>
        <Icon name="cloudOff" size={18} />
        {t('twoVersions')}
      </button>
    );
  if (kept.full)
    return (
      <button type="button" className="sync alarm" onClick={() => setDialog('full')}>
        <Icon name="cloudOff" size={18} />
        {t('noRoom')}
      </button>
    );
  if (kept.unsent && (link === 'offline' || link === 'trouble'))
    return (
      <>
        <button type="button" className="sync" popoverTarget={id}>
          <Icon name="cloudOff" size={18} />
          {t('noLink')}
        </button>
        <div id={id} popover="auto" className="sync-more">
          <strong>{t('noLinkTitle')}</strong>
          {t('noLinkText')}
        </div>
      </>
    );
  return (
    <span className="sync" role="status">
      <Icon name="cloud" size={18} />
      {t(kept.unsent ? 'sendingToAccount' : 'savedInAccount')}
    </span>
  );
};
