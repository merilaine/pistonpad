import type { MessageKey } from '../i18n/index.ts';
import { openFiles, saveCopy, saveFile } from './files.ts';
import { zoomBy } from './Sheet.tsx';
import {
  copySelection,
  duplicateSelection,
  goTo,
  mirrorSelection,
  nudge,
  redo,
  removeSelection,
  requestFit,
  rotateSelection,
  say,
  selectAll,
  setDialog,
  setEditing,
  setTool,
  type Tool,
  undo,
  useEditor,
} from './store.ts';

export const COPY_SUFFIX = '(2)';

/** Opens the file window of the browser */
export const chooseFile = (accept: string, done: (files: FileList) => void): void => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.onchange = () => {
    if (input.files?.length) done(input.files);
  };
  input.click();
};
export const chooseScheme = (): void =>
  chooseFile('.pstn,.json,application/pdf,.pdf', (files) => void openFiles(files));

const TOOLS: Readonly<Record<string, Tool>> = { v: 'select', l: 'tube', w: 'wire', t: 'text', q: 'rect', o: 'ellipse' };
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Letter of the key itself: Ctrl+Z works with a Russian layout too */
const letter = (e: KeyboardEvent): string =>
  /^Key[A-Z]$/.test(e.code) ? (e.code[3] ?? '').toLowerCase() : e.key.length === 1 ? e.key.toLowerCase() : e.key;

export const onKey = (e: KeyboardEvent): void => {
  const s = useEditor.getState();
  const target = e.target as HTMLElement;
  const typing =
    /^(TEXTAREA|SELECT)$/.test(target.tagName) ||
    (target instanceof HTMLInputElement && !/^(checkbox|radio|range)$/.test(target.type));
  const key = letter(e);
  const run = (action: () => void): void => {
    e.preventDefault();
    action();
  };
  if (key === 'F1') return run(() => setDialog(s.dialog === 'hotkeys' ? null : 'hotkeys'));
  if (key === 'Escape') {
    if (typing) target.blur();
    if (s.dialog) return setDialog(null);
    if (s.valveOf) return useEditor.setState({ valveOf: null });
    useEditor.setState({ placing: null, selection: [], tool: 'select' });
    return;
  }
  if (s.screen !== 'editor') return;
  if (e.altKey && key === 'n') return run(() => goTo('start'));
  if (s.dialog || s.valveOf || e.altKey) return;
  const work = s.editing && !typing;

  if (e.ctrlKey || e.metaKey) {
    switch (key) {
      case 's':
        return run(() => (e.shiftKey ? void saveCopy(COPY_SUFFIX) : saveFile()));
      case 'o':
        return run(chooseScheme);
      case 'p':
        return run(() => setDialog('pdf'));
      case 'f':
        return run(() => document.querySelector<HTMLInputElement>('#find-part')?.focus());
      case '+':
      case '=':
        return run(() => zoomBy(1.25));
      case '-':
        return run(() => zoomBy(0.8));
      case '0':
        return run(requestFit);
      case 'Enter':
        return run(() => say('simulationLater'));
    }
    if (!work) return;
    switch (key) {
      case 'z':
        return run(e.shiftKey ? redo : undo);
      case 'y':
        return run(redo);
      case 'c':
        return run(copySelection);
      case 'x':
        return run(() => {
          if (copySelection()) removeSelection();
        });
      // Ctrl+V comes as the "paste" event, because the clipboard may hold a picture: see App
      case 'd':
        return run(duplicateSelection);
      case 'a':
        return run(selectAll);
    }
    return;
  }
  if (typing) return;
  if (key === 'e') return run(() => setEditing(!s.editing));
  if (!s.editing) return;
  if (key === 'Delete' || key === 'Backspace') return run(removeSelection);
  if (key === 'r') return run(rotateSelection);
  if (key === 'f') return run(mirrorSelection);
  const arrow = ARROWS[key];
  if (arrow && s.selection.length > 0) {
    const k = e.shiftKey ? 5 : 1;
    return run(() => nudge(arrow[0] * k, arrow[1] * k));
  }
  const tool = TOOLS[key];
  if (tool) run(() => setTool(tool));
};

/** Rows of the list of shortcuts: keys and what they do */
export const HOTKEYS: readonly (readonly [string | MessageKey, readonly MessageKey[], 'key' | 'text'])[] = [
  ['Ctrl+Z', ['keyUndo'], 'text'],
  ['Ctrl+Y, Ctrl+Shift+Z', ['redo'], 'text'],
  ['Ctrl+C, Ctrl+X, Ctrl+V', ['copy', 'cut', 'paste'], 'text'],
  ['Ctrl+D', ['duplicate'], 'text'],
  ['Ctrl+A', ['selectAll'], 'text'],
  ['Delete, Backspace', ['delete'], 'text'],
  ['R, F', ['rotate', 'mirror'], 'text'],
  ['keyArrows', ['keyMove'], 'key'],
  ['V, L, W, T, Q, O', ['keyTools'], 'text'],
  ['Esc', ['keyEsc'], 'text'],
  ['Ctrl+S, Ctrl+Shift+S', ['save', 'saveCopy'], 'text'],
  ['Ctrl+O, Ctrl+P', ['openFile', 'pdfTitle'], 'text'],
  ['Ctrl+F', ['findPart'], 'text'],
  ['keySpace', ['keyPan'], 'key'],
  ['keyWheel', ['keyZoom'], 'key'],
  ['Ctrl +, Ctrl −, Ctrl+0', ['zoomIn', 'zoomOut', 'fitSheet'], 'text'],
  ['E', ['keyMode'], 'text'],
  ['Alt+N', ['newScheme'], 'text'],
  ['F1', ['keyHelp'], 'text'],
];
