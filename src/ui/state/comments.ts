import type { Draft } from 'immer';
import { type Commented, placeAtBlock, placeAtPart, setComment } from '../../circuit/comments.ts';
import type { LogicBlock, PlacedPart } from '../../circuit/types.ts';
import type { Point } from '../../geometry.ts';
import { change, useEditor } from './editor.ts';
import { changeProgram, currentProgram } from './logic.ts';

/** A comment with what can be done to it, the same for a part and for a block of a program */
export interface CommentTools {
  readonly text: string;
  /** Written on the sheet, not only a sign */
  readonly isShown: boolean;
  readonly onWrite: (text: string) => void;
  readonly onShow: (shown: boolean) => void;
}

const tools = (
  of: Commented,
  edit: (recipe: (of: Draft<Commented>) => void, tag?: string) => void,
  place: (words: string) => Point,
): CommentTools => {
  const text = of.comment?.text ?? '';
  return {
    text,
    isShown: of.comment?.at !== undefined,
    onWrite: (words) => edit((d) => setComment(d, words, place), 'comment'),
    onShow: (shown) =>
      edit((d) => {
        d.comment = shown ? { text, at: place(text) } : { text };
      }),
  };
};

export const partComment = (part: PlacedPart): CommentTools =>
  tools(
    part,
    (recipe, tag = '') =>
      change((s) => {
        const p = s.parts.find((q) => q.id === part.id);
        if (p) recipe(p);
      }, tag && `${tag}${part.id}`),
    (words) => placeAtPart(useEditor.getState().circuit, part, words),
  );

export const blockComment = (block: LogicBlock): CommentTools =>
  tools(
    block,
    (recipe, tag = '') =>
      changeProgram((p) => {
        const b = p.blocks.find((q) => q.id === block.id);
        if (b) recipe(b);
      }, tag && `${tag}${block.id}`),
    (words) => placeAtBlock(currentProgram(), block, words),
  );
