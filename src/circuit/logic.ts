import type { Draft } from 'immer';
import { type BlockDef, type BlockType, blockDef, type ParamId, type PinDef } from '../catalog/blocks.ts';
import { fieldOfLetter, isModule, LETTERS, rangeOf, sizeOf, type TerminalField } from '../catalog/module.ts';
import { type Box, type Point, round } from '../geometry.ts';
import { followPorts, newId } from './edit.ts';
import { endPlace, isPortEnd, portsOf } from './parts.ts';
import { sheetOf } from './sheet.ts';
import type { Circuit, LineEnd, LogicBlock, LogicProgram, LogicWire, PlacedPart } from './types.ts';

/* The program of a logic module: places of the blocks, their numbers, and what can be done with them */

/** Step of the grid. All inputs and outputs stand on it */
export const LOGIC_GRID = 5;
const STEP = LOGIC_GRID;
export const BLOCK_W = 3 * STEP;

export const emptyProgram = (): LogicProgram => ({ sheet: sheetOf('A4', true), blocks: [], wires: [] });

export const programOf = (circuit: Pick<Circuit, 'parts'>, part: string): LogicProgram | undefined =>
  circuit.parts.find((p) => p.id === part)?.program;
export const modulesOf = (circuit: Pick<Circuit, 'parts'>): PlacedPart[] =>
  circuit.parts
    .filter((p) => isModule(p.type))
    .toSorted((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));

// ---- settings of a block -----------------------------------------------------------
export const paramOf = (block: Pick<LogicBlock, 'type' | 'params'>, id: ParamId): number =>
  block.params?.[id] ?? blockDef(block.type).params.find((p) => p.id === id)?.usual ?? 0;

/** Inputs of a block: AND can have more of them or less */
export const pinsOf = (block: Pick<LogicBlock, 'type' | 'params'>): readonly PinDef[] => {
  const def = blockDef(block.type);
  return def.params.some((p) => p.id === 'pins') ? def.pins.slice(0, paramOf(block, 'pins')) : def.pins;
};

/** Blocks whose number says which terminal, flag or button they are */
const NUMBERED: Readonly<Partial<Record<BlockType, number>>> = {
  M: 64,
  AM: 64,
  C: 4,
  F: 4,
  S: 8,
  NI: 64,
  NQ: 64,
  NAI: 32,
  NAQ: 16,
};
const NAMELESS: readonly BlockType[] = ['LO', 'HI', 'X'];

export const isTerminal = (type: BlockType): boolean => fieldOfLetter(type) !== undefined;
/** Terminals that the program writes to: every one stands in it only once */
export const isOutput = (type: BlockType): boolean => type === 'Q' || type === 'AQ';
export const isFlag = (type: BlockType): boolean => type === 'M' || type === 'AM';
export const mostOf = (type: BlockType, module: PlacedPart): number => {
  const field = fieldOfLetter(type);
  return field ? sizeOf(module.fields)[field] : (NUMBERED[type] ?? 0);
};

/** "I3", "S1.4", "B7". Constants have no name */
export const nameOfBlock = (block: LogicBlock): string => {
  if (NAMELESS.includes(block.type)) return '';
  if (block.type === 'S') return `S${paramOf(block, 'reg')}.${block.n}`;
  return isTerminal(block.type) || NUMBERED[block.type] ? `${block.type}${block.n}` : `B${block.n}`;
};

/** The same terminal, flag or button: one signal in several places */
export const sameSignal = (a: LogicBlock, b: LogicBlock): boolean =>
  a.type === b.type && nameOfBlock(a) !== '' && nameOfBlock(a) === nameOfBlock(b);

// ---- places ------------------------------------------------------------------------
/** Height in steps of the grid */
const rows = (block: Pick<LogicBlock, 'type' | 'params'>): number => {
  const def = blockDef(block.type);
  if (def.group === 'io' || block.type === 'NOT') return 2;
  return Math.max(def.icon || def.pins.length > 1 ? 4 : 2, pinsOf(block).length + 1);
};

/** The output stands so many steps below the upper edge */
export const outRow = (b: Pick<LogicBlock, 'type' | 'params'>): number => Math.floor(rows(b) / 2);

export const blockBox = (b: LogicBlock): Box => ({ x0: b.x, y0: b.y, x1: b.x + BLOCK_W, y1: b.y + rows(b) * STEP });

export const outPlace = (b: LogicBlock): Point | undefined =>
  blockDef(b.type).out === 'none' ? undefined : { x: b.x + BLOCK_W, y: b.y + outRow(b) * STEP };

/** Where the lines come to: two inputs leave a free place between them, one stands in the middle */
export const pinPlaces = (b: LogicBlock): readonly (PinDef & Point)[] => {
  const pins = pinsOf(b);
  const h = rows(b);
  return pins.map((p, i) => ({
    ...p,
    x: b.x,
    y: b.y + STEP * (pins.length === 1 ? Math.floor(h / 2) : pins.length === 2 && h === 4 ? 1 + 2 * i : 1 + i),
  }));
};
export const pinPlace = (b: LogicBlock, pin: string): Point | undefined => pinPlaces(b).find((p) => p.id === pin);

export const programBox = (program: LogicProgram): Box | undefined => {
  if (program.blocks.length === 0) return undefined;
  const boxes = program.blocks.map(blockBox);
  return {
    x0: Math.min(...boxes.map((b) => b.x0)),
    y0: Math.min(...boxes.map((b) => b.y0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    y1: Math.max(...boxes.map((b) => b.y1)),
  };
};

// ---- changes -----------------------------------------------------------------------
type P = Draft<LogicProgram>;

/** First free number. An output can stand in the program only once, the others can repeat */
export const freeNumber = (program: LogicProgram, type: BlockType, module: PlacedPart): number => {
  const most = mostOf(type, module);
  const hasOwn = most > 0 || isTerminal(type);
  const isOwn = (b: LogicBlock): boolean =>
    hasOwn ? b.type === type : !isTerminal(b.type) && !NUMBERED[b.type] && !NAMELESS.includes(b.type);
  const used = new Set(program.blocks.filter(isOwn).map((b) => b.n));
  for (let n = 1; ; n++) if (!used.has(n)) return hasOwn && n > most ? (isOutput(type) ? 0 : most) : n;
};

/** 0 when the module has no free output any more, or no analog terminals at all */
export const canAdd = (program: LogicProgram, type: BlockType, module: PlacedPart): boolean =>
  !isTerminal(type) || freeNumber(program, type, module) > 0;

export const addBlock = (s: Draft<Circuit>, module: string, type: BlockType, at: Point): string => {
  const part = s.parts.find((p) => p.id === module);
  if (!part) return '';
  part.program ??= emptyProgram() as P;
  const n = NAMELESS.includes(type) ? 0 : freeNumber(part.program as LogicProgram, type, part as PlacedPart);
  if (isTerminal(type) && n === 0) return '';
  const id = newId('b');
  part.program.blocks.push({ id, type, x: at.x, y: at.y, n });
  return id;
};

/** Two lines cannot come to one input: the new one takes the place */
export const addWire = (p: P, from: string, to: string, pin: string): string => {
  p.wires = p.wires.filter((w) => w.to !== to || w.pin !== pin);
  const id = newId('w');
  p.wires.push({ id, from, to, pin });
  return id;
};

export type WireRefusal = 'logicNumber' | 'logicSignal' | 'logicFlagTwice';
/** true when a number comes to this input */
export const takesNumber = (block: Pick<LogicBlock, 'type'>, pin: string): boolean =>
  blockDef(block.type).pins.some((p) => p.id === pin && p.isNumber);
/** true when a number goes out of this block */
export const givesNumber = (block: Pick<LogicBlock, 'type'>): boolean => blockDef(block.type).out === 'number';
/** Why a line cannot be drawn here, or nothing */
export const refusal = (program: LogicProgram, from: string, to: string, pin: string): WireRefusal | undefined => {
  const [a, b] = [from, to].map((id) => program.blocks.find((q) => q.id === id));
  if (!a || !b) return undefined;
  if (givesNumber(a) !== takesNumber(b, pin)) return givesNumber(a) ? 'logicNumber' : 'logicSignal';
  // a flag gets its signal in one place
  const isTaken = program.blocks.some(
    (q) => q.id !== b.id && isFlag(q.type) && sameSignal(q, b) && program.wires.some((w) => w.to === q.id),
  );
  return isFlag(b.type) && isTaken ? 'logicFlagTwice' : undefined;
};

export const removeFromProgram = (p: P, ids: ReadonlySet<string>): void => {
  p.blocks = p.blocks.filter((b) => !ids.has(b.id));
  const left = new Set(p.blocks.map((b) => b.id));
  p.wires = p.wires.filter((w) => !ids.has(w.id) && left.has(w.from) && left.has(w.to));
  dropRefs(p);
};

/** Settings that took their value from a block that is gone have their own number again */
const dropRefs = (p: P): void => {
  for (const b of p.blocks) {
    if (!b.refs) continue;
    const good = Object.entries(b.refs).filter(([param, id]) =>
      canReferTo(p as LogicProgram, b as LogicBlock, param as ParamId, id),
    );
    if (good.length === 0) delete b.refs;
    else b.refs = Object.fromEntries(good);
  }
};

/** Blocks whose value a setting of another block can take */
const REFERRED: readonly BlockType[] = [
  'AMP',
  'MATH',
  'MUX',
  'RAMP',
  'PI',
  'FILTER',
  'MAXMIN',
  'AVG',
  'TRIG',
  'DIFF',
  'CMP',
  'CTUD',
  'I_TO_F',
  'F_TO_I',
  'WATCH',
  'FREQ',
  'HOURS',
  'STOPW',
  // blocks that count a time give it in their own unit
  'TON',
  'TOF',
  'TONOF',
  'TONR',
  'WIPE',
  'TP',
  'STAIR',
  'MULTI',
];
export const canReferTo = (program: LogicProgram, block: LogicBlock, param: ParamId, id: string): boolean => {
  const def = blockDef(block.type).params.find((q) => q.id === param);
  const source = program.blocks.find((q) => q.id === id);
  if (!def || !source || source.id === block.id) return false;
  return def.kind === 'block' ? source.type === 'MATH' : def.canRefer === true && REFERRED.includes(source.type);
};

/** A setting takes its value from another block, or has its own number again */
export const setRef = (p: P, id: string, param: ParamId, source: string | undefined): void => {
  const block = p.blocks.find((b) => b.id === id);
  if (!block) return;
  const { [param]: _, ...rest } = block.refs ?? {};
  if (source) block.refs = { ...rest, [param]: source };
  else if (Object.keys(rest).length > 0) block.refs = rest;
  else delete block.refs;
};

/** Blocks with the lines between them, as copy and paste need them */
export const pieceOf = (p: LogicProgram, ids: ReadonlySet<string>): Pick<LogicProgram, 'blocks' | 'wires'> => ({
  blocks: p.blocks.filter((b) => ids.has(b.id)),
  wires: p.wires.filter((w) => ids.has(w.from) && ids.has(w.to)),
});

export const pastePiece = (
  s: Draft<Circuit>,
  module: string,
  piece: Pick<LogicProgram, 'blocks' | 'wires'>,
  by: Point,
): string[] => {
  const part = s.parts.find((p) => p.id === module);
  if (!part) return [];
  part.program ??= emptyProgram() as P;
  const { program } = part;
  const ids = new Map<string, string>();
  for (const b of piece.blocks) {
    const n = NAMELESS.includes(b.type) ? 0 : freeNumber(program as LogicProgram, b.type, part as PlacedPart);
    if (isTerminal(b.type) && n === 0) continue;
    const id = newId('b');
    ids.set(b.id, id);
    // a copy of I3 or of a button is the same signal, a copy of an output, a flag or a timer is a new one
    const keeps = ['I', 'AI', 'C', 'F', 'S', 'NI', 'NAI'].includes(b.type) && b.n <= mostOf(b.type, part as PlacedPart);
    program.blocks.push({ ...(b as Draft<LogicBlock>), id, n: keeps ? b.n : n, x: b.x + by.x, y: b.y + by.y });
  }
  // a value from a block that comes along is taken from its copy
  for (const b of program.blocks)
    if (b.refs && [...ids.values()].includes(b.id))
      b.refs = Object.fromEntries(Object.entries(b.refs).map(([param, id]) => [param, ids.get(id) ?? id]));
  dropRefs(program);
  for (const w of piece.wires) {
    const [from, to] = [ids.get(w.from), ids.get(w.to)];
    if (from && to) program.wires.push({ id: newId('w'), from, to, pin: w.pin });
  }
  return [...ids.values()];
};

/** Fewer inputs: lines that came to the others go away */
export const setParam = (p: P, id: string, param: ParamId, value: number): void => {
  const block = p.blocks.find((b) => b.id === id);
  if (!block) return;
  block.params = { ...block.params, [param]: value };
  if (param !== 'pins') return;
  const pins = new Set(pinsOf(block as LogicBlock).map((q) => q.id));
  p.wires = p.wires.filter((w) => w.to !== id || pins.has(w.pin));
  if (block.not) block.not = block.not.filter((q) => pins.has(q));
};

/** The highest terminal that cannot be taken away, and what holds it */
export const heldTerminal = (
  circuit: Pick<Circuit, 'lines'>,
  module: PlacedPart,
  field: TerminalField,
): { readonly n: number; readonly by: 'wire' | 'program' } => {
  const letter = LETTERS[field];
  const ofPort = (port: string): number =>
    new RegExp(`^${letter}\\d+$`).test(port) ? Number(port.slice(letter.length)) : 0;
  const wired = Math.max(
    0,
    ...circuit.lines.flatMap((l) => [l.a, l.b]).map((e) => ('part' in e && e.part === module.id ? ofPort(e.port) : 0)),
  );
  const used = Math.max(0, ...(module.program?.blocks ?? []).map((b) => (b.type === letter ? b.n : 0)));
  return wired >= used ? { n: wired, by: 'wire' } : { n: used, by: 'program' };
};

/** Lines that come to a block, by input */
export const wiresTo = (program: LogicProgram, block: string): Map<string, LogicWire> =>
  new Map(program.wires.filter((w) => w.to === block).map((w) => [w.pin, w]));

export const defOf = (block: LogicBlock): BlockDef => blockDef(block.type);

/** Drops lines that lead nowhere: a file can be written by hand */
export const cleanProgram = (p: P): void => {
  const taken = new Set<string>();
  p.wires = p.wires.filter((w) => {
    const [a, b] = [p.blocks.find((q) => q.id === w.from), p.blocks.find((q) => q.id === w.to)];
    const key = `${w.to}/${w.pin}`;
    const isGood =
      a &&
      b &&
      !taken.has(key) &&
      outPlace(a as LogicBlock) !== undefined &&
      pinPlace(b as LogicBlock, w.pin) !== undefined &&
      givesNumber(a) === takesNumber(b, w.pin);
    taken.add(key);
    return isGood === true;
  });
  dropRefs(p);
};

/**
 * Another number of terminals. The first terminal keeps its place on the sheet, the wires follow the others.
 * Terminals with a wire, or used in the program, cannot be taken away.
 */
export const resizeModule = (s: Draft<Circuit>, id: string, field: TerminalField, value: number): void => {
  const part = s.parts.find((p) => p.id === id);
  if (!part) return;
  const [least, most] = rangeOf(field);
  const held = heldTerminal(s as Circuit, part as PlacedPart, field).n;
  const before = new Map(portsOf(part as PlacedPart).map((p) => [p.id, { x: p.x, y: p.y }]));
  part.fields[field] = Math.max(least, held, Math.min(most, Math.round(value)));
  const [was, now] = [before.get('+'), portsOf(part as PlacedPart).find((p) => p.id === '+')];
  if (!was || !now) return;
  part.x = round(part.x + was.x - now.x);
  part.y = round(part.y + was.y - now.y);
  followPorts(s, (end: LineEnd) =>
    isPortEnd(end) && end.part === id ? before.get(end.port) : endPlace(s as Circuit, end)?.at,
  );
};
