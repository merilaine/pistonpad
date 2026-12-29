import type { BlockType } from '../catalog/blocks.ts';
import { nameOfBlock, paramOf } from '../circuit/logic.ts';
import type { LogicBlock } from '../circuit/types.ts';
import { LOGO_CLASSES } from './logoBlocks.ts';

/* Kinds, numbers and names of the blocks as they are in a file of LOGO!Soft Comfort */

export interface Kind {
  /** Row in the table of numbers, and how many there are in LOGO! 8.2 */
  readonly row: number;
  readonly most: number;
}

export const COUNTED: Kind = { row: 0, most: 400 };

export const TERMINALS: Readonly<Partial<Record<BlockType, Kind>>> = {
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
export const FOREIGN: readonly BlockType[] = ['NI', 'NQ', 'NAI', 'NAQ', 'OTHER'];

export const KEEPS_ADDRESS: readonly BlockType[] = ['NI', 'NAI'];

export const KEYS = ['▲', '▼', '◀', '▶'];

/** The class of a new block: the first one for its type */
export const CLASS_OF = new Map(
  Object.entries(LOGO_CLASSES)
    .toReversed()
    .map(([name, c]) => [c.type, name]),
);

export const isNameless = (type: BlockType): boolean => type === 'HI' || type === 'LO';

/** An open output has a number there, but none here */
export const nameIn = (b: LogicBlock): string => (b.type === 'X' ? `X${b.n}` : nameOfBlock(b));

export const kindOf = (b: LogicBlock): Kind => TERMINALS[b.type] ?? COUNTED;

/** S2.3 is the bit 11 of all shift registers */
export const numberIn = (b: LogicBlock): number => (b.type === 'S' ? (paramOf(b, 'reg') - 1) * 8 + b.n : b.n);

export const plain = (name: string): string => name.replace(/\W/g, '').toLowerCase();

/** What stands above a block: B007 Pump, I3, C1▲ */
export const titleOf = (b: LogicBlock): string => {
  if (b.type === 'HI') return 'High';
  if (b.type === 'LO') return 'Low';
  const name = nameIn(b);
  const own = /^B\d/.test(name) ? `B${String(b.n).padStart(3, '0')}` : name + (b.type === 'C' ? KEYS[b.n - 1] : '');
  return [own, b.note ?? ''].join(' ').trim();
};
