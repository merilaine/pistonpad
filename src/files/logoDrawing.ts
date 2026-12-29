import type { BlockType } from '../catalog/blocks.ts';
import type { LogicBlock } from '../circuit/types.ts';
import type { Point } from '../geometry.ts';
import { Copier, editTable, elementsOf, fill, put, vectorLike } from './javaEdit.ts';
import { arrayOf, type Item, type JavaObject, type JavaValue, makeArray, setNumbers } from './javaStream.ts';
import { at, listOf, numberOf, objectOf } from './javaValues.ts';
import { BODY, cornerOf, figuresOf, isCut, outputOf, pointsOf, ROW_DOTS, roomOf, shape, words } from './logoFigure.ts';
import { CLASS_OF, isNameless, kindOf, nameIn, numberIn, titleOf } from './logoNames.ts';
import { inputsOf } from './logoNet.ts';
import { Ways } from './logoWay.ts';

/*
 * One file of LOGO!Soft Comfort that is changed: its blocks, lines, comments and the table of numbers in use. A new block is
 * a copy of an example. A line stands in the file three times: at the input, at the output and as a picture.
 */

/** The parts of a file that are changed */
export class Drawing {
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
  /**
   * Copies several settings that know each other. "instead" says what stands for the objects they were joined with.
   * Every other block stays behind
   */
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
      else if (instead.length > 0 && own.fields.has('fBlockNumber') && own.fields.has('fInConnectors'))
        known.set(own, null);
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

  /** Ways round the blocks and beside the lines that are there now */
  ways(): Ways {
    const ways = new Ways();
    for (const f of this.figures) {
      if (f.name === 'BlockFigure') ways.block(cornerOf(f), BODY);
      const texts = f.name === 'BlockFigure' ? figuresOf(f) : /Text|CutConnect/.test(f.name) ? [f] : [];
      for (const t of texts) {
        const area = roomOf(t);
        if (area) ways.words(area);
      }
      const output = f.name === 'FixedElbowConnection' ? outputOf(f) : undefined;
      if (output) ways.line(pointsOf(f), output);
    }
    return ways;
  }

  /** Both ends of a line that is to be drawn, or nothing when they do not fit together */
  private endsOf(from: JavaObject, input: JavaObject) {
    const [output] = listOf(from.get('fOutConnectors'));
    const start = figuresOf(this.figureOf(from), 'OutputIfcFigure')[0];
    const end = figuresOf(this.figureOf(objectOf(input.get('fOwner'))), 'InputIfcFigure').find(
      (f) => f.get('fBlockConnector') === input,
    );
    const isNumber = (c: JavaObject): boolean => c.name.startsWith('Analog');
    const [a, z] = [pointsOf(start).at(-1), pointsOf(end)[0]];
    if (!output || !start || !end || !a || !z || isNumber(output) !== isNumber(input)) return undefined;
    return { output, start, end, a, z };
  }

  lengthOf(from: JavaObject, input: JavaObject): number {
    const ends = this.endsOf(from, input);
    return ends ? Math.abs(ends.a.x - ends.z.x) + Math.abs(ends.a.y - ends.z.y) : 0;
  }

  join(from: JavaObject, input: JavaObject, ways: Ways): boolean {
    const ends = this.endsOf(from, input);
    const lines = this.examples.filter((f) => f.name === 'FixedElbowConnection');
    const plain = lines.find((l) => !isCut(l));
    const pieces = lines.filter(isCut);
    if (!ends || !plain) return false;
    this.cut(input);
    const { output, start, end, a, z } = ends;
    const way = ways.find(a, z, output);
    if (way || pieces.length !== 2) {
      const line = this.adopt(plain);
      put(objectOf(line.get('fStart')), 'fOwner', start);
      put(objectOf(line.get('fEnd')), 'fOwner', end);
      const points = way ?? ways.find(a, z, output, true) ?? elbow(a, z);
      ways.line(points, output);
      this.lay(line, points);
      this.figures.push(line);
    } else {
      const [first, second] = this.adoptAll(pieces);
      const [enter, leave] = [objectOf(at(first, 'fEnd', 'fOwner')), objectOf(at(second, 'fStart', 'fOwner'))];
      if (!first || !second || !enter || !leave) return false;
      put(objectOf(first.get('fStart')), 'fOwner', start);
      put(objectOf(second.get('fEnd')), 'fOwner', end);
      const [there, here] = [ways.arrow(a, true, output), ways.arrow(z, false, output)];
      this.lay(first, there.way);
      this.lay(second, here.way);
      const [x, y] = [there.at.x, there.at.y];
      shape(enter, [x, x + 10, x + 15, x + 10, x], [y - 5, y - 5, y, y + 5, y + 5]);
      const left = here.at.x - 15;
      const row = here.at.y;
      shape(leave, [left, left + 15, left + 15, left, left + 5], [row - 5, row - 5, row + 5, row + 5, row]);
      const titleAt = (block: JavaObject | undefined): string =>
        String(figuresOf(this.figureOf(block), 'BlockTextFigure')[0]?.get('fWholeText') ?? '');
      const target = titleAt(objectOf(input.get('fOwner'))).split(' ')[0];
      words(objectOf(enter.get('fCCTextFigure')), `${target}/${input.get('fConnectorName') || '1'}`);
      words(objectOf(leave.get('fCCTextFigure')), titleAt(from));
      this.figures.push(enter, leave, first, second);
    }
    // an output that never had a line has no list for them
    if (!output.get('fNextConnectors'))
      put(output, 'fNextConnectors', vectorLike(objectOf(this.diagram.get('fBlockVector'))) ?? null);
    const next = objectOf(output.get('fNextConnectors'));
    if (!fill(next, [...elementsOf(next), input])) return false;
    put(input, 'fPreviousConnector', output);
    return true;
  }

  private lay(line: JavaObject, points: readonly Point[]): void {
    const [dot] = listOf(line.get('fPoints'));
    if (!dot) return;
    fill(
      objectOf(line.get('fPoints')),
      points.map((p) => {
        const made = dot.copy();
        made.set('x', Math.round(p.x));
        made.set('y', Math.round(p.y));
        return made;
      }),
    );
  }
}

/** When there is no better way: below the blocks */
export const elbow = (a: Point, z: Point): Point[] => {
  if (z.x > a.x) {
    const x = Math.round((a.x + z.x) / 2);
    return [a, { x, y: a.y }, { x, y: z.y }, z];
  }
  const [right, left, y] = [a.x + 8, z.x - 8, Math.max(a.y, z.y) + 60];
  return [a, { x: right, y: a.y }, { x: right, y }, { x: left, y }, { x: left, y: z.y }, z];
};
