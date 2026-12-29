import { blockDef } from '../catalog/blocks.ts';
import { isContinuation, isWireMark } from '../catalog/links.ts';
import { translate } from '../i18n/index.ts';
import type { Lang } from '../i18n/lang.ts';
import { commentItems } from './comments.ts';
import { titleOf } from './defaults.ts';
import { isCoilOfValve } from './links.ts';
import {
  BLOCK_W,
  blockBox,
  emptyProgram,
  givesNumber,
  isTerminal,
  nameOfBlock,
  outPlace,
  pinPlaces,
  wiresTo,
} from './logic.ts';
import { branchPoints, routeProgram } from './logicRoute.ts';
import { isTimeInside, type NameOf, namesIn, runningLines, settingsLines } from './logicText.ts';
import { netsOf, portKey } from './nets.ts';
import { type DrawItem, FAINT, INK, type Matrix, text } from './shapes.ts';
import type { Circuit, LogicBlock, LogicProgram, LogicWire, PlacedPart } from './types.ts';

/* A program as simple shapes in millimetres, for the screen, SVG, PNG and PDF */

export const LOGIC_LINE_MM = 0.4;
/** A line that carries a number is a double one */
export const NUMBER_LINE_MM = 1.2;
/** Rows of text under a block */
export const LOGIC_TEXT_ROW = 3.6;
/** The pictures inside the blocks are drawn 60 wide */
const K = BLOCK_W / 60;

export interface BlockLook {
  readonly lang: Lang;
  /** Names of the other blocks, for settings that take their value from them */
  readonly nameOf?: NameOf;
  /** Name of the button or the coil at the terminal */
  readonly wired?: string | undefined;
  readonly ink?: string;
  readonly fill?: string;
  /** Inputs that have a line */
  readonly joined: ReadonlySet<string>;
  readonly reading?: number | undefined;
  readonly readingInk?: string;
  /** The text of this block is shown now */
  readonly isShown?: boolean;
  /** What "B3" or "I1" is now, for the values inside a text */
  readonly currentOf?: (name: string) => string | undefined;
}

const line = (d: string, stroke: string, width = LOGIC_LINE_MM, fill = ''): DrawItem => ({
  kind: 'path',
  d,
  stroke,
  width,
  fill,
});
const circle = (x: number, y: number, r: number): string =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
/** A block that is not counted is grey */
const FOREIGN_FILL = '#E3E8EA';
/** Small circle of an input or output that is turned round */
const NOT_R = 0.9;

export const blockItems = (b: LogicBlock, o: BlockLook): DrawItem[] => {
  const def = blockDef(b.type);
  const { x0, y0, x1, y1 } = blockBox(b);
  const { ink = INK, lang, nameOf = () => '?' } = o;
  const out: DrawItem[] = [
    line(
      `M${x0} ${y0}H${x1}V${y1}H${x0}z`,
      ink,
      LOGIC_LINE_MM,
      o.fill ?? (b.type === 'OTHER' ? FOREIGN_FILL : '#ffffff'),
    ),
  ];
  const middle = (y0 + y1) / 2;
  const isIo = def.group === 'io';
  const name = nameOfBlock(b);
  const inside = isIo && !def.mark ? name : def.mark;
  // a mark beside the names of three inputs has less room
  const size = isIo || def.markX === 30 ? 4.4 : def.mark.length > 2 ? 3 : 3.8;
  if (inside) out.push(text(x0 + def.markX * K, middle + size * 0.35, inside, size, true, 'middle'));
  if (def.icon) {
    const matrix: Matrix = [K, 0, 0, K, x0, y0];
    out.push({ kind: 'path', d: def.icon, matrix, stroke: INK, width: 1.5, fill: '' });
  }
  for (const p of pinPlaces(b)) {
    const isTurned = b.not?.includes(p.id) ?? false;
    if (p.label) out.push(text(p.x + 1.3, p.y + 1, p.label, 2.7, false, 'start', FAINT));
    if (isTurned) out.push(line(circle(p.x - NOT_R, p.y, NOT_R), INK, LOGIC_LINE_MM, '#ffffff'));
    if (o.joined.has(p.id)) continue;
    // nothing comes here: a short line with a cross
    const start = p.x - (isTurned ? 2 * NOT_R : 0);
    out.push(line(`M${start - 2.2} ${p.y}H${start}`, FAINT, 0.3));
    out.push(line(`M${start - 3.8} ${p.y - 0.8}l1.6 1.6m0 -1.6l-1.6 1.6`, FAINT, 0.3));
  }
  const at = outPlace(b);
  if (def.isInverted && at) out.push(line(circle(at.x + NOT_R, at.y, NOT_R), INK, LOGIC_LINE_MM, '#ffffff'));

  // above the block: what stands at the terminal, or the number and the short name of the block
  const [bold, plain] = isIo ? [isTerminal(b.type) ? (o.wired ?? '') : '', b.note ?? ''] : [name, def.code];
  const title = ink === INK ? INK : ink;
  if (bold) out.push(text(x0, y0 - 1.9, bold, 3.3, true, 'start', title));
  if (plain) out.push(text(x0 + (bold ? bold.length * 2.15 + 1.5 : 0), y0 - 1.9, plain, 3.1, false, 'start', FAINT));

  const isRunning = o.reading !== undefined;
  const below = isRunning ? runningLines(b, o.reading ?? 0, lang, nameOf) : settingsLines(b, lang, nameOf);
  const middleX = (x0 + x1) / 2;
  const [first] = below;
  if (first && isTimeInside(b)) {
    const hasPinBelow = pinPlaces(b).length > 1;
    const paint = isRunning ? (o.readingInk ?? INK) : INK;
    out.push(text(hasPinBelow ? x1 - 1.2 : middleX, y1 - 2, first, 3.1, true, hasPinBelow ? 'end' : 'middle', paint));
    below.shift();
  }
  if (!isIo && b.note) below.push(b.note);
  const { currentOf } = o;
  if (b.type === 'TEXT' && currentOf)
    for (const [i, words] of below.entries())
      below[i] = words.replace(/\[([A-Z]+\d+)\]/g, (all, name: string) => currentOf(name) ?? all);
  below.forEach((words, i) => {
    const isReading = (isRunning && i === 0 && words !== b.note) || (o.isShown === true && words !== b.note);
    const paint = isReading ? (o.readingInk ?? INK) : FAINT;
    out.push(text(middleX, y1 + 3.8 + i * LOGIC_TEXT_ROW, words, 3, isReading, 'middle', paint));
  });
  return out;
};

export const wayPath = (points: readonly { readonly x: number; readonly y: number }[]): string =>
  points.length > 1 ? `M${points.map((p) => `${p.x} ${p.y}`).join('L')}` : '';
/** Point where a signal branches */
export const dotPath = (p: { readonly x: number; readonly y: number }): string => circle(p.x, p.y, 0.8);

/** true for a line that carries a number */
export const carriesNumber = (program: LogicProgram, wire: LogicWire): boolean => {
  const from = program.blocks.find((b) => b.id === wire.from);
  return from !== undefined && givesNumber(from);
};

/** The whole program without its paper */
export const drawProgram = (program: LogicProgram, names: ReadonlyMap<string, string>, lang: Lang): DrawItem[] => {
  const ways = routeProgram(program);
  const nameOf = namesIn(program);
  return [
    ...program.wires.flatMap((w) => {
      const d = wayPath(ways.get(w.id) ?? []);
      return carriesNumber(program, w)
        ? [line(d, INK, NUMBER_LINE_MM), line(d, '#ffffff', NUMBER_LINE_MM / 3)]
        : [line(d, INK)];
    }),
    ...branchPoints(program, ways).map(
      (p) => ({ kind: 'path', d: dotPath(p), stroke: '', width: 0, fill: INK }) as const,
    ),
    ...program.blocks.flatMap((b) =>
      blockItems(b, { lang, nameOf, wired: names.get(nameOfBlock(b)), joined: new Set(wiresTo(program, b.id).keys()) }),
    ),
    ...program.blocks.flatMap((b) => commentItems(b)),
  ];
};

/** What is wired to the terminals of a module: "S1" at I1, "1M1" at Q1 */
export const terminalNames = (circuit: Circuit, module: PlacedPart): Map<string, string> => {
  const byId = new Map(circuit.parts.map((p) => [p.id, p]));
  const out = new Map<string, string>();
  const own = portKey(module.id, '');
  for (const net of netsOf(circuit)) {
    const ports = net.ends.filter((e) => e.startsWith(own)).map((e) => e.slice(own.length));
    if (net.medium !== 'electric' || ports.length === 0) continue;
    const neighbours = net.ends.flatMap((e) => byId.get(e.slice(0, e.indexOf('/'))) ?? []);
    if (neighbours.some((p) => p.type.startsWith('el.electrical-connection'))) continue;
    const wanted = (p: PlacedPart, port: string): boolean =>
      p.id !== module.id &&
      p.name !== '' &&
      !isContinuation(p.type) &&
      !isWireMark(p.type) &&
      p.type !== 'el.terminal' &&
      (/^A?I/.test(port) || isCoilOfValve(p.type) || !/^el\.(pushbutton|limit-switch|reed-contact)/.test(p.type));
    for (const port of ports) {
      const names = [...new Set(neighbours.filter((p) => wanted(p, port)).map((p) => p.name))];
      if (names.length > 0) out.set(port, names.slice(0, 2).join(', '));
    }
  }
  return out;
};

/** The page of a program as it is printed: with the name of the module and of the circuit in the corner */
export const programItems = (circuit: Circuit, module: PlacedPart, lang: Lang): DrawItem[] => {
  const program = module.program ?? emptyProgram();
  const title = [translate(lang, 'programOf', module.name), titleOf(circuit, lang)].join(', ');
  return [
    text(5, program.sheet.heightMm - 5, title, 3.2, false, 'start', FAINT),
    ...drawProgram(program, terminalNames(circuit, module), lang),
  ];
};

/** Stands above the GRAFCET on its page */
export const grafcetTitle = (circuit: Circuit, lang: Lang): DrawItem =>
  text(15, 13, `GRAFCET: ${titleOf(circuit, lang)}`, 4.4, true);
