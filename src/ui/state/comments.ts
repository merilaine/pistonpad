import type { Draft } from 'immer';
import { type Commented, placeAtBlock, placeAtPart, setComment } from '../../circuit/comments.ts';
import type { Circuit, LogicBlock, LogicProgram, PlacedPart } from '../../circuit/types.ts';
import { change } from './editor.ts';
import { changeProgram } from './logic.ts';

/** A comment with what can be done to it, the same for a part and for a block of a program */
export interface CommentTools {
  readonly text: string;
  /** Written on the sheet, not only a sign */
  readonly isShown: boolean;
  readonly onWrite: (text: string) => void;
  readonly onShow: (shown: boolean) => void;
}

/** Puts the words on the sheet or takes them away */
const show = (of: Draft<Commented>, at: { x: number; y: number } | undefined): void => {
  if (!of.comment) return;
  of.comment = at ? { text: of.comment.text, at } : { text: of.comment.text };
};

export const partComment = (part: PlacedPart): CommentTools => {
  const edit = (recipe: (p: Draft<PlacedPart>, circuit: Circuit) => void, tag = ''): void =>
    change((s) => {
      const p = s.parts.find((q) => q.id === part.id);
      if (p) recipe(p, s as Circuit);
    }, tag);
  return {
    text: part.comment?.text ?? '',
    isShown: part.comment?.at !== undefined,
    onWrite: (text) => edit((p) => setComment(p, text), `comment${part.id}`),
    onShow: (shown) =>
      edit((p, s) => show(p, shown ? placeAtPart(s, p as PlacedPart, p.comment?.text ?? '') : undefined)),
  };
};

export const blockComment = (block: LogicBlock): CommentTools => {
  const edit = (recipe: (b: Draft<LogicBlock>, program: LogicProgram) => void, tag = ''): void =>
    changeProgram((p) => {
      const b = p.blocks.find((q) => q.id === block.id);
      if (b) recipe(b, p as LogicProgram);
    }, tag);
  return {
    text: block.comment?.text ?? '',
    isShown: block.comment?.at !== undefined,
    onWrite: (text) => edit((b) => setComment(b, text), `comment${block.id}`),
    onShow: (shown) =>
      edit((b, p) => show(b, shown ? placeAtBlock(p, b as LogicBlock, b.comment?.text ?? '') : undefined)),
  };
};
