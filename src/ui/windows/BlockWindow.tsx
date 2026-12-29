import { CommentField } from '../comments/CommentField.tsx';
import { Dialog } from '../common/Dialog.tsx';
import { BlockFields, BlockTitle } from '../logic/BlockPanel.tsx';
import { blockComment } from '../state/comments.ts';
import { setDialog } from '../state/editor.ts';
import { useLogic, useProgram } from '../state/logic.ts';
import { useT } from '../state/text.ts';

const close = (): void => setDialog(null);

/** Settings of the chosen block of a program */
export const BlockWindow = () => {
  const t = useT();
  const chosen = useLogic((s) => s.chosen[0]);
  const block = useProgram().blocks.find((b) => b.id === chosen);
  if (!block) return null;
  return (
    <Dialog title={<BlockTitle block={block} />} onClose={close}>
      <BlockFields block={block} />
      <CommentField {...blockComment(block)} />
      <div className="dialog-end">
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};
