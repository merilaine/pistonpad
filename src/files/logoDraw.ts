import type { BlockType } from '../catalog/blocks.ts';
import { nameOfBlock, outPlace, paramOf } from '../circuit/logic.ts';
import { routeProgram } from '../circuit/logicRoute.ts';
import type { LogicBlock, LogicProgram } from '../circuit/types.ts';
import type { Point } from '../geometry.ts';
import { Copier, editTable, elementsOf, fill, put, vectorLike } from './javaEdit.ts';
import { arrayOf, type Item, type JavaObject, type JavaValue, makeArray, setNumbers } from './javaStream.ts';
import { at, listOf, numberOf, objectOf } from './javaValues.ts';
import type { LogoProgram } from './logo.ts';
import { LOGO_CLASSES } from './logoBlocks.ts';
import { inputsOf } from './logoNet.ts';

/*
 * Draws blocks and lines into a file of LOGO!Soft Comfort. A new block is a copy of an example. A line stands in the
 * file three times: at the input, at the output and as a picture. The numbers in use stand in a table of their own.
 */

/** Dots of LOGO!Soft Comfort in one millimetre here, for a program that is drawn anew: pins stand 10 dots apart in both */
const DOTS = 2;
/** Place of the output and the size of a block, seen from its upper left corner */
const OUT = { x: 31, y: 15 };
const BODY = { w: 24, h: 38 };
const ROW_DOTS = 14;
/** Dots stand on a grid of ten, blocks a bit beside it */
const GRID = 10;

interface Kind {
  /** Row in the table of numbers, and how many there are in LOGO! 8.2 */
  readonly row: number;
  readonly most: number;
}
const COUNTED: Kind = { row: 0, most: 400 };
const TERMINALS: Readonly<Partial<Record<BlockType, Kind>>> = {
  I: { row: 6, most: 24 },
  Q: { row: 7, most: 20 },
  M: { row: 10, most: 64 },
  AI: { row: 11, most: 8 },
  AQ: { row: 13, most: 8 },
  AM: { row: 16, most: 64 },
  C: { row: 17, most: 4 },
  F: { row: 18, most: 4 },
  S: { row: 19, most: 32 },
  X: { row: 20, most: 64 },
  NI: { row: 22, most: 64 },
  NAI: { row: 23, most: 32 },
  NQ: { row: 27, most: 64 },
  NAQ: { row: 28, most: 16 },
};
/** Their address in the network has to be chosen in LOGO!Soft Comfort, and a data log is not a block here */
const FOREIGN: readonly BlockType[] = ['NI', 'NQ', 'NAI', 'NAQ', 'OTHER'];
const KEEPS_ADDRESS: readonly BlockType[] = ['NI', 'NAI'];
const KEYS = ['▲', '▼', '◄', '►'];

const CLASS_OF = new Map(Object.entries(LOGO_CLASSES).map(([name, c]) => [c.type, name]));
const isNameless = (type: BlockType): boolean => type === 'HI' || type === 'LO';
/** An open output has a number there, but none here */
const nameIn = (b: LogicBlock): string => (b.type === 'X' ? `X${b.n}` : nameOfBlock(b));
const kindOf = (b: LogicBlock): Kind => TERMINALS[b.type] ?? COUNTED;
/** S2.3 is the bit 11 of all shift registers */
const numberIn = (b: LogicBlock): number => (b.type === 'S' ? (paramOf(b, 'reg') - 1) * 8 + b.n : b.n);
const plain = (name: string): string => name.replace(/\W/g, '').toLowerCase();

/** What stands above a block: B007 Pump, I3, C1▲ */
const titleOf = (b: LogicBlock): string => {
  if (b.type === 'HI') return 'High';
  if (b.type === 'LO') return 'Low';
  const name = nameIn(b);
  const own = /^B\d/.test(name) ? `B${String(b.n).padStart(3, '0')}` : name + (b.type === 'C' ? KEYS[b.n - 1] : '');
  return [own, b.note ?? ''].join(' ').trim();
};

const words = (figure: JavaObject | undefined, text: string): void => {
  figure?.set('fWholeText', text);
  figure?.set('fLineText', text.split('\n').at(-1) ?? '');
};
const figuresOf = (f: JavaObject | undefined, name?: string): JavaObject[] =>
  listOf(f?.get('fFigures')).filter((x) => !name || x.name === name);
const cornerOf = (figure: JavaObject | undefined): Point => {
  const box = objectOf(figure?.get('fDisplayBox'));
  return { x: numberOf(box?.get('x')) ?? 0, y: numberOf(box?.get('y')) ?? 0 };
};
const pointsOf = (figure: JavaObject | undefined): Point[] =>
  listOf(figure?.get('fPoints')).map((p) => ({ x: numberOf(p.get('x')) ?? 0, y: numberOf(p.get('y')) ?? 0 }));

/** Moves the picture of a block with everything that belongs to it */
const move = (figure: JavaObject, dx: number, dy: number): void => {
  const seen = new Set<object>();
  const block = figure.get('fBlock');
  const visit = (v: JavaValue): void => {
    if (typeof v !== 'object' || v === null || v instanceof Uint8Array || v === block || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const i of v) visit(i);
      return;
    }
    const o = v as JavaObject;
    if (/Connector$/.test(o.name)) return;
    const shift = (field: string, by: number): void => {
      const now = numberOf(o.get(field));
      if (now !== undefined) o.set(field, now + by);
    };
    if (/^(Point|Rectangle)$/.test(o.name)) {
      shift('x', dx);
      shift('y', dy);
      return;
    }
    // the little sign for the settings has no text and stays at 0 0
    if (o.get('fOriginX') !== 0 || o.get('fOriginY') !== 0)
      for (const more of ['', '100']) {
        shift(`fOriginX${more}`, dx);
        shift(`fOriginY${more}`, dy);
      }
    for (const f of o.fields.values()) visit(f);
    for (const e of o.extra) visit(e);
  };
  visit(figure);
};

const linesUnder = (figure: JavaObject | undefined): number => {
  const text = figuresOf(figure, 'ParameterTextFigure')[0]?.get('fWholeText');
  return typeof text === 'string' && text.trim() ? text.split('\n').length : 0;
};
interface Area {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
/** A block with its name above and its settings below */
const areaOf = (p: Point, lines: number): Area => ({
  x0: p.x - 10,
  x1: p.x + (lines > 0 ? 80 : 40),
  y0: p.y - 16,
  y1: p.y + BODY.h + (lines > 0 ? 15 + ROW_DOTS * lines : 8),
});
const isOver = (a: Area, b: Area): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** The parts of a file that are changed */
class Drawing {
  readonly drawing: JavaObject;
  readonly diagram: JavaObject;
  readonly hardware: JavaObject | undefined;
  private readonly head: Uint8Array;
  private readonly examples: readonly JavaObject[];
  private readonly copier: Copier;
  figures: JavaObject[];

  constructor(stream: readonly JavaValue[], examples: readonly JavaObject[]) {
    const [head] = stream;
    const drawing = objectOf(stream.at(-1));
    const diagram = objectOf(drawing?.get('fWiringDiagram'));
    if (!(head instanceof Uint8Array) || head.length < 16 || !drawing || !diagram) throw new Error('not a drawing');
    this.head = head;
    this.drawing = drawing;
    this.diagram = diagram;
    this.hardware = objectOf(diagram.get('fHardware'));
    this.examples = examples;
    this.figures = listOf(drawing.get('fFigures'));
    this.copier = new Copier(stream);
  }

  /** The objects of the file, with the number of pictures in its head */
  stream(): Item[] {
    const head = this.head.slice();
    new DataView(head.buffer).setInt32(12, this.figures.length);
    fill(objectOf(this.drawing.get('fFigures')), this.figures);
    return [head, ...this.figures, this.drawing];
  }

  figureOf(block: JavaObject | undefined): JavaObject | undefined {
    return block && this.figures.find((f) => f.name === 'BlockFigure' && f.get('fBlock') === block);
  }

  /** Copies an object of another program. It belongs to this one afterwards */
  adopt(o: JavaObject): JavaObject {
    return this.adoptAll([o])[0] ?? o;
  }
  /** Copies several that know each other. "instead" says what stands for the objects they were joined with */
  adoptAll(objects: readonly JavaObject[], instead: readonly (readonly [unknown, Item])[] = []): JavaObject[] {
    const { known } = this.copier;
    known.clear();
    const seen = new Set<object>();
    // whatever program and device it knew: here there is one of each
    const find = (v: JavaValue, depth: number): void => {
      if (typeof v !== 'object' || v === null || v instanceof Uint8Array || depth > 12 || seen.has(v)) return;
      seen.add(v);
      if (Array.isArray(v)) {
        for (const i of v) find(i, depth + 1);
        return;
      }
      const own = v as JavaObject;
      if (/^WiringDiagram/.test(own.name)) known.set(own, this.diagram);
      else if (/\.hardware\./.test(own.className) && own.kind === 'object') known.set(own, this.hardware ?? null);
      else for (const f of own.fields.values()) find(f, depth + 1);
    };
    for (const o of objects) find(o, 0);
    for (const [from, to] of instead) if (typeof from === 'object' && from !== null) known.set(from, to);
    return objects.map((o) => this.copier.copy(o));
  }

  // ---- numbers and comments ------------------------------------------------------
  private occupy(b: LogicBlock, isTaken: boolean): void {
    if (isNameless(b.type)) return;
    const { row, most } = kindOf(b);
    const rows = objectOf(this.diagram.get('fBlockResource'));
    const lists = elementsOf(rows).map((l): Item => l);
    while (lists.length <= row) lists.push(null);
    let list = lists[row] ?? null;
    if (!Array.isArray(list)) {
      const other = lists.find((l) => Array.isArray(l) && arrayOf(l));
      const info = other && arrayOf(other as readonly JavaValue[])?.info;
      if (!info) return;
      list = makeArray(info, new Array(most).fill(0));
      lists[row] = list;
      fill(rows, lists);
    }
    const numbers = (list as readonly JavaValue[]).map((v) => numberOf(v) ?? 0);
    const place = numberIn(b) - 1;
    if (place < 0 || place >= numbers.length) return;
    numbers[place] = isTaken ? 2 : 0;
    setNumbers(list as JavaValue, numbers);
  }

  private keyOf(b: LogicBlock): string {
    return b.type === 'C' ? titleOf({ ...b, note: undefined }) : nameIn(b);
  }
  private remember(b: LogicBlock, comment: JavaObject | undefined): void {
    editTable(objectOf(at(this.drawing, 'fCommentManager', 'fHashtable')), (pairs) => {
      if (!isNameless(b.type)) {
        if (comment) pairs.set(this.keyOf(b), comment);
        else pairs.delete(this.keyOf(b));
      } else if (comment) {
        let n = 1;
        while (pairs.has(`${titleOf(b)}-${n}`)) n++;
        pairs.set(`${titleOf(b)}-${n}`, comment);
      }
    });
  }

  comment(figure: JavaObject, text: string): void {
    const parameter = objectOf(figure.get('fCommentParameter'));
    const now = objectOf(figure.get('fCommentFigure'));
    if (!parameter) return;
    if (!text) {
      put(parameter, 'fText', null);
      put(figure, 'fCommentFigure', null);
      this.figures = this.figures.filter((f) => f !== now);
      return;
    }
    parameter.set('fText', text);
    if (now) return words(now, text);
    const example = this.examples.find((f) => f.name === 'CommentTextFigure');
    if (!example) return;
    const made = this.adopt(example);
    put(made, 'fObservedFigure', figure);
    put(made, 'fCommentParameter', parameter);
    words(made, text);
    const { x, y } = cornerOf(figure);
    for (const more of ['', '100']) {
      made.set(`fOriginX${more}`, x - 17);
      made.set(`fOriginY${more}`, y - 16 - ROW_DOTS * text.split('\n').length);
    }
    put(figure, 'fCommentFigure', made);
    this.figures.push(made);
  }

  // ---- blocks --------------------------------------------------------------------
  exampleOf(type: BlockType, own: JavaObject | undefined): JavaObject | undefined {
    const name = CLASS_OF.get(type);
    return this.examples.find((f) => objectOf(f.get('fBlock'))?.name === name) ?? own;
  }

  title(b: LogicBlock, figure: JavaObject): void {
    objectOf(figure.get('fBlock'))?.set('fUserDefinedName', b.note ?? '');
    for (const f of figuresOf(figure, 'BlockTextFigure')) words(f, titleOf(b));
  }

  renumber(b: LogicBlock, was: LogicBlock, figure: JavaObject): void {
    this.occupy(was, false);
    this.remember(was, undefined);
    objectOf(figure.get('fBlock'))?.set('fBlockNumber', numberIn(b));
    this.occupy(b, true);
    this.remember(b, objectOf(figure.get('fCommentParameter')));
  }

  /** The first open output that is not there yet. They have no numbers here */
  private openOutput(): number {
    const there = listOf(this.diagram.get('fBlockVector')).filter((o) => o.name === CLASS_OF.get('X'));
    let n = 1;
    while (there.some((o) => o.get('fBlockNumber') === n)) n++;
    return n;
  }

  add(own: LogicBlock, example: JavaObject): { readonly block: JavaObject; readonly figure: JavaObject } | undefined {
    const b = own.type === 'X' ? { ...own, n: this.openOutput() } : own;
    const figure = this.adopt(example);
    const block = objectOf(figure.get('fBlock'));
    if (!block) return undefined;
    for (const c of listOf(block.get('fInConnectors'))) if (c.fields.has('fPreviousConnector')) this.free(c);
    for (const c of listOf(block.get('fOutConnectors'))) fill(objectOf(c.get('fNextConnectors')), []);
    if (!isNameless(b.type)) block.set('fBlockNumber', numberIn(b));
    for (const f of figuresOf(figure, 'ConnectorNameTextFigure')) words(f, '');
    this.occupy(b, true);
    this.remember(b, objectOf(figure.get('fCommentParameter')));
    this.title(b, figure);
    this.figures.push(figure);
    const all = objectOf(this.diagram.get('fBlockVector'));
    fill(all, [...elementsOf(all), block]);
    const parameter = listOf(block.get('fInConnectors'))
      .map((c) => objectOf(c.get('fParameter')))
      .find((p) => p?.fields.has('fMessageRTFs'));
    if (parameter) this.numberMessage(block, figure, parameter);
    return { block, figure };
  }

  private free(input: JavaObject): void {
    put(input, 'fPreviousConnector', null);
    input.set('fNegated', false);
  }

  /** Every message has a number and a priority of its own */
  private numberMessage(block: JavaObject, figure: JavaObject, parameter: JavaObject): void {
    const others = listOf(this.diagram.get('fBlockVector'))
      .filter((b) => b !== block)
      .flatMap((b) => listOf(b.get('fInConnectors')))
      .map((c) => objectOf(c.get('fParameter')))
      .filter((p) => p?.fields.has('fMessageRTFs'));
    const next = (value: (p: JavaObject | undefined) => number | undefined): number => {
      const taken = new Set(others.map(value));
      let n = 0;
      while (taken.has(n)) n++;
      return n;
    };
    parameter.set(
      'fMsgNumber',
      next((p) => numberOf(p?.get('fMsgNumber'))),
    );
    const priority = next((p) => numberOf(at(p, 'fPriority', 'value')));
    objectOf(parameter.get('fPriority'))?.set('value', priority);
    for (const f of figuresOf(figure, 'ParameterTextFigure')) {
      const text = f.get('fWholeText');
      if (typeof text === 'string') words(f, text.replace(/^Prio = \d+/m, `Prio = ${priority}`));
    }
  }

  remove(b: LogicBlock, block: JavaObject): void {
    const figure = this.figureOf(block);
    for (const input of inputsOf(block)) this.cut(input);
    for (const o of listOf(block.get('fOutConnectors')))
      for (const next of listOf(o.get('fNextConnectors'))) this.cut(next);
    const comment = figure?.get('fCommentFigure');
    this.figures = this.figures.filter((f) => f !== figure && f !== comment);
    const all = objectOf(this.diagram.get('fBlockVector'));
    fill(
      all,
      elementsOf(all).filter((o) => o !== block),
    );
    const isThere = listOf(all).some(
      (o) => o.name === block.name && o.get('fBlockNumber') === block.get('fBlockNumber'),
    );
    if (isThere) return;
    this.occupy(b, false);
    this.remember(b, undefined);
  }

  // ---- lines ---------------------------------------------------------------------
  /** Takes the line away that comes to an input. It can be cut into two pieces with an arrow at each */
  cut(input: JavaObject): void {
    const output = objectOf(input.get('fPreviousConnector'));
    if (!output) return;
    put(input, 'fPreviousConnector', null);
    const next = objectOf(output.get('fNextConnectors'));
    fill(
      next,
      elementsOf(next).filter((c) => c !== input),
    );
    const gone = new Set<JavaObject>();
    const endOf = (f: JavaObject, end: string): JavaObject | undefined => objectOf(at(f, end, 'fOwner'));
    for (const f of this.figures) if (endOf(f, 'fEnd')?.get('fBlockConnector') === input) gone.add(f);
    for (const f of [...gone]) {
      const start = endOf(f, 'fStart');
      if (!start || !/CutConnect/.test(start.name)) continue;
      const partner = objectOf(start.get('fPartnerFigure'));
      gone.add(start);
      if (partner) gone.add(partner);
      for (const g of this.figures) if (partner && endOf(g, 'fEnd') === partner) gone.add(g);
    }
    this.figures = this.figures.filter((f) => !gone.has(f));
  }

  join(from: JavaObject, input: JavaObject, way?: readonly Point[]): boolean {
    const [output] = listOf(from.get('fOutConnectors'));
    const owner = objectOf(input.get('fOwner'));
    const start = figuresOf(this.figureOf(from), 'OutputIfcFigure')[0];
    const figure = this.figureOf(owner);
    const end = figuresOf(figure, 'InputIfcFigure').find((f) => f.get('fBlockConnector') === input);
    const example = this.examples.find((f) => f.name === 'FixedElbowConnection');
    const isNumber = (c: JavaObject): boolean => c.name.startsWith('Analog');
    if (!output || !start || !end || !example || isNumber(output) !== isNumber(input)) return false;
    this.cut(input);
    const line = this.adopt(example);
    put(objectOf(line.get('fStart')), 'fOwner', start);
    put(objectOf(line.get('fEnd')), 'fOwner', end);
    const a = pointsOf(start).at(-1);
    const [z] = pointsOf(end);
    const [dot] = listOf(line.get('fPoints'));
    if (!a || !z || !dot) return false;
    const order = figuresOf(figure, 'InputIfcFigure').indexOf(end);
    const points = way ? withEnds(way, a, z) : elbow(a, z, order);
    fill(
      objectOf(line.get('fPoints')),
      points.map((p) => {
        const made = dot.copy();
        made.set('x', Math.round(p.x));
        made.set('y', Math.round(p.y));
        return made;
      }),
    );
    // an output that never had a line has no list for them
    if (!output.get('fNextConnectors'))
      put(output, 'fNextConnectors', vectorLike(objectOf(this.diagram.get('fBlockVector'))) ?? null);
    const next = objectOf(output.get('fNextConnectors'));
    if (!fill(next, [...elementsOf(next), input])) return false;
    put(input, 'fPreviousConnector', output);
    this.figures.push(line);
    return true;
  }
}

/** A line with one upright piece, or round below the blocks when it goes back */
const elbow = (a: Point, z: Point, order: number): Point[] => {
  if (z.x > a.x) {
    if (z.y === a.y) return [a, z];
    const x = Math.max(a.x + 2, Math.min(z.x - 2, z.x - 8 - 5 * order));
    return [a, { x, y: a.y }, { x, y: z.y }, z];
  }
  const [right, left, y] = [a.x + 8, z.x - 8 - 5 * order, Math.max(a.y, z.y) + 60];
  return [a, { x: right, y: a.y }, { x: right, y }, { x: left, y }, { x: left, y: z.y }, z];
};
/** The way that was found here, with the true places of the two pins */
const withEnds = (way: readonly Point[], a: Point, z: Point): Point[] => {
  const inner = way.slice(1, -1).map((p) => ({ ...p }));
  if (inner.length < 2) return elbow(a, z, 0);
  const [first, last] = [inner[0], inner.at(-1)];
  if (first && last) {
    if (inner.length === 2) return [a, { x: first.x, y: a.y }, { x: first.x, y: z.y }, z];
    inner[0] = { x: first.x, y: a.y };
    inner[inner.length - 1] = { x: last.x, y: z.y };
  }
  return [a, ...inner, z];
};

// ---- what has to be different there ----------------------------------------------------
const MOST_PINS = 4;
/** Which block puts the inputs together that have no room */
const GATES: Readonly<Partial<Record<BlockType, 'AND' | 'OR'>>> = {
  AND: 'AND',
  NAND: 'AND',
  AND_EDGE: 'AND',
  NAND_EDGE: 'AND',
  OR: 'OR',
  NOR: 'OR',
};
/** AND and OR have four inputs in LOGO! 8.2, not eight: the rest goes through a second block. Open outputs get a number */
export const fitted = (program: LogicProgram): LogicProgram => {
  const taken = new Set(program.blocks.flatMap((b) => (kindOf(b) === COUNTED ? [b.n] : [])));
  const free = (): number => {
    let n = 1;
    while (taken.has(n)) n++;
    taken.add(n);
    return n;
  };
  const blocks: LogicBlock[] = [];
  let wires = [...program.wires];
  // the second block can have too many as well, so it waits at the end
  const waiting = [...program.blocks];
  for (const b of waiting) {
    const gate = GATES[b.type];
    const all = wires.filter((w) => w.to === b.id).toSorted((p, q) => Number(p.pin) - Number(q.pin));
    if (!gate || !all.some((w) => Number(w.pin) > MOST_PINS)) {
      blocks.push(b);
      continue;
    }
    const isTurned = (pin: string): boolean => b.not?.includes(pin) ?? false;
    const stays = all.length > MOST_PINS ? all.slice(0, MOST_PINS - 1) : all;
    const goes = all.slice(stays.length);
    const id = `${b.id}-rest`;
    const next = (w: (typeof all)[number], to: string, i: number) => ({ ...w, to, pin: String(i + 1), x: undefined });
    wires = [...wires.filter((w) => w.to !== b.id), ...stays.map((w, i) => next(w, b.id, i))];
    const { not: _, params: __, ...rest } = b;
    const turned = stays.flatMap((w, i) => (isTurned(w.pin) ? [String(i + 1)] : []));
    blocks.push({ ...rest, ...(turned.length > 0 ? { not: turned } : {}) });
    if (goes.length === 0) continue;
    wires.push(...goes.map((w, i) => next(w, id, i)), { id, from: id, to: b.id, pin: String(MOST_PINS) });
    const others = goes.flatMap((w, i) => (isTurned(w.pin) ? [String(i + 1)] : []));
    waiting.push({
      id,
      type: gate,
      n: free(),
      x: Math.max(5, b.x - 25),
      y: b.y + 25,
      ...(others.length > 0 ? { not: others } : {}),
    });
  }
  const clean = wires.map(({ x, ...w }) => (x === undefined ? w : { ...w, x }));
  return { ...program, blocks, wires: clean };
};

// ---- the whole program -----------------------------------------------------------------
export interface Drawn {
  readonly stream: readonly Item[];
  /** The object of every block that is in the file */
  readonly sources: ReadonlyMap<string, JavaObject>;
  /** Drawn anew as a block diagram. Otherwise the file of the user was changed */
  readonly isNew: boolean;
}

/** What is different besides the settings. Blocks have the same id here and there */
const structureOf = (p: LogicProgram, b: LogicBlock): string =>
  JSON.stringify([
    p.wires
      .filter((w) => w.to === b.id)
      .map((w) => `${w.pin}<${w.from}`)
      .toSorted(),
    [...(b.not ?? [])].toSorted(),
    b.type,
    b.n,
    paramOf(b, 'reg'),
    b.text ?? '',
    b.note ?? '',
    b.comment?.text ?? '',
  ]);

/** Blocks the user has moved. When nearly all stand elsewhere, it was not the user but a newer way to place them */
const movedIn = (program: LogicProgram, before: ReadonlyMap<string, LogicBlock>): Set<string> => {
  const same = program.blocks.filter((b) => before.has(b.id));
  const moved = same.filter((b) => {
    const was = before.get(b.id);
    return was && (was.x !== b.x || was.y !== b.y);
  });
  return new Set(moved.length * 2 > same.length ? [] : moved.map((b) => b.id));
};

/** true when more than settings is different */
export const isDrawnOver = (old: LogoProgram | undefined, program: LogicProgram): boolean => {
  if (!old) return true;
  const before = new Map(old.program.blocks.map((b) => [b.id, b]));
  return (
    before.size !== program.blocks.length ||
    movedIn(program, before).size > 0 ||
    program.blocks.some((b) => {
      const was = before.get(b.id);
      return !was || structureOf(program, b) !== structureOf(old.program, was);
    })
  );
};

/**
 * Brings the blocks and lines of the program into the file. "examples" holds an empty program, a line, a comment and one
 * block of every kind.
 */
export const drawProgram = (
  stream: readonly JavaValue[] | undefined,
  old: LogoProgram | undefined,
  program: LogicProgram,
  examples: readonly JavaValue[],
): Drawn => {
  const before = new Map(old?.program.blocks.map((b) => [b.id, b]));
  const ids = new Set(program.blocks.map((b) => b.id));
  const changed = program.blocks.filter((b) => {
    const was = before.get(b.id);
    return !was || !old || structureOf(program, b) !== structureOf(old.program, was);
  });
  const removed = [...before.values()].filter((b) => !ids.has(b.id));
  const moved = movedIn(program, before);

  const inside = new Set(old?.net.cells.flatMap((c, i) => (c.own ? [`b${i + 1}`] : [])));
  const touched = [...changed, ...removed].flatMap((b) => [
    b.id,
    ...[...program.wires, ...(old?.program.wires ?? [])].filter((w) => w.to === b.id).map((w) => w.from),
  ]);
  const isOpen =
    stream !== undefined &&
    old !== undefined &&
    !old.net.isLadder &&
    old.figures.some((f) => f.name === 'BlockFigure') &&
    /^Logo8/.test(objectOf(at(old.drawing, 'fWiringDiagram', 'fHardware'))?.name ?? '') &&
    ![...touched, ...moved].some((id) => inside.has(id));
  return isOpen ? change(stream, old, program, examples, removed, moved) : drawNew(old, program, examples);
};

const isDrawable = (b: LogicBlock, isKnown: boolean): boolean =>
  (isKnown || !FOREIGN.includes(b.type)) &&
  (isNameless(b.type) || b.type === 'X' || (b.n >= 1 && numberIn(b) <= kindOf(b).most));
const signalOf = (b: LogicBlock): string => (isNameless(b.type) ? '' : nameOfBlock(b));

/** The input with the name of our pin */
const inputFor = (block: JavaObject, pin: string): JavaObject | undefined => {
  const all = inputsOf(block);
  const name = (c: JavaObject): string => plain(String(c.get('fConnectorName') ?? '') || '1');
  return all.find((c) => name(c) === plain(pin));
};

const change = (
  stream: readonly JavaValue[],
  old: LogoProgram,
  program: LogicProgram,
  examples: readonly JavaValue[],
  removed: readonly LogicBlock[],
  moved: ReadonlySet<string>,
): Drawn => {
  const d = new Drawing(stream, listOf(examples));
  const before = new Map(old.program.blocks.map((b) => [b.id, b]));
  const now = new Map(program.blocks.map((b) => [b.id, b]));
  const sources = new Map(old.sources);
  const drop = (b: LogicBlock): void => {
    const block = sources.get(b.id);
    if (block) d.remove(b, block);
    sources.delete(b.id);
  };
  for (const b of removed) drop(b);
  for (const b of old.program.blocks) if (now.has(b.id) && now.get(b.id)?.type !== b.type) drop(b);

  // places: beside a block that stands in both programs
  const anchors = program.blocks.flatMap((b) => {
    const figure = d.figureOf(sources.get(b.id));
    const was = before.get(b.id);
    return figure && was ? [{ b: { ...b, x: was.x, y: was.y }, at: cornerOf(figure) }] : [];
  });
  const areas = new Map(
    listOf(d.figures as JavaValue[])
      .filter((f) => f.name === 'BlockFigure')
      .map((f) => [f, areaOf(cornerOf(f), linesUnder(f))]),
  );
  const placeOf = (b: LogicBlock, figure: JavaObject): Point => {
    const out = outPlace(b) ?? b;
    const [near] = anchors.toSorted(
      (p, q) => Math.hypot(p.b.x - b.x, p.b.y - b.y) - Math.hypot(q.b.x - b.x, q.b.y - b.y),
    );
    const from = near && (outPlace(near.b) ?? near.b);
    const step = (v: number): number => Math.round(v / GRID) * GRID;
    let x = near && from ? near.at.x + step((out.x - from.x) * DOTS) : step(out.x * DOTS) + 6;
    let y = near && from ? near.at.y + step((out.y - from.y) * DOTS) : step(out.y * DOTS) + 3;
    while (x < 20) x += GRID;
    while (y < 20) y += GRID;
    const lines = linesUnder(figure);
    const others = [...areas].filter(([f]) => f !== figure).map(([, a]) => a);
    for (let i = 0; i < 400 && others.some((a) => isOver(areaOf({ x, y }, lines), a)); i++) y += GRID;
    return { x, y };
  };
  const settle = (b: LogicBlock, figure: JavaObject): void => {
    const [from, to] = [cornerOf(figure), placeOf(b, figure)];
    move(figure, to.x - from.x, to.y - from.y);
    const comment = objectOf(figure.get('fCommentFigure'));
    if (comment) moveText(comment, to.x - from.x, to.y - from.y);
    areas.set(figure, areaOf(to, linesUnder(figure)));
  };

  const bySignal = new Map(
    program.blocks.flatMap((b) => {
      const own = sources.get(b.id);
      return own && signalOf(b) ? [[signalOf(b), own] as const] : [];
    }),
  );
  const renumbered = new Map<number, number>();
  for (const b of program.blocks) {
    const own = sources.get(b.id);
    const figure = d.figureOf(own);
    const was = before.get(b.id);
    if (own && figure && was) {
      if (nameOfBlock(b) !== nameOfBlock(was) && isDrawable(b, true)) {
        d.renumber(b, was, figure);
        if (kindOf(b) === COUNTED) renumbered.set(was.n, b.n);
      }
      if (titleOf(b) !== titleOf(was) && b.type !== 'OTHER') d.title(b, figure);
      if ((b.comment?.text ?? '') !== (was.comment?.text ?? '')) d.comment(figure, b.comment?.text ?? '');
      continue;
    }
    if (own) continue;
    // the same terminal stands in a file of LOGO!Soft Comfort once
    const twin = bySignal.get(signalOf(b));
    if (twin) {
      sources.set(b.id, twin);
      continue;
    }
    const other = old.program.blocks.find((o) => o.type === b.type && sources.has(o.id));
    const example = d.exampleOf(b.type, d.figureOf(other && sources.get(other.id)));
    const made = example && isDrawable(b, false) ? d.add(b, example) : undefined;
    if (!made) continue;
    settle(b, made.figure);
    if (b.comment) d.comment(made.figure, b.comment.text);
    sources.set(b.id, made.block);
    if (signalOf(b)) bySignal.set(signalOf(b), made.block);
  }
  for (const b of program.blocks) {
    const figure = moved.has(b.id) ? d.figureOf(sources.get(b.id)) : undefined;
    if (figure) settle(b, figure);
  }
  renumberMessages(listOf(d.diagram.get('fBlockVector')), renumbered);

  // lines: those that are the same and whose blocks have not moved stay as they are
  const key = (w: { from: string; to: string; pin: string }): string => `${w.from}>${w.to}/${w.pin}`;
  const had = new Map(old.program.wires.map((w) => [key(w), w]));
  const has = new Set(program.wires.map(key));
  const isSame = (id: string): boolean => sources.get(id) === old.sources.get(id) && !moved.has(id);
  for (const [k, w] of had) {
    const to = sources.get(w.to);
    const input = to && inputFor(to, w.pin);
    if (input && (!has.has(k) || !isSame(w.from) || !isSame(w.to))) d.cut(input);
  }
  for (const w of program.wires) {
    if (had.has(key(w)) && isSame(w.from) && isSame(w.to)) continue;
    const [from, to] = [sources.get(w.from), sources.get(w.to)];
    const input = to && inputFor(to, w.pin);
    if (from && input && !input.get('fPreviousConnector')) d.join(from, input);
  }
  turn(program, sources, before);
  forgetGone(d);
  return { stream: d.stream(), sources, isNew: false };
};

const moveText = (f: JavaObject, dx: number, dy: number): void => {
  for (const [field, by] of [
    ['fOriginX', dx],
    ['fOriginX100', dx],
    ['fOriginY', dy],
    ['fOriginY100', dy],
  ] as const)
    f.set(field, (numberOf(f.get(field)) ?? 0) + by);
};

/** Which of the four shift registers are in use stands beside the numbers of the blocks */
const REGISTERS = { row: 21, most: 4 };
export const countRegisters = (diagram: JavaObject | undefined): void => {
  const rows = objectOf(diagram?.get('fBlockResource'));
  const lists = elementsOf(rows).map((l): Item => l);
  const used = listOf(diagram?.get('fBlockVector')).flatMap((b) =>
    listOf(b.get('fInConnectors')).flatMap((c) => numberOf(at(c, 'fParameter', 'fIndex')) ?? []),
  );
  const list = lists[REGISTERS.row] ?? null;
  const info = lists.flatMap((l) => (Array.isArray(l) ? (arrayOf(l as readonly JavaValue[])?.info ?? []) : []))[0];
  if (!info || (used.length === 0 && !list)) return;
  while (lists.length <= REGISTERS.row) lists.push(null);
  lists[REGISTERS.row] = makeArray(
    info,
    Array.from({ length: REGISTERS.most }, (_, i) => (used.includes(i) ? 2 : 0)),
  );
  fill(rows, lists);
};

/** Inputs that are turned round */
const turn = (
  program: LogicProgram,
  sources: ReadonlyMap<string, JavaObject>,
  before: ReadonlyMap<string, LogicBlock>,
): void => {
  for (const b of program.blocks) {
    const own = sources.get(b.id);
    const was = before.get(b.id)?.not ?? [];
    if (!own) continue;
    for (const pin of new Set([...was, ...(b.not ?? [])])) {
      const input = inputFor(own, pin);
      if (input && !input.name.startsWith('Analog')) input.set('fNegated', b.not?.includes(pin) ?? false);
    }
  }
};

/** A message shows a value of the block 7 with the code 7 + 9 */
const renumberMessages = (blocks: readonly JavaObject[], numbers: ReadonlyMap<number, number>): void => {
  if (numbers.size === 0) return;
  for (const row of rowsOf(blocks)) {
    const codes = row.get('fContents');
    if (!Array.isArray(codes)) continue;
    const now = codes.map((c) => numberOf(c) ?? 0);
    for (let i = 0; i < now.length; i++) {
      if (now[i] === 20) i += 7;
      else if (now[i] === 21) {
        const next = numbers.get((now[i + 1] ?? 0) - 9);
        if (next !== undefined && next + 9 < 256) now[i + 1] = next + 9;
        i += 3;
      }
    }
    setNumbers(codes, now);
  }
};
const rowsOf = (blocks: readonly JavaObject[]): JavaObject[] =>
  blocks
    .flatMap((b) => listOf(b.get('fInConnectors')))
    .flatMap((c) => listOf(at(c, 'fParameter', 'fMessageRTFs')))
    .flatMap((m) => listOf(m.get('fMessageLineRTF')));

/** Settings that took their value from a block that is no longer there keep the last number */
const forgetGone = (d: Drawing): void => {
  const there = new Set(listOf(d.diagram.get('fBlockVector')));
  for (const b of there)
    for (const c of listOf(b.get('fInConnectors'))) {
      const parameter = objectOf(c.get('fParameter'));
      for (const v of parameter?.fields.values() ?? []) {
        const block = objectOf(at(objectOf(v), 'fReferenceItem', 'fParameter', 'fBlock'));
        if (block && !there.has(block)) put(objectOf(v), 'fReferenceItem', null);
      }
    }
};

// ---- a new drawing ---------------------------------------------------------------------
const drawNew = (old: LogoProgram | undefined, program: LogicProgram, examples: readonly JavaValue[]): Drawn => {
  const [head, drawing] = examples;
  if (!head || !drawing) throw new Error('no empty program');
  const d = new Drawing([head, drawing], listOf(examples));
  const sources = new Map<string, JavaObject>();
  const bySignal = new Map<string, JavaObject>();
  const instead: (readonly [unknown, Item])[] = [];
  const placed: { readonly figure: JavaObject; readonly b: LogicBlock }[] = [];
  const figureOf = new Map(
    old?.figures.flatMap((f) => (f.name === 'BlockFigure' ? [[f.get('fBlock'), f] as const] : [])),
  );
  for (const b of program.blocks) {
    const own = old?.sources.get(b.id);
    const twin = bySignal.get(signalOf(b));
    if (twin) {
      sources.set(b.id, twin);
      if (own) instead.push([own, twin]);
      continue;
    }
    const example = d.exampleOf(b.type, b.type === 'OTHER' ? undefined : figureOf.get(own ?? null));
    const isKnown = own !== undefined && KEEPS_ADDRESS.includes(b.type);
    const made = example && isDrawable(b, isKnown) ? d.add(b, example) : undefined;
    if (!made) continue;
    sources.set(b.id, made.block);
    if (own) instead.push([own, made.block]);
    if (signalOf(b)) bySignal.set(signalOf(b), made.block);
    placed.push({ figure: made.figure, b });
  }

  // the settings come from the file of the user, so also those that are not known here
  const holders = placed.flatMap(({ b, figure }) => {
    const own = old?.sources.get(b.id);
    const block = objectOf(figure.get('fBlock'));
    if (!own || !block || own.name !== block.name) return [];
    const [from, to] = [own, block].map((o) =>
      listOf(o.get('fInConnectors')).filter((c) => c.fields.has('fParameter')),
    );
    return (to ?? []).flatMap((c, i) => {
      const parameter = objectOf(from?.[i]?.get('fParameter'));
      return parameter ? [{ c, parameter, figure, words: figuresOf(figureOf.get(own), 'ParameterTextFigure')[0] }] : [];
    });
  });
  if (holders.length > 0) {
    const lost = (old?.net.cells ?? []).flatMap((c) =>
      c.source && !instead.some(([from]) => from === c.source) ? [[c.source, null] as const] : [],
    );
    // all at once: they know each other
    const copies = d.adoptAll(
      holders.map((h) => h.parameter),
      [...instead, ...lost],
    );
    for (const [i, h] of holders.entries()) {
      const made = copies[i];
      if (made) put(h.c, 'fParameter', made);
      const text = h.words?.get('fWholeText');
      if (typeof text === 'string')
        // T3 and SF12 of a ladder diagram are B3 and B12
        for (const f of figuresOf(h.figure, 'ParameterTextFigure'))
          words(f, text.replace(/(?<![A-Za-z])(?:SF|T|C)(\d+)(?![\d.:])/g, 'B$1'));
    }
  }

  // some settings stand on the left of their block, they need room as well
  const aside = ({ b, figure }: (typeof placed)[number]): number => {
    const texts = figuresOf(figure, 'ParameterTextFigure').map((f) => numberOf(f.get('fOriginX')) ?? 0);
    return (outPlace(b)?.x ?? b.x + 15) * DOTS - OUT.x + Math.min(0, ...texts.map((x) => x - cornerOf(figure).x));
  };
  const left = Math.ceil(Math.max(0, 20 - Math.min(...placed.map(aside))) / GRID) * GRID;

  // rows that would lie on the settings above them move down, and the lines with them
  const rows = placed.map(({ b, figure }) => {
    const out = outPlace(b) ?? { x: b.x + 15, y: b.y + 5 };
    return { b, figure, at: { x: out.x * DOTS - OUT.x + 1 + left, y: out.y * DOTS - OUT.y } };
  });
  const cuts: { readonly from: number; readonly by: number }[] = [];
  const down = (y: number): number => cuts.reduce((sum, c) => (y >= c.from ? sum + c.by : sum), y);
  for (let round = 0; round < 500; round++) {
    const areas = rows.map((r) => areaOf({ x: r.at.x, y: down(r.at.y) }, linesUnder(r.figure)));
    let found: { readonly from: number; readonly by: number } | undefined;
    for (const [i, a] of areas.entries())
      for (const [j, z] of areas.entries()) {
        const [p, q] = [rows[i], rows[j]];
        if (!p || !q || q.at.y <= p.at.y || !isOver(a, z)) continue;
        const from = q.at.y - 14;
        if (!found || from < found.from) found = { from, by: Math.ceil((a.y1 - z.y0) / GRID) * GRID };
      }
    if (!found) break;
    cuts.push(found);
  }
  for (const r of rows) {
    const from = cornerOf(r.figure);
    move(r.figure, r.at.x - from.x, down(r.at.y) - from.y);
    if (r.b.comment) d.comment(r.figure, r.b.comment.text);
  }
  const ways = routeProgram(program);
  for (const w of program.wires) {
    const [from, to] = [sources.get(w.from), sources.get(w.to)];
    const input = to && inputFor(to, w.pin);
    if (!from || !input || input.get('fPreviousConnector')) continue;
    const isTwin = [w.from, w.to].some((id) => !placed.some((p) => p.b.id === id));
    const way = ways.get(w.id)?.map((p) => ({ x: p.x * DOTS + left, y: down(p.y * DOTS) }));
    d.join(from, input, isTwin ? undefined : way);
  }
  turn(program, sources, new Map());
  renumberMessages(
    listOf(d.diagram.get('fBlockVector')),
    new Map(
      program.blocks.flatMap((b) => {
        const was = numberOf(old?.sources.get(b.id)?.get('fBlockNumber'));
        return was !== undefined && kindOf(b) === COUNTED && was !== b.n ? [[was, b.n] as const] : [];
      }),
    ),
  );
  forgetGone(d);
  return { stream: d.stream(), sources, isNew: true };
};

/** Letters a message can hold: those of Western Europe. The rest is not written */
export const rowCodes = (text: string): number[] | undefined => {
  const codes = [...text].map((c) => (c === '°' ? 143 : (c.codePointAt(0) ?? 0)));
  return codes.length <= 32 && codes.every((c) => c === 143 || (c >= 32 && c < 127) || (c >= 160 && c < 256))
    ? codes
    : undefined;
};
/** Puts new words into the rows of a message. A row with values of other blocks stays as it is */
export const writeMessage = (block: JavaObject, now: string, before: string): void => {
  const own = rowsOf([block]).slice(0, 6);
  const [rows, was] = [now, before].map((t) => t.split('\n'));
  for (const [i, row] of own.entries()) {
    const text = rows?.[i] ?? '';
    const codes = row.get('fContents');
    if (text === (was?.[i] ?? '') || text.includes('[') || !Array.isArray(codes)) continue;
    const letters = rowCodes(text);
    if (!letters) continue;
    setNumbers(
      codes,
      codes.map((_, k) => letters[k] ?? (k < 32 ? 32 : 0)),
    );
  }
};
