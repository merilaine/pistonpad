import { useState } from 'react';
import { partTitle } from '../../circuit/title.ts';
import { Dialog } from '../common/Dialog.tsx';
import { setDialog, useEditor } from '../state/editor.ts';
import { saveOwn } from '../state/ownParts.ts';
import { useLang, useT } from '../state/text.ts';

const close = (): void => setDialog(null);

/** Asks for the name of a new entry in "My parts" */
export const OwnPartWindow = () => {
  const t = useT();
  const lang = useLang();
  const chosen = useEditor((s) => s.circuit.parts).filter((p) => useEditor.getState().selection.includes(p.id));
  const [only] = chosen;
  // one part offers its own name, a piece of a circuit has none yet
  const [name, setName] = useState(only && chosen.length === 1 ? partTitle(only, lang) : '');
  const save = (): void => {
    if (!name.trim()) return;
    saveOwn(name.trim());
    close();
  };
  return (
    <Dialog title={t('saveOwn')} onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field">
          {t('name')}
          <input
            data-first
            onFocus={(e) => e.target.select()}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p className="faint">{t('ownNote')}</p>
        <div className="dialog-end">
          <button type="button" className="plain" onClick={close}>
            {t('cancel')}
          </button>
          <button type="submit" className="main" disabled={!name.trim()}>
            {t('save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
