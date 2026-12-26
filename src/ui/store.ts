import { type Draft, produce } from 'immer';
import { create } from 'zustand';
import { keepScheme, type SavedScheme } from '../files/store.ts';
import { GRID_MM } from '../geometry.ts';
import type { MessageKey } from '../i18n/index.ts';
import { type Clip, copyItems, deleteItems, mirrorItems, moveItems, pasteItems, rotateItems } from '../scheme/ops.ts';
import { emptyScheme } from '../scheme/scheme.ts';
import type { Domain, Scheme } from '../scheme/types.ts';
import { usePrefs } from './prefs.ts';

export type Screen = 'start' | 'editor' | 'guide' | 'parts';
export type Tool = 'select' | 'tube' | 'wire' | 'text' | 'rect' | 'ellipse';
export type Dialog = 'settings' | 'stamp' | 'pdf' | 'hotkeys' | 'about' | null;

export interface Notice {
  readonly key: MessageKey;
  readonly values: readonly (string | number)[];
  readonly at: number;
}

export interface View {
  /** Pixels in one millimetre */
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** 100 % shows the sheet in its real size on an ordinary screen */
export const REAL_SCALE = 96 / 25.4;
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
const HISTORY = 200;

interface EditorState {
  readonly screen: Screen;
  readonly back: Screen;
  readonly fileId: string;
  readonly scheme: Scheme;
  readonly past: readonly Scheme[];
  readonly future: readonly Scheme[];
  /** Changes with the same tag one after another are one step of undo */
  readonly tag: string;
  readonly selection: readonly string[];
  readonly tool: Tool;
  readonly editing: boolean;
  readonly dialog: Dialog;
  /** Part whose valve window is open */
  readonly valveOf: string | null;
  /** Part from the library that follows the mouse */
  readonly placing: string | null;
  readonly view: View;
  /** The view has to be fitted to the sheet when the size of the screen is known */
  readonly fit: number;
  readonly notice: Notice | null;
  readonly clip: Clip | null;
  readonly storage: boolean;
}

export const useEditor = create<EditorState>()(() => ({
  screen: 'start',
  back: 'start',
  fileId: '',
  scheme: emptyScheme('pneumatic', '', 'en'),
  past: [],
  future: [],
  tag: '',
  selection: [],
  tool: 'select',
  editing: true,
  dialog: null,
  valveOf: null,
  placing: null,
  view: { scale: REAL_SCALE, x: 0, y: 0 },
  fit: 0,
  notice: null,
  clip: null,
  storage: true,
}));

const set = useEditor.setState;
const get = useEditor.getState;

export const say = (key: MessageKey, ...values: readonly (string | number)[]): void =>
  set({ notice: { key, values, at: Date.now() } });

/** Runs a change of the scheme and puts the old scheme into the history. A recipe that returns false changes nothing */
// biome-ignore lint/suspicious/noConfusingVoidType: most recipes return nothing
export const change = (recipe: (scheme: Draft<Scheme>) => boolean | void, tag = ''): void => {
  const { scheme, past, tag: lastTag } = get();
  let ok = true;
  const next = produce(scheme, (d) => {
    ok = recipe(d) !== false;
  });
  if (next === scheme || !ok) return;
  const joined = tag !== '' && tag === lastTag;
  set({ scheme: next, past: joined ? past : [...past, scheme].slice(-HISTORY), future: [], tag });
};

/** Shows a change while the mouse is still down, without a step in the history */
export const preview = (from: Scheme, recipe: (scheme: Draft<Scheme>) => void): void =>
  set({
    scheme: produce(from, (d) => {
      recipe(d);
    }),
  });

/** Finishes a series of previews as one step of undo */
export const settle = (from: Scheme): void => {
  const { scheme, past } = get();
  if (scheme !== from) set({ past: [...past, from].slice(-HISTORY), future: [], tag: '' });
};

const keepSelection = (scheme: Scheme, selection: readonly string[]): string[] => {
  const ids = new Set([...scheme.parts, ...scheme.lines, ...scheme.figures, ...scheme.nodes].map((i) => i.id));
  return selection.filter((id) => ids.has(id));
};

export const undo = (): void => {
  const { past, future, scheme, selection } = get();
  const last = past[past.length - 1];
  if (!last) return say('nothingToUndo');
  set({
    scheme: last,
    past: past.slice(0, -1),
    future: [scheme, ...future],
    tag: '',
    selection: keepSelection(last, selection),
  });
};

export const redo = (): void => {
  const { past, future, scheme, selection } = get();
  const [next, ...rest] = future;
  if (!next) return say('nothingToRedo');
  set({ scheme: next, past: [...past, scheme], future: rest, tag: '', selection: keepSelection(next, selection) });
};

export const select = (ids: readonly string[]): void => set({ selection: ids });
export const setTool = (tool: Tool): void =>
  set({ tool, placing: null, ...(tool === 'select' ? {} : { selection: [] }) });
export const setDialog = (dialog: Dialog): void => set({ dialog });
export const setView = (view: View): void => set({ view });
export const requestFit = (): void => set((s) => ({ fit: s.fit + 1 }));

export const setEditing = (editing: boolean): void =>
  set((s) => ({ editing, placing: null, tool: 'select', fit: s.fit + 1, ...(editing ? {} : { selection: [] }) }));

const chosen = (): ReadonlySet<string> | null => {
  const { selection } = get();
  if (selection.length === 0) {
    say('selectFirst');
    return null;
  }
  return new Set(selection);
};

export const rotateSelection = (): void => {
  const ids = chosen();
  if (ids) change((s) => rotateItems(s, ids));
};

export const mirrorSelection = (): void => {
  const ids = chosen();
  if (ids) change((s) => mirrorItems(s, ids));
};

export const removeSelection = (): void => {
  const ids = chosen();
  if (!ids) return;
  change((s) => deleteItems(s, ids));
  set({ selection: [] });
};

export const nudge = (dx: number, dy: number): void => {
  const ids = chosen();
  if (ids) change((s) => moveItems(s, ids, dx * GRID_MM, dy * GRID_MM), `nudge${[...ids].join()}`);
};

export const copySelection = (): boolean => {
  const ids = chosen();
  if (!ids) return false;
  set({ clip: copyItems(get().scheme, ids) });
  return true;
};

const put = (clip: Clip, step: number): void => {
  let ids: string[] = [];
  change((s) => {
    ids = pasteItems(s, clip, step, step);
  });
  set({ selection: ids, tool: 'select' });
};

export const pasteClip = (): void => {
  const { clip, scheme } = get();
  if (!clip) return say('clipboardEmpty');
  // air parts do not go to a hydraulic scheme and the other way round
  const foreign = scheme.domain === 'pneumatic' ? 'oil.' : 'air.';
  if (clip.parts.some((p) => p.type.startsWith(foreign))) return say('cannotMix');
  put(clip, 2 * GRID_MM);
  const { selection } = get();
  set({ clip: copyItems(get().scheme, new Set(selection)) });
};

export const duplicateSelection = (): void => {
  const ids = chosen();
  if (ids) put(copyItems(get().scheme, ids), 2 * GRID_MM);
};

export const selectAll = (): void => {
  const { scheme } = get();
  set({ tool: 'select', selection: [...scheme.parts, ...scheme.figures].map((i) => i.id) });
};

export const isEmpty = (s: Scheme): boolean => s.parts.length + s.lines.length + s.figures.length === 0;

const freshId = (): string => crypto.randomUUID();

export const openScheme = (scheme: Scheme, fileId = freshId()): void => {
  set({
    screen: 'editor',
    fileId,
    scheme,
    past: [],
    future: [],
    tag: '',
    selection: [],
    tool: 'select',
    placing: null,
    dialog: null,
    valveOf: null,
    // a phone opens a ready scheme for looking, a computer for work
    editing: isEmpty(scheme) || !window.matchMedia('(pointer: coarse) and (max-width: 760px)').matches,
    fit: get().fit + 1,
  });
};

export const newScheme = (domain: Domain, name: string): void =>
  openScheme(emptyScheme(domain, name, usePrefs.getState().lang));

export const goTo = (screen: Screen): void =>
  set((s) => ({ screen, back: s.screen === 'guide' || s.screen === 'parts' ? s.back : s.screen, dialog: null }));

/** Keeps the open scheme in the browser a moment after every change */
let timer: ReturnType<typeof setTimeout> | undefined;
let stored: Scheme | undefined;

export const saveNow = async (): Promise<void> => {
  clearTimeout(timer);
  const { fileId, scheme, past } = get();
  if (!fileId || scheme === stored || (isEmpty(scheme) && past.length === 0)) return;
  const saved: SavedScheme = { id: fileId, updatedAt: Date.now(), scheme };
  try {
    await keepScheme(saved);
    stored = scheme;
    if (!get().storage) set({ storage: true });
  } catch {
    if (get().storage) set({ storage: false });
  }
};

useEditor.subscribe((now, before) => {
  if (now.scheme === before.scheme || now.screen !== 'editor') return;
  clearTimeout(timer);
  timer = setTimeout(() => void saveNow(), 500);
});
