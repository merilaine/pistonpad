import { blockBox, nameOfBlock } from '../../circuit/logic.ts';
import { partBox } from '../../circuit/parts.ts';
import type { LogicBlock, PlacedPart } from '../../circuit/types.ts';
import type { Sign } from './CommentSigns.tsx';

/** Comments that are not written on the sheet itself */
export const signsOf = (parts: readonly PlacedPart[]): Sign[] =>
  parts.flatMap((p) =>
    p.comment && !p.comment.at ? [{ id: p.id, name: p.name, text: p.comment.text, box: partBox(p) }] : [],
  );

export const blockSigns = (blocks: readonly LogicBlock[]): Sign[] =>
  blocks.flatMap((b) =>
    b.comment && !b.comment.at ? [{ id: b.id, name: nameOfBlock(b), text: b.comment.text, box: blockBox(b) }] : [],
  );
