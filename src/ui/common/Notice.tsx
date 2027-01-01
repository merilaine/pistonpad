import { useEffect, useRef } from 'react';
import { useEditor } from '../state/editor.ts';
import { useT } from '../state/text.ts';
import { Icon } from './Icon.tsx';

export const Notice = () => {
  const t = useT();
  const notice = useEditor((s) => s.notice);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // shown again each time, so that the message lies above an open window
    if (box.current?.matches(':popover-open')) box.current.hidePopover();
    if (!notice) return;
    box.current?.showPopover();
    const timer = setTimeout(() => useEditor.setState({ notice: null }), notice.act ? 7000 : 2800);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <div ref={box} className="notice" role="status" popover="manual">
      {notice && (
        <span>
          {t(notice.key, ...notice.values)}
          {notice.act && (
            <button type="button" onClick={notice.act.run}>
              {t(notice.act.key)}
            </button>
          )}
        </span>
      )}
    </div>
  );
};

export const StorageWarning = () => {
  const t = useT();
  const storage = useEditor((s) => s.storage);
  return storage ? null : (
    <p className="warning" role="alert">
      <Icon name="folder" size={18} /> {t('storageOff')}
    </p>
  );
};
