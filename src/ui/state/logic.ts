import type { Draft } from 'immer';
import { create } from 'zustand';
import { BLOCK_TYPES, type BlockType } from '../../catalog/blocks.ts';
import { fieldOfLetter, LETTERS, rangeOf, sizeOf } from '../../catalog/module.ts';
import {
  addBlock,
  addWire,
  blockBox,
  canAdd,
  emptyProgram,
  LOGIC_GRID,
  pastePiece,
  pieceOf,
  refusal,
  removeFromProgram,
  resizeModule,
} from '../../circuit/logic.ts';
import type { LogicProgram } from '../../circuit/types.ts';
import { type Point, snap } from '../../geometry.ts';
import { change, programModule, say, useEditor } from './editor.ts';

/* The program of a logic module on the screen: what is chosen in it, and the commands for it */

type Piece = Pick<LogicProgram, 'blocks' | 'wires'>;

interface LogicState {
  /** Ids of blocks and lines */
  readonly chosen: readonly string[];
  /** Block from the library that follows the mouse */
  readonly placing: BlockType | null;
  readonly clip: Piece | null;
  /** The module whose program stands beside the running sheet */
  readonly shown: string;
  /** The block whose settings stand beside the running sheet */
  readonly picked: { readonly module: string; readonly block: string } | null;
}
export const useLogic = create<LogicState>()(() => ({
  chosen: [],
  placing: null,
  clip: null,
  shown: '',
  picked: null,
}));

const set = useLogic.setState;
const get = useLogic.getState;
const EMPTY = emptyProgram();

export const currentProgram = (): LogicProgram => programModule()?.program ?? EMPTY;
/** For components: the program on the screen, or the one of the block that was clicked while it runs */
export const useProgram = (): LogicProgram => {
  const picked = useLogic((s) => s.picked?.module);
  return useEditor((s) => (programModule(s) ?? s.circuit.parts.find((p) => p.id === picked))?.program) ?? EMPTY;
};

export const choose = (chosen: readonly string[]): void => set({ chosen });
export const placeBlock = (placing: BlockType | null): void => set({ placing, ...(placing ? { chosen: [] } : {}) });

/** Blocks stand in the same list of favourites as the parts, with this in front */
const FAVOURITE = 'block:';
export const favouriteOf = (type: BlockType): string => `${FAVOURITE}${type}`;
export const blockOfFavourite = (id: string): BlockType | undefined =>
  id.startsWith(FAVOURITE) ? BLOCK_TYPES.find((t) => favouriteOf(t) === id) : undefined;

/** Changes the program on the screen as one step of undo */
export const changeProgram = (recipe: (program: Draft<LogicProgram>) => void, tag = ''): void => {
  const id = programModule()?.id ?? get().picked?.module;
  change((s) => {
    const part = s.parts.find((p) => p.id === id);
    if (!part) return;
    part.program ??= emptyProgram() as Draft<LogicProgram>;
    recipe(part.program);
  }, tag);
};

/** Middle of a new block to its corner on the grid */
export const cornerAt = (type: BlockType, p: Point): Point => {
  const box = blockBox({ id: '', type, x: 0, y: 0, n: 1 });
  const at = (middle: number, size: number): number => Math.max(0, snap(middle - size / 2, LOGIC_GRID));
  return { x: at(p.x, box.x1), y: at(p.y, box.y1) };
};

export const putBlock = (type: BlockType, p: Point): void => {
  const module = programModule();
  if (!module) return;
  let id = '';
  // a module without analog terminals gets one as soon as a block for it comes
  const field = type === 'AI' || type === 'AQ' ? fieldOfLetter(type) : undefined;
  const isFull = !canAdd(module.program ?? EMPTY, type, module);
  const size = field ? sizeOf(module.fields)[field] : 0;
  const hasRoom = field !== undefined && size < rangeOf(field)[1];
  if (isFull && !hasRoom) return say('logicNoOutput', module.name);
  change((s) => {
    if (isFull && field) resizeModule(s, module.id, field, size + 1);
    id = addBlock(s, module.id, type, cornerAt(type, p));
  });
  choose([id]);
  if (isFull && field) say('logicNewTerminal', module.name, `${LETTERS[field]}${size + 1}`);
};

export const joinBlocks = (from: string, to: string, pin: string): void => {
  const reason = refusal(currentProgram(), from, to, pin);
  if (reason) return say(reason);
  changeProgram((p) => {
    addWire(p, from, to, pin);
  });
};

/** What is chosen and still there: "undo" can take blocks away */
const alive = (): string[] => {
  const p = currentProgram();
  const ids = new Set([...p.blocks, ...p.wires].map((i) => i.id));
  return get().chosen.filter((id) => ids.has(id));
};

export const removeChosen = (): void => {
  const ids = new Set(alive());
  if (ids.size === 0) return say('selectFirst');
  changeProgram((p) => removeFromProgram(p, ids));
  choose([]);
};

export const chooseAll = (): void => choose(currentProgram().blocks.map((b) => b.id));

export const nudgeChosen = (dx: number, dy: number): void => {
  const ids = new Set(alive());
  changeProgram(
    (p) => {
      for (const b of p.blocks)
        if (ids.has(b.id)) [b.x, b.y] = [Math.max(0, b.x + dx * LOGIC_GRID), Math.max(0, b.y + dy * LOGIC_GRID)];
    },
    `logicNudge${[...ids].join()}`,
  );
};

export const copyChosen = (): boolean => {
  const piece = pieceOf(currentProgram(), new Set(alive()));
  if (piece.blocks.length === 0) {
    say('selectFirst');
    return false;
  }
  set({ clip: piece });
  say('copied', piece.blocks.length);
  return true;
};

const paste = (piece: Piece): void => {
  const module = programModule();
  if (!module) return;
  // under the first ones, where nothing stands yet
  const rows = new Set((module.program ?? EMPTY).blocks.map((b) => `${b.x}/${b.y}`));
  let by = 2 * LOGIC_GRID;
  while (piece.blocks.some((b) => rows.has(`${b.x + by}/${b.y + by}`))) by += LOGIC_GRID;
  let ids: string[] = [];
  change((s) => {
    ids = pastePiece(s, module.id, piece, { x: by, y: by });
  });
  if (ids.length < piece.blocks.length) say('logicNoOutput', module.name);
  choose(ids);
};

export const pasteBlocks = (): void => {
  const { clip } = get();
  if (clip) paste(clip);
  else say('clipboardEmpty');
};
export const doubleChosen = (): void => {
  const piece = pieceOf(currentProgram(), new Set(alive()));
  if (piece.blocks.length > 0) paste(piece);
  else say('selectFirst');
};

// another page: nothing of the old one stays chosen
useEditor.subscribe((now, before) => {
  if (now.page !== before.page || now.fileId !== before.fileId) set({ chosen: [], placing: null });
});
