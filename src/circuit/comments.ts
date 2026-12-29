import type { Draft } from 'immer';
import { type Box, boxesTouch, boxOf, type Point, round } from '../geometry.ts';
import { linePoints } from './edit.ts';
import { coilTexts, marksOf, nameBox, namePlace, partTexts, textScale } from './labels.ts';
import { linkedParts, onOtherSheets } from './linked.ts';
import { isCylinder } from './links.ts';
import { blockBox } from './logic.ts';
import { routeProgram } from './logicRoute.ts';
import { linesBelow } from './logicText.ts';
import { partBox } from './parts.ts';
import { segmentsOf } from './route.ts';
import { FAINT, type TextItem, text } from './shapes.ts';
import { sheetAt } from './sheet.ts';
import { textBox } from './textFigure.ts';
import type { Circuit, Comment, LogicBlock, LogicProgram, PlacedPart } from './types.ts';

/*
 * What a part or a block is there for, in the words of the user. Beside it stands a small sign,
 * or the comment itself when it is shown on the sheet.
 */

/** Something with a comment: a part or a block of a program, x and y are the point its comment is measured from */
export type Commented = Point & { readonly comment?: Comment | undefined };

export const COMMENT_MAX = 1000;
const SIZE_MM = 2.7;
/** Letters in a row before it goes on in the next one: a narrow comment finds a place near its part */
const ROW_LETTERS = 20;
const ROW = 1.25;
const LETTER = 0.56;
/** Rows of settings under a block */
const TEXT_ROW = 3.6;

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

const STEP_MM = 1.25;
const REACH = 40;
/** Steps from the wanted place, the nearest first. To the right and down reads better than to the left and up */
const STEPS: readonly Point[] = Array.from({ length: (2 * REACH + 1) ** 2 }, (_, i) => ({
  x: ((i % (2 * REACH + 1)) - REACH) * STEP_MM,
  y: (Math.floor(i / (2 * REACH + 1)) - REACH) * STEP_MM,
})).toSorted((a, b) => farness(a) - farness(b));

function farness({ x, y }: Point): number {
  return Math.hypot(x < 0 ? x * 1.6 : x, y < 0 ? y * 1.6 : y);
}

/** The free place that is nearest to the wanted one */
const freePlace = (wanted: Point, size: { readonly w: number; readonly h: number }, taken: readonly Box[]): Point => {
  const { w, h } = size;
  const reach = REACH * STEP_MM + 1;
  const area = { x0: wanted.x - reach, y0: wanted.y - reach, x1: wanted.x + w + reach, y1: wanted.y + h + reach };
  const near = taken.filter((b) => boxesTouch(b, area));
  const step = STEPS.find((d) => {
    const [x, y] = [wanted.x + d.x, wanted.y + d.y];
    const own = { x0: x - 0.4, y0: y - 0.3, x1: x + w + 0.4, y1: y + h + 0.3 };
    return x > 8 && y > 8 && !near.some((b) => boxesTouch(b, own));
  });
  return { x: wanted.x + (step?.x ?? 0), y: wanted.y + (step?.y ?? 0) };
};

/** Place that words take */
const wordsBox = (t: TextItem): Box => {
  const w = t.text.length * t.size * (t.bold ? 0.66 : 0.58);
  const x0 = t.anchor === 'end' ? t.x - w : t.anchor === 'middle' ? t.x - w / 2 : t.x;
  return { x0, x1: x0 + w, y0: t.y - t.size * 0.75, y1: t.y + t.size * 0.12 };
};

/** Links to other sheets stand under a name, or behind one that is above its part */
const linksBox = (circuit: Circuit, part: PlacedPart, name: Box, isAbove: boolean): Box | undefined => {
  const rows = onOtherSheets(circuit, part, linkedParts(circuit.parts, part)).length;
  if (rows === 0) return undefined;
  const k = textScale(circuit, part);
  return isAbove
    ? { x0: name.x1, x1: name.x1 + 16, y0: name.y0, y1: name.y1 }
    : { x0: name.x0, x1: name.x0 + 16, y0: name.y1, y1: name.y1 + (0.6 + rows * 3) * k };
};

const thinBoxes = (points: readonly Point[]): Box[] => segmentsOf(points).map(([a, b]) => boxOf([a, b]));

/** Where the comment of a part is written first: under its name, or as near to it as there is room. Then it can be dragged */
export const placeAtPart = (circuit: Circuit, part: PlacedPart, words: string): Point => {
  const sheet = sheetAt(circuit, part.x);
  const near = circuit.parts.filter((p) => sheetAt(circuit, p.x) === sheet);
  const k = textScale(circuit, part);
  const size = sizeOf(words, k);
  const box = partBox(part);
  const place = namePlace(circuit, part);
  const name = part.name ? nameBox(circuit, part) : { x0: box.x1 + 1.2, x1: box.x1 + 1.2, y0: part.y, y1: part.y };
  const isAbove = part.name !== '' && place.y < box.y0;
  const links = linksBox(circuit, part, name, isAbove);
  const wanted = isAbove
    ? { x: (links ?? name).x1 + 1.5, y: name.y0 }
    : { x: place.anchor === 'end' && part.name ? name.x1 - size.w : name.x0, y: (links ?? name).y1 + 0.5 };
  const taken = [
    ...near.map(partBox),
    ...near.flatMap((p) => [
      ...partTexts(circuit, p, { lang: 'en', names: true, portLabels: true }).map(wordsBox),
      ...coilTexts(circuit, p).map(wordsBox),
      ...(p.id === part.id ? [] : [commentBox(p, textScale(circuit, p)) ?? []].flat()),
    ]),
    ...(links ? [links] : []),
    ...circuit.figures.flatMap((f) =>
      f.kind === 'text' ? [textBox(f)] : f.kind === 'image' ? [{ x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.h }] : [],
    ),
    // limit switches above a rod, with the link to their sheet over them
    ...near
      .filter(isCylinder)
      .flatMap((p) => marksOf(circuit, p))
      .map((m) => boxOf([m.from, m.to, { x: m.text.x - 4, y: m.text.y - 6 }, { x: m.text.x + 7, y: m.text.y }])),
    ...circuit.lines.flatMap((l) => thinBoxes(linePoints(circuit, l))),
  ];
  const at = freePlace(wanted, size, taken);
  return { x: round(at.x - part.x), y: round(at.y - part.y) };
};

/** Under the block and its settings, or as near to it as there is room */
export const placeAtBlock = (program: LogicProgram, block: LogicBlock, words: string): Point => {
  // above a block stands its name, under it are its settings
  const whole = (b: LogicBlock): Box => {
    const box = blockBox(b);
    return { ...box, y0: box.y0 - 5, y1: box.y1 + (linesBelow(b) > 0 ? 1.2 + linesBelow(b) * TEXT_ROW : 0) };
  };
  const taken = [
    ...program.blocks.map(whole),
    ...program.blocks.flatMap((b) => (b.id === block.id ? [] : (commentBox(b) ?? []))),
    ...[...routeProgram(program).values()].flatMap(thinBoxes),
  ];
  const own = whole(block);
  const at = freePlace({ x: own.x0, y: own.y1 + 0.8 }, sizeOf(words, 1), taken);
  return { x: round(at.x - block.x), y: round(at.y - block.y) };
};

/**
 * Writes a comment. A new one is a small sign. One that is written on the sheet finds another place while it grows,
 * until it is dragged somewhere. An empty one is taken away.
 */
export const setComment = (of: Draft<Commented>, words: string, place: (words: string) => Point): void => {
  const old = of.comment;
  const next = words.slice(0, COMMENT_MAX);
  if (next.trim() === '') {
    delete of.comment;
    return;
  }
  if (!old) {
    of.comment = { text: next };
    return;
  }
  const own = old.at && place(old.text);
  const isMoved = own?.x !== old.at?.x || own?.y !== old.at?.y;
  of.comment = { ...old, text: next, ...(old.at && !isMoved ? { at: place(next) } : {}) };
};
