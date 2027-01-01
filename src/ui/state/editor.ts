import { type Draft, produce } from 'immer';
import { create } from 'zustand';
import { WIRE_MARK } from '../../catalog/links.ts';
import { isModule } from '../../catalog/module.ts';
import { group, ungroup, withGroups } from '../../circuit/arrange.ts';
import {
  type Clip,
  copyItems,
  deleteItems,
  mirrorItems,
  moveItems,
  newId,
  pasteItems,
  rotateItems,
} from '../../circuit/edit.ts';
import { completeLinks } from '../../circuit/links.ts';
import { modulesOf } from '../../circuit/logic.ts';
import { keepMarks } from '../../circuit/marks.ts';
import { fitsDomain } from '../../circuit/parts.ts';
import {
  addSheet,
  emptyCircuit,
  moduleOfPage,
  onSheet,
  type PlacedSheet,
  programPage,
  removeSheet,
  sheetOfId,
  sheetsOf,
} from '../../circuit/sheet.ts';
import type { Circuit, PlacedPart } from '../../circuit/types.ts';
import { GRID_MM, type Point } from '../../geometry.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { type Kept, keep, type Place, placeOfNew } from './keep.ts';
import { usePrefs } from './prefs.ts';

export type Screen = 'start' | 'project' | 'editor' | 'guide' | 'parts' | 'study' | 'signIn' | 'stored' | 'admin';
export type Tool = 'select' | 'tube' | 'wire' | 'mark' | 'link' | 'text' | 'rect' | 'ellipse';
export type Dialog =
  | 'settings'
  | 'stamp'
  | 'pdf'
  | 'hotkeys'
  | 'about'
  | 'part'
  | 'block'
  | 'comment'
  | 'own'
  | 'logo'
  | 'logoSave'
  | 'signOut'
  | 'deleteAccount'
  | 'profile'
  | 'versions'
  | 'full'
  | null;

export interface Notice {
  readonly key: MessageKey;
  readonly values: readonly (string | number)[];
  readonly at: number;
  /** A button beside the words */
  readonly act?: { readonly key: MessageKey; readonly run: () => void };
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
  /** Section of the circuit whose settings are being chosen */
  readonly fileId: string;
  /** Where it is saved: on this computer or in the account */
  readonly place: Place;
  readonly circuit: Circuit;
  /** Id of the sheet on the screen, see sheet.ts */
  readonly page: string;
  readonly past: readonly Circuit[];
  readonly future: readonly Circuit[];
  /** Changes with the same tag one after another are one step of undo */
  readonly tag: string;
  readonly selection: readonly string[];
  readonly tool: Tool;
  readonly editing: boolean;
  readonly dialog: Dialog;
  /** Part whose valve window is open */
  readonly valveOf: string | null;
  /** Part whose name is being written on the sheet */
  readonly renaming: string | null;
  /** A part that a list points to: it lights up on the sheet */
  readonly shown: string | null;
  /** Part from the library, one of "My parts" or PASTED: it follows the mouse */
  readonly placing: string | null;
  /** Cylinder the new limit switch belongs to */
  readonly placingFor: string | null;
  /** Name the new part gets instead of the next free one */
  readonly placingName: string | null;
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
  place: 'computer',
  circuit: emptyCircuit('pneumatic', '', 'en'),
  page: 'first',
  past: [],
  future: [],
  tag: '',
  selection: [],
  tool: 'select',
  editing: true,
  dialog: null,
  valveOf: null,
  renaming: null,
  shown: null,
  placing: null,
  placingFor: null,
  placingName: null,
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

/** Runs a change of the circuit and puts the old circuit into the history. A recipe that returns false changes nothing */
// biome-ignore lint/suspicious/noConfusingVoidType: most recipes return nothing
export const change = (recipe: (circuit: Draft<Circuit>) => boolean | void, tag = ''): void => {
  const { circuit, past, tag: lastTag } = get();
  let ok = true;
  const next = produce(circuit, (d) => {
    ok = recipe(d) !== false;
    if (ok) keepMarks(circuit, d);
  });
  if (next === circuit || !ok) return;
  const joined = tag !== '' && tag === lastTag;
  set({ circuit: next, past: joined ? past : [...past, circuit].slice(-HISTORY), future: [], tag });
};

/** Shows a change while the mouse is still down, without a step in the history */
export const preview = (from: Circuit, recipe: (circuit: Draft<Circuit>) => void): void =>
  set({
    circuit: produce(from, (d) => {
      recipe(d);
      keepMarks(from, d);
    }),
  });

/** Finishes a series of previews as one step of undo */
export const settle = (from: Circuit): void => {
  const { circuit, past } = get();
  if (circuit !== from) set({ past: [...past, from].slice(-HISTORY), future: [], tag: '' });
};

const keepSelection = (circuit: Circuit, selection: readonly string[]): string[] => {
  const ids = new Set([...circuit.parts, ...circuit.lines, ...circuit.figures, ...circuit.nodes].map((i) => i.id));
  return selection.filter((id) => ids.has(id));
};

export const undo = (): void => {
  const { past, future, circuit, selection } = get();
  const last = past[past.length - 1];
  if (!last) return say('nothingToUndo');
  set({
    circuit: last,
    past: past.slice(0, -1),
    future: [circuit, ...future],
    tag: '',
    selection: keepSelection(last, selection),
  });
};

export const redo = (): void => {
  const { past, future, circuit, selection } = get();
  const [next, ...rest] = future;
  if (!next) return say('nothingToRedo');
  set({ circuit: next, past: [...past, circuit], future: rest, tag: '', selection: keepSelection(next, selection) });
};

/** Things of one group are selected together. "alone" takes only what was pointed at */
export const select = (ids: readonly string[], alone = false): void =>
  set({ selection: alone ? ids : withGroups(get().circuit, ids) });
/** Lights a part up for a moment, so that the eye finds it on the sheet */
export const flash = (id: string): void => {
  set({ shown: id });
  setTimeout(() => set((s) => (s.shown === id ? { shown: null } : {})), 1600);
};
export const setTool = (tool: Tool): void => {
  // the mark of a wire follows the mouse like a part, but stays until another tool is taken
  set({ tool, placing: tool === 'mark' ? WIRE_MARK : null, ...(tool === 'select' ? {} : { selection: [] }) });
  if (tool === 'link') say('linkWhere');
};
export const setDialog = (dialog: Dialog): void => set({ dialog });
export const setView = (view: View): void => set({ view });
export const requestFit = (): void => set((s) => ({ fit: s.fit + 1 }));

// ---- sheets ----------------------------------------------------------------
export const currentSheet = (): PlacedSheet => sheetOfId(get().circuit, get().page);

/** The page of the GRAFCET stands behind the sheets */
export const GRAFCET_PAGE = 'grafcet';
/** true while the GRAFCET is on the screen: what is done to parts has no meaning there */
export const isChart = (): boolean => get().page === GRAFCET_PAGE && get().circuit.grafcet !== undefined;

/** The module whose program is on the screen */
export const programModule = (s: Pick<EditorState, 'circuit' | 'page'> = get()): PlacedPart | undefined => {
  const id = moduleOfPage(s.page);
  return id ? s.circuit.parts.find((p) => p.id === id && isModule(p.type)) : undefined;
};
export const openProgram = (module: string): void => {
  set({ dialog: null, valveOf: null });
  showSheet(programPage(module));
};

export const showSheet = (page: string): void => {
  if (page === get().page) return;
  set((s) => ({ page, selection: [], placing: null, renaming: null, tool: 'select', fit: s.fit + 1 }));
};

export const newSheet = (): void => {
  const id = newId('s');
  change((s) => addSheet(s, id, currentSheet()));
  showSheet(id);
};

export const dropSheet = (id: string): void => {
  const all = sheetsOf(get().circuit);
  const at = all.findIndex((s) => s.id === id);
  const neighbour = all[at - 1] ?? all[at + 1];
  if (!neighbour) return;
  change((s) => removeSheet(s, id));
  set((s) => ({ page: at === 0 ? 'first' : neighbour.id, selection: [], fit: s.fit + 1 }));
  say('sheetRemoved');
};

/** Next or previous sheet */
export const turnSheet = (by: number): void => {
  const { circuit, page } = get();
  const all = [
    ...sheetsOf(circuit).map((s) => s.id),
    ...modulesOf(circuit).map((p) => programPage(p.id)),
    ...(circuit.grafcet ? [GRAFCET_PAGE] : []),
  ];
  const next = all[Math.max(0, all.indexOf(page)) + by];
  if (next) showSheet(next);
};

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
  if (ids) change((s) => moveItems(s, ids, dx * gridStep(), dy * gridStep()), `nudge${[...ids].join()}`);
};

const gridStep = (): number => usePrefs.getState().gridMm;

export const groupSelection = (): void => {
  const ids = chosen();
  if (ids) change((s) => group(s, ids));
};
export const ungroupSelection = (): void => {
  const ids = chosen();
  if (ids) change((s) => ungroup(s, ids));
};

export const copySelection = (): boolean => {
  const ids = chosen();
  if (!ids) return false;
  const clip = copyItems(get().circuit, ids);
  set({ clip });
  say('copied', clip.parts.length + clip.figures.length);
  return true;
};

const put = (clip: Clip, step: Point): void => {
  let ids: string[] = [];
  change((s) => {
    ids = pasteItems(s, clip, step.x, step.y);
  });
  set({ selection: ids, tool: 'select' });
};

/** Copied things that follow the mouse until a click puts them down, see "placing" */
export const PASTED = 'clip';

export const pasteClip = (): void => {
  const { clip, circuit } = get();
  if (!clip) return say('clipboardEmpty');
  // air parts do not go to a hydraulic circuit and the other way round
  if (!clip.parts.every((p) => fitsDomain(p.type, circuit.domain))) return say('cannotMix');
  set({ placing: PASTED, placingFor: null, placingName: null, tool: 'select', selection: [] });
};

export const duplicateSelection = (): void => {
  const ids = chosen();
  if (ids) put(copyItems(get().circuit, ids), { x: 2 * GRID_MM, y: 2 * GRID_MM });
};

export const selectAll = (): void => {
  const { parts, figures } = onSheet(get().circuit, currentSheet().id);
  set({ tool: 'select', selection: [...parts, ...figures].map((i) => i.id) });
};

export const isEmpty = (s: Circuit): boolean => s.parts.length + s.lines.length + s.figures.length === 0 && !s.grafcet;

/** The circuit as it was saved last */
let stored: Circuit | undefined;
/** Time of the version that is open: it tells whether another computer has changed the circuit since then */
let openedAt: number | undefined;

/** Opens a new circuit, or one that is already kept somewhere */
export const openCircuit = (opened: Circuit, kept?: Pick<Kept, 'id' | 'place' | 'updatedAt'>): void => {
  const circuit = produce(opened, completeLinks);
  openedAt = kept?.updatedAt;
  // opening alone is no change: nothing has to go to the account
  if (kept?.place === 'account') stored = circuit;
  set({
    screen: 'editor',
    fileId: kept?.id ?? crypto.randomUUID(),
    place: kept?.place ?? placeOfNew(),
    circuit,
    page: 'first',
    past: [],
    future: [],
    tag: '',
    selection: [],
    tool: 'select',
    placing: null,
    dialog: null,
    valveOf: null,
    renaming: null,
    // a phone opens a ready circuit for looking, a computer for work
    editing: isEmpty(circuit) || !window.matchMedia('(pointer: coarse) and (max-width: 760px)').matches,
    fit: get().fit + 1,
  });
};

/** Pages one looks at and leaves again */
const STOPS: ReadonlySet<Screen> = new Set(['guide', 'parts', 'signIn', 'stored', 'admin']);

export const goTo = (screen: Screen): void =>
  set((s) => ({ screen, back: STOPS.has(s.screen) ? s.back : s.screen, dialog: null }));

/** Keeps the open circuit in the browser a moment after every change */
let timer: ReturnType<typeof setTimeout> | undefined;

/** Opens a ready circuit. It comes to "My circuits" only after the first change */
export const openToLook = (circuit: Circuit): void => {
  openCircuit(circuit);
  stored = get().circuit;
};

export const saveNow = async (): Promise<void> => {
  clearTimeout(timer);
  const { circuit, past } = get();
  if (circuit === stored || (isEmpty(circuit) && past.length === 0)) return;
  await keepOpen();
};

/** Saves the open circuit even when nothing is changed: a file that was just opened comes to "My circuits" at once */
export const keepOpen = async (): Promise<void> => {
  const { fileId, circuit, place } = get();
  if (!fileId) return;
  const saved: Kept = { id: fileId, updatedAt: Date.now(), circuit, place };
  const began = openedAt;
  openedAt = saved.updatedAt;
  try {
    await keep(saved, began);
    stored = circuit;
    if (!get().storage) set({ storage: true });
  } catch {
    if (get().storage) set({ storage: false });
  }
};

useEditor.subscribe((now, before) => {
  if (now.circuit === before.circuit || now.screen !== 'editor') return;
  clearTimeout(timer);
  timer = setTimeout(() => void saveNow(), 500);
});
