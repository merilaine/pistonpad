import type { Lang } from '../i18n/lang.ts';
import { BLOCK_GROUPS, type BlockDef } from './kit.ts';
import { BLOCK_DEFS, BLOCK_TYPES, type BlockType } from './list.ts';

/* Blocks of the program of a logic module: the way into this folder for the rest of the program */

export { BLOCK_GROUPS, type BlockDef, type BlockGroup, type LogoFields } from './kit.ts';
export { BLOCK_TYPES, type BlockType } from './list.ts';
export { PARAM_IDS, type ParamDef, type ParamId, type PinDef } from './settings.ts';
export type { BlockInput, BlockWork, Fault } from './work.ts';

export const blockDef = (type: BlockType): BlockDef => BLOCK_DEFS[type];

/** Every block of the library, group by group. OTHER stands for a block of a foreign file and is not in it */
export const BLOCKS: readonly BlockDef[] = BLOCK_GROUPS.flatMap((g) =>
  BLOCK_TYPES.map(blockDef).filter((b) => b.group === g.id && b.type !== 'OTHER'),
);

const plain = (s: string): string => s.replaceAll('\u00AD', '').toLowerCase();
/** The search knows the code and the full names in every language */
export const matchesBlock = (def: BlockDef, words: string): boolean => {
  const q = plain(words.trim());
  return !q || [def.code, def.type, ...Object.values(def.names)].some((n) => plain(n).includes(q));
};

export const blockName = (def: BlockDef, lang: Lang): string => def.names[lang].replaceAll('\u00AD', '');
