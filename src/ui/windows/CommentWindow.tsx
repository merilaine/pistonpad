import { CommentField } from '../comments/CommentField.tsx';
import { Dialog } from '../common/Dialog.tsx';
import { BlockTitle } from '../logic/BlockPanel.tsx';
import { blockComment, partComment } from '../state/comments.ts';
import { programModule, setDialog, useEditor } from '../state/editor.ts';
import { useLogic, useProgram } from '../state/logic.ts';
import { useT } from '../state/text.ts';

const close = (): void => setDialog(null);

/** The comment of the chosen part, or of the chosen block when a program is open */
export const CommentWindow = () => {
  const t = useT();
  const isProgram = useEditor((s) => programModule(s) !== undefined);
  const part = useEditor((s) => s.circuit.parts.find((p) => p.id === s.selection[0]));
  const chosen = useLogic((s) => s.chosen[0]);
  const block = useProgram().blocks.find((b) => b.id === chosen);
  const tools = isProgram ? block && blockComment(block) : part && partComment(part);
  if (!tools) return null;
  return (
    <Dialog
      title={
        isProgram ? block && <BlockTitle block={block} /> : part?.name ? `${part.name}: ${t('comment')}` : t('comment')
      }
      onClose={close}
    >
      <CommentField {...tools} first />
      <div className="dialog-end">
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};
