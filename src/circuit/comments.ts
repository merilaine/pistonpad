import type { Draft } from 'immer';
import { type Box, boxesTouch, boxOf, type Point, round } from '../geometry.ts';
import { linePoints } from './edit.ts';
import { marksOf, nameBox, textScale } from './labels.ts';
import { isCylinder } from './links.ts';
import { blockBox } from './logic.ts';
import { routeProgram } from './logicRoute.ts';
import { partBox } from './parts.ts';
import { segmentsOf } from './route.ts';
import { FAINT, type TextItem, text } from './shapes.ts';
import { sheetAt } from './sheet.ts';
import type { Circuit, Comment, LogicBlock, LogicProgram, PlacedPart } from './types.ts';

/*
 * What a part or a block is there for, in the words of the user. Beside it stands a small sign,
 * or the comment itself when it is shown on the sheet.
 */

/** Something with a comment: a part or a block of a program, x and y are the point its comment is measured from */
export type Commented = Point & { readonly comment?: Comment | undefined };

export const COMMENT_MAX = 1000;
const SIZE_MM = 2.7;
/** Letters in a row before it goes on in the next one */
const ROW_LETTERS = 32;
const ROW = 1.25;
const LETTER = 0.56;

export const commentRows = (words: string): string[] =>
  words.split('\n').flatMap((line) => {
    const rows: string[] = [];
    let row = '';
    for (const word of line.split(' ')) {
      const next = row ? `${row} ${word}` : word;
      if (row && next.length > ROW_LETTERS) {
        rows.push(row);
        row = word;
      } else row = next;
    }
    return [...rows, row];
  });

const sizeOf = (words: string, k: number): { readonly w: number; readonly h: number } => {
  const rows = commentRows(words);
  return {
    w: Math.max(4, ...rows.map((r) => r.length * SIZE_MM * LETTER * k)),
    h: (rows.length * ROW - 0.15) * SIZE_MM * k,
  };
};

/** Place of a comment that is written on the sheet */
export const commentBox = (of: Commented, k = 1): Box | undefined => {
  const { comment } = of;
  if (!comment?.at) return undefined;
  const { w, h } = sizeOf(comment.text, k);
  const [x0, y0] = [of.x + comment.at.x, of.y + comment.at.y];
  return { x0, y0, x1: x0 + w, y1: y0 + h };
};

export const commentItems = (of: Commented, k = 1): TextItem[] => {
  const { comment } = of;
  const at = comment?.at;
  if (!comment || !at) return [];
  return commentRows(comment.text).map((row, i) => ({
    ...text(
      round(of.x + at.x),
      round(of.y + at.y + SIZE_MM * k * (0.8 + i * ROW)),
      row,
      SIZE_MM * k,
      false,
      'start',
      FAINT,
    ),
    italic: true,
  }));
};

/** Middle of the sign of a comment that is not written on the sheet: the lower left corner is mostly free */
export const signPlace = (box: Box): Point => ({ x: box.x0 - 2.2, y: box.y1 - 1.6 });

const STEP_MM = 2.5;
const REACH = 32;

/** A free place near a box, the nearest one: on the right before the others */
const freePlace = (box: Box, size: { readonly w: number; readonly h: number }, taken: readonly Box[]): Point => {
  const { w, h } = size;
  const beside = { x: box.x1 + 1.5, y: box.y0 };
  /** How far a comment at this place is from the box */
  const farness = ({ x, y }: Point): number => {
    const dx = Math.max(box.x0 - (x + w), x - box.x1, 0);
    const dy = Math.max(box.y0 - (y + h), y - box.y1, 0);
    return Math.hypot(dx, dy) + (x < box.x1 ? 1 : 0) + Math.abs(y - box.y0) / 100;
  };
  const isFree = ({ x, y }: Point): boolean => {
    const own = { x0: x - 0.6, y0: y - 0.6, x1: x + w + 0.6, y1: y + h + 0.6 };
    return x > 8 && y > 8 && !boxesTouch(own, box) && !taken.some((b) => boxesTouch(b, own));
  };
  const steps = Array.from({ length: 2 * REACH + 1 }, (_, i) => (i - REACH) * STEP_MM);
  return (
    steps
      .flatMap((dx) => steps.map((dy) => ({ x: beside.x + dx, y: beside.y + dy })))
      .toSorted((a, b) => farness(a) - farness(b))
      .find(isFree) ?? beside
  );
};

const thinBoxes = (points: readonly Point[]): Box[] => segmentsOf(points).map(([a, b]) => boxOf([a, b]));

/** Where the comment of a part is written first: clear of parts, names and lines. Then it can be dragged */
export const placeAtPart = (circuit: Circuit, part: PlacedPart, words: string): Point => {
  const sheet = sheetAt(circuit, part.x);
  const near = circuit.parts.filter((p) => sheetAt(circuit, p.x) === sheet);
  const taken = [
    ...near.map(partBox),
    ...near.filter((p) => p.name).map((p) => nameBox(circuit, p)),
    // limit switches above a rod, with the link to their sheet over them
    ...near
      .filter(isCylinder)
      .flatMap((p) => marksOf(circuit, p))
      .map((m) => boxOf([m.from, m.to, { x: m.text.x - 4, y: m.text.y - 6 }, { x: m.text.x + 7, y: m.text.y }])),
    ...near.flatMap((p) => (p.id === part.id ? [] : (commentBox(p, textScale(circuit, p)) ?? []))),
    ...circuit.lines.flatMap((l) => thinBoxes(linePoints(circuit, l))),
  ];
  const at = freePlace(partBox(part), sizeOf(words, textScale(circuit, part)), taken);
  return { x: round(at.x - part.x), y: round(at.y - part.y) };
};

export const placeAtBlock = (program: LogicProgram, block: LogicBlock, words: string): Point => {
  const taken = [
    // above a block stands its name, under it are its settings
    ...program.blocks.map((b) => {
      const box = blockBox(b);
      return { ...box, y0: box.y0 - 5, y1: box.y1 + (b.note || b.params ? 4.5 : 0) };
    }),
    ...program.blocks.flatMap((b) => (b.id === block.id ? [] : (commentBox(b) ?? []))),
    ...[...routeProgram(program).values()].flatMap(thinBoxes),
  ];
  const at = freePlace(blockBox(block), sizeOf(words, 1), taken);
  return { x: round(at.x - block.x), y: round(at.y - block.y) };
};

/** Writes a comment. An empty one is taken away */
export const setComment = (of: Draft<Commented>, words: string): void => {
  if (words.trim() === '') delete of.comment;
  else of.comment = { ...of.comment, text: words.slice(0, COMMENT_MAX) };
};
