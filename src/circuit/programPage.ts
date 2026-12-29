import { translate } from '../i18n/index.ts';
import type { Lang } from '../i18n/lang.ts';
import { titleOf } from './defaults.ts';
import { elementBox, ladderItems, ladderOf } from './ladder.ts';
import { blockBox, emptyProgram } from './logic.ts';
import { drawProgram, terminalNames } from './logicDraw.ts';
import { type DrawItem, FAINT, moveItem, text } from './shapes.ts';
import type { Circuit, PlacedPart } from './types.ts';

/** The page of a program as it is printed: with the name of the module and of the circuit in the corner */
export const programItems = (circuit: Circuit, module: PlacedPart, lang: Lang, isLadder = false): DrawItem[] => {
  const ladder = isLadder ? ladderOf(module.program) : undefined;
  const program = module.program ?? emptyProgram();
  const title = [translate(lang, 'programOf', module.name), titleOf(circuit, lang)].join(', ');
  return [
    text(5, program.sheet.heightMm - 5, title, 3.2, false, 'start', FAINT),
    ...(ladder ? ladderItems(program, ladder, { lang }) : drawProgram(program, terminalNames(circuit, module), lang)),
  ];
};

/** A program that is longer than this many times its width is cut into pages */
const LONG = 3;
/** Words above and below a symbol */
const [ABOVE, BELOW] = [11, 18];

/** From where to where a shape reaches on the sheet */
const reach = (item: DrawItem): readonly [number, number] => {
  if (item.kind !== 'path') return [item.y - 5, item.y + 5];
  // the pictures of symbols are small, their place is in the matrix
  if (item.matrix) return [item.matrix[5], item.matrix[5] + 20];
  const ys = [...item.d.matchAll(/([MLV])\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?/g)].map((m) =>
    Number(m[1] === 'V' ? m[2] : m[3]),
  );
  return [Math.min(...ys), Math.max(...ys)];
};

export interface ProgramPrint {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly items: readonly DrawItem[];
}
/** The pages of a program on paper. A long one is cut between its rungs */
export const programPages = (circuit: Circuit, module: PlacedPart, lang: Lang, isLadder: boolean): ProgramPrint[] => {
  const program = module.program ?? emptyProgram();
  const { widthMm, heightMm } = program.sheet;
  const items = programItems(circuit, module, lang, isLadder);
  if (heightMm <= LONG * widthMm) return [{ widthMm, heightMm, items }];
  const ladder = isLadder ? ladderOf(program) : undefined;
  const taken = (ladder ? ladder.elements.map(elementBox) : program.blocks.map(blockBox)).map(
    (b) => [b.y0 - ABOVE, b.y1 + BELOW] as const,
  );
  const bottom = Math.max(...taken.map(([, to]) => to));
  const height = Math.round(widthMm * Math.SQRT2);
  const reaches = items.map((item) => ({ item, reach: reach(item) }));
  const pages: ProgramPrint[] = [];
  for (let top = 0; top < bottom; ) {
    let end = Math.min(bottom, top + height);
    // between two rungs, if there is such a place in the lower half of the page
    for (let y = end; y > top + height / 2; y--)
      if (!taken.some(([from, to]) => from < y && y < to)) {
        end = y;
        break;
      }
    pages.push({
      widthMm,
      heightMm: height,
      items: reaches.filter((r) => r.reach[1] >= top && r.reach[0] <= end).map((r) => moveItem(r.item, 0, -top)),
    });
    top = end;
  }
  return pages;
};
