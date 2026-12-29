import { COMMENT_MAX } from '../../circuit/comments.ts';
import type { CommentTools } from '../state/comments.ts';
import { useT } from '../state/text.ts';

/** What the user writes about a part or a block, and whether it is seen on the sheet */
export const CommentField = ({
  text,
  isShown,
  onWrite,
  onShow,
  first = false,
}: CommentTools & {
  /** The window is there for the comment: one can write at once */
  readonly first?: boolean;
}) => {
  const t = useT();
  return (
    <div className="comment-field">
      <label className="field">
        {t('comment')}
        <textarea
          data-first={first || undefined}
          rows={first ? 4 : 2}
          value={text}
          maxLength={COMMENT_MAX}
          placeholder={t('commentHint')}
          onChange={(e) => onWrite(e.target.value)}
        />
      </label>
      {text && (
        <label className="check">
          <input type="checkbox" checked={isShown} onChange={(e) => onShow(e.target.checked)} />
          {t('commentShow')}
        </label>
      )}
    </div>
  );
};
