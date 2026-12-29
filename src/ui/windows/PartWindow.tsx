import { useEffect } from 'react';
import { isCylinder } from '../../circuit/links.ts';
import { partTitle } from '../../circuit/title.ts';
import { CommentField } from '../comments/CommentField.tsx';
import { Dialog } from '../common/Dialog.tsx';
import { PartFields } from '../common/PartFields.tsx';
import { partComment } from '../state/comments.ts';
import { setDialog, useEditor } from '../state/editor.ts';
import { useLang, useT } from '../state/text.ts';
import { CylinderWindow } from './CylinderWindow.tsx';

/** Settings of a part that is not a valve */
export const PartWindow = () => {
  const t = useT();
  const lang = useLang();
  const part = useEditor((s) => s.circuit.parts.find((p) => p.id === s.selection[0]));
  const close = (): void => setDialog(null);
  // a mark can be removed in its own window
  const isGone = !part;
  useEffect(() => {
    if (isGone) setDialog(null);
  }, [isGone]);
  if (!part) return null;
  if (isCylinder(part)) return <CylinderWindow key={part.id} part={part} />;
  return (
    <Dialog title={part.name ? `${part.name}: ${partTitle(part, lang)}` : partTitle(part, lang)} onClose={close}>
      <PartFields part={part} />
      <CommentField {...partComment(part)} />
      <div className="dialog-end">
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};
