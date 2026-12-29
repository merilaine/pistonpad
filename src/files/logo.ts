import { type BlockType, blockDef } from '../catalog/blocks.ts';
import { MOST_ANALOG, MOST_TERMINALS } from '../catalog/module.ts';
import { COMMENT_MAX } from '../circuit/comments.ts';
import { ladderSize, shapeOf } from '../circuit/ladder.ts';
import { cleanProgram, nameOfBlock } from '../circuit/logic.ts';
import { paperFor, placeBlocks } from '../circuit/logicPlace.ts';
import { type InputKind, standFor, type TerminalInfo } from '../circuit/stand.ts';
import type { Circuit, LogicBlock, LogicProgram, LogicWire } from '../circuit/types.ts';
import type { Lang } from '../i18n/lang.ts';
import { allObjects, isJavaStream, type JavaObject, type JavaValue, readJavaStream } from './javaStream.ts';
import { at, numberOf, objectOf, tableOf, wordsOf } from './javaValues.ts';
import { FOREIGN_NAMES, LOGO_CLASSES, type LogoClass } from './logoBlocks.ts';
import { ladderFrom } from './logoLadder.ts';
import { type Cell, type Net, netOf, type Place } from './logoNet.ts';
import { messageOf, parametersOf, settingsOf, within } from './logoSettings.ts';

/*
 * Opens a program that was saved in LOGO!Soft Comfort (.lsc). The file is a Java stream with all blocks as objects.
 * Programs for LOGO! 8.3 and newer are encrypted by LOGO!Soft Comfort, they are only recognised here.
 */

export type LogoProblem = 'locked' | 'broken' | 'empty';

/** What came over from the file, for the user to compare */
export interface LogoReport {
  readonly blocks: number;
  readonly wires: number;
  readonly inputs: number;
  readonly outputs: number;
  /** "B12, weekly timer": not counted */
  readonly foreign: readonly string[];
  /** Blocks whose settings could not be read, or only some of them */
  readonly unread: readonly string[];
  /** Blocks that keep their state without voltage in LOGO!, but not here */
  readonly kept: readonly string[];
  /** Own blocks of the user that were opened into the blocks inside them */
  readonly opened: readonly string[];
  /** It was a ladder diagram, here it is made of blocks */
  readonly isLadder: boolean;
  /** Lines that could not be drawn */
  readonly lost: number;
}

export type LogoResult =
  | { readonly ok: true; readonly circuit: Circuit; readonly report: LogoReport }
  | { readonly ok: false; readonly problem: LogoProblem };

/** The head of an open program is 16 bytes long, that of an encrypted one is longer */
const isLocked = (bytes: Uint8Array): boolean => bytes[4] === 0x77 && bytes[5] !== 0x10;

/** One dot of LOGO!Soft Comfort in millimetres */
const SCALE = { x: 0.5, y: 0.6 };
/** Rungs of a ladder diagram stand far from each other */
const LADDER_SCALE = { x: 0.5, y: 0.32 };
/** Its output stands so far below the upper edge of a block */
const OUT_DOWN = 15;
const MOST_BLOCKS = 1000;

const plainPin = (name: string): string => name.replace(/\W/g, '').toLowerCase();
/** The input of our block that has the name from the file */
const pinFor = (type: BlockType, name: string): string | undefined =>
  blockDef(type).pins.find((p) => plainPin(p.id) === plainPin(name))?.id;

export interface Made {
  readonly block: LogicBlock;
  readonly isUnsure: boolean;
  readonly isKept: boolean;
}

export const readLogo = (bytes: Uint8Array, name: string, lang: Lang): LogoResult => {
  if (!isJavaStream(bytes)) return { ok: false, problem: 'broken' };
  if (isLocked(bytes)) return { ok: false, problem: 'locked' };
  try {
    const read = programFrom(readJavaStream(bytes), lang);
    return typeof read === 'string' ? { ok: false, problem: read } : { ok: true, ...circuitOf(read, name, lang) };
  } catch {
    // the file ends too early, or it is made of other things than a program
    return { ok: false, problem: 'broken' };
  }
};

/** Blocks with a number of their own, B1, B2…: each number only once */
const numbersFor = (cells: readonly Cell[]): Map<Cell, number> => {
  const out = new Map<Cell, number>();
  const taken = new Set<number>();
  const counted = cells.filter((c) => isCounted(classOf(c).type));
  for (const c of counted) {
    const n = numberOf(c.source?.get('fBlockNumber'));
    if (n === undefined || n < 1 || taken.has(n)) continue;
    taken.add(n);
    out.set(c, n);
  }
  let next = 1;
  for (const c of counted) {
    if (out.has(c)) continue;
    while (taken.has(next)) next++;
    taken.add(next);
    out.set(c, next);
  }
  return out;
};
const classOf = (c: Cell): LogoClass => LOGO_CLASSES[c.name] ?? { type: 'OTHER' };
const isCounted = (type: BlockType): boolean => /^B\d/.test(nameOfBlock({ id: '', type, n: 1, x: 0, y: 0 }));

/** A program as it came out of the file, and what its blocks were there */
export interface LogoProgram {
  readonly program: LogicProgram;
  readonly made: readonly Made[];
  /** The object of a block in the file. AND and OR made of contacts have none */
  readonly sources: ReadonlyMap<string, JavaObject>;
  /** The symbols and lines of the drawing */
  readonly figures: readonly JavaObject[];
  readonly drawing: JavaObject | undefined;
  readonly names: ReadonlyMap<string, string>;
  readonly comments: ReadonlyMap<string, string>;
  readonly net: Net;
  readonly lost: number;
}

export const programFrom = (stream: readonly JavaValue[], lang: Lang): LogoProgram | LogoProblem => {
  let diagram: JavaObject | undefined;
  let drawing: JavaObject | undefined;
  const places = new Map<JavaObject, Place>();
  const figures: JavaObject[] = [];
  for (const o of allObjects(stream)) {
    if (/^WiringDiagram(Kop)?$/i.test(o.name)) diagram = o;
    else if (/^LogoDrawing(Kop)?$/i.test(o.name)) drawing = o;
    if (o.name === 'BlockFigure' || (o.fields.has('fStart') && o.fields.has('fPoints'))) figures.push(o);
    const [block, box] = [objectOf(o.get('fBlock')), objectOf(o.get('fDisplayBox'))];
    const [x, y] = [numberOf(box?.get('x')), numberOf(box?.get('y'))];
    if (block && x !== undefined && y !== undefined) places.set(block, { x, y });
  }
  // a ladder diagram made out of a block diagram has the old one inside as well: the last object is what is on the screen
  const shown = objectOf(stream.at(-1));
  if (/^LogoDrawing(Kop)?$/i.test(shown?.name ?? '')) {
    drawing = shown;
    diagram = objectOf(shown?.get('fWiringDiagram')) ?? diagram;
  }
  if (!diagram) return 'broken';
  const net = netOf(diagram, /Kop$/i.test(diagram.name), places);
  const { cells } = net;
  if (cells.length === 0 || cells.length > MOST_BLOCKS) return 'empty';

  const ids = new Map(cells.map((c, i) => [c, `b${i + 1}`]));
  const signalKey = (o: JavaObject): string => `${o.name}/${numberOf(o.get('fBlockNumber')) ?? ''}`;
  const bySource = new Map(
    cells.flatMap((c) => (c.source ? [[c.source, ids.get(c) ?? '']] : []) as [JavaObject, string][]),
  );
  const byKey = new Map(
    cells.flatMap((c) => (c.source ? [[signalKey(c.source), ids.get(c) ?? '']] : []) as [string, string][]),
  );
  /** In a ladder diagram one input can stand there as several objects */
  const idOf = (o: JavaObject): string | undefined =>
    bySource.get(o) ??
    (net.isLadder ? byKey.get(signalKey(objectOf(o.get('fReferencedOutputBlock')) ?? o)) : undefined);
  const numbers = numbersFor(cells);

  const words = (manager: string, read: (v: JavaValue) => string): Map<string, string> =>
    new Map([...tableOf(at(drawing, manager, 'fHashtable'))].map(([key, v]) => [key, read(v)]));
  const comments = words('fCommentManager', (v) => wordsOf(objectOf(v)?.get('fText')));
  const names = words('fInputNamesManager', wordsOf);

  let { lost } = net;
  const wires: LogicWire[] = [];
  const lowest = Math.max(0, ...cells.map((c) => c.at?.y ?? 0)) + 80;
  let unplaced = 0;
  const named = new Set<string>();

  const made = cells.map((cell): Made => {
    const { source, lines } = cell;
    const id = ids.get(cell) ?? '';
    const known = classOf(cell);
    const { type } = known;
    const settings = parametersOf(source);
    const not: string[] = [];
    let used = 0;
    for (const [i, line] of lines.entries()) {
      const pin = pinFor(type, type === 'OTHER' ? String(i + 1) : line.pin);
      const start = line.from && ids.get(line.from);
      if (start && !pin) lost++;
      if (!pin) continue;
      if (start) wires.push({ id: `w${wires.length + 1}`, from: start, to: id, pin });
      if (line.not) not.push(pin);
      if (start || line.not) used = Math.max(used, i + 1);
    }
    const { params, units, refs, isUnsure } = settingsOf(known, settings, idOf);
    if (blockDef(type).params.some((p) => p.id === 'pins'))
      params.pins = within(type, 'pins', type === 'OTHER' ? lines.length : used);
    if (type === 'TOGGLE') params.way = settings.some((s) => s.get('fPreference') === 'SR') ? 1 : 0;
    if (type === 'TEXT') params.ack = settings.some((s) => s.get('fReceipt') === true) ? 1 : 0;

    const isNameless = /^(HI|LO|X)$/.test(type);
    const count = numbers.get(cell) ?? numberOf(source?.get('fBlockNumber')) ?? 1;
    // S1.1 to S4.8 are counted through from 1 to 32
    if (type === 'S') params.reg = Math.floor((count - 1) / 8) + 1;
    const n = isNameless ? 0 : type === 'S' ? ((count - 1) % 8) + 1 : count;
    const key = isNameless ? '' : nameOfBlock({ id, type, n, x: 0, y: 0, params });
    // what a timer is called in the ladder diagram: T1, SF2
    const before =
      net.isLadder && source && isCounted(type)
        ? `${wordsOf(source.get('fBlockNumberPrefix'))}${numberOf(source.get('fBlockNumber')) ?? ''}`
        : '';
    const own = wordsOf(source?.get('fUserDefinedName'));
    const text = type === 'TEXT' ? messageOf(settings.find((s) => s.fields.has('fMessageRTFs'))) : '';
    const note = type === 'OTHER' ? own || FOREIGN_NAMES[cell.name]?.[lang] || cell.name : own;
    // the first block of an own block says what it was
    const inside = cell.own && !named.has(cell.own) ? `UDF ${cell.own}` : '';
    if (cell.own) named.add(cell.own);
    const remark = comments.get(before || key) || names.get(before || key) || inside;
    const place = cell.at ?? { x: 60 * ++unplaced, y: lowest };
    return {
      block: {
        id,
        type,
        n: Math.min(9999, Math.max(0, n)),
        x: place.x,
        y: place.y + OUT_DOWN,
        ...(note ? { note: note.slice(0, 120) } : {}),
        ...(text ? { text } : {}),
        ...(remark ? { comment: { text: remark.slice(0, COMMENT_MAX) } } : {}),
        ...(Object.keys(params).length > 0 ? { params } : {}),
        ...(Object.keys(units).length > 0 ? { units } : {}),
        ...(Object.keys(refs).length > 0 ? { refs } : {}),
        ...(not.length > 0 ? { not } : {}),
      },
      isUnsure,
      isKept: settings.some((s) => at(s, 'fRemanence', 'fRemanence') === true),
    };
  });

  const placed = placeBlocks(
    made.map((m) => m.block),
    net.isLadder ? LADDER_SCALE : SCALE,
  );
  let program: LogicProgram = { sheet: placed.sheet, blocks: placed.blocks, wires };
  const before = wires.length;
  cleanProgram(program as Parameters<typeof cleanProgram>[0]);
  lost += before - program.wires.length;
  const drawn = net.isLadder && ladderFrom(net.rungs, figures, (cell) => ids.get(cell));
  if (drawn) {
    const ladder = { of: shapeOf(program), ...drawn };
    const size = ladderSize(ladder);
    const { sheet } = program;
    // both pictures of the program have room on one sheet
    const fits = sheet.widthMm >= size.widthMm && sheet.heightMm >= size.heightMm;
    program = {
      ...program,
      ladder,
      sheet: fits
        ? sheet
        : paperFor(Math.max(sheet.widthMm, size.widthMm), Math.max(sheet.heightMm, size.heightMm), 'A3'),
    };
  }
  const sources = new Map(cells.flatMap((c) => (c.source ? [[ids.get(c) ?? '', c.source] as const] : [])));
  return { program, made, sources, figures, drawing, names, comments, net, lost };
};

const circuitOf = (
  { program, made, sources, names, comments, net, lost }: LogoProgram,
  name: string,
  lang: Lang,
): { circuit: Circuit; report: LogoReport } => {
  const label = (b: LogicBlock): string =>
    [nameOfBlock(b), b.type === 'OTHER' ? b.note : blockDef(b.type).code].join(', ');
  const some = (which: (m: Made) => boolean): string[] => made.filter(which).map((m) => label(m.block));
  const infoOf = (type: 'I' | 'Q' | 'AI' | 'AQ'): TerminalInfo[] =>
    [...new Set(program.blocks.filter((b) => b.type === type).map((b) => b.n))]
      .filter((n) => n >= 1 && n <= (type.startsWith('A') ? MOST_ANALOG : MOST_TERMINALS))
      .toSorted((a, b) => a - b)
      .map((n) => ({
        n,
        label: (names.get(`${type}${n}`) || comments.get(`${type}${n}`) || '').split('\n')[0]?.trim() ?? '',
        kind: kindOf(
          [...sources.values()].find((s) => LOGO_CLASSES[s.name]?.type === type && s.get('fBlockNumber') === n),
        ),
      }));
  const terminals = { I: infoOf('I'), Q: infoOf('Q'), AI: infoOf('AI'), AQ: infoOf('AQ') };
  return {
    circuit: standFor(name, program, terminals, lang),
    report: {
      blocks: program.blocks.length,
      wires: program.wires.length,
      inputs: terminals.I.length + terminals.AI.length,
      outputs: terminals.Q.length + terminals.AQ.length,
      foreign: some((m) => m.block.type === 'OTHER'),
      unread: some((m) => m.isUnsure),
      kept: some((m) => m.isKept),
      opened: net.opened,
      isLadder: net.isLadder,
      lost,
    },
  };
};

/** How the user pressed this input in the simulation of LOGO!Soft Comfort */
const kindOf = (input: JavaObject | undefined): InputKind => {
  const mode = numberOf(at(input, 'fSimulationParameter', 'fSwitchMode'));
  return mode === 1 || mode === 2 ? 'button' : mode === 8 ? 'break' : 'switch';
};
