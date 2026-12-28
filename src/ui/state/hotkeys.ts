import type { MessageKey } from '../../i18n/index.ts';
import { zoomBy } from '../sheet/view.ts';
import { expectPaste, markFresh } from './clipboard.ts';
import {
  copySelection,
  duplicateSelection,
  goTo,
  groupSelection,
  isChart,
  mirrorSelection,
  nudge,
  redo,
  removeSelection,
  requestFit,
  selectAll,
  setDialog,
  setEditing,
  setTool,
  type Tool,
  turnSheet,
  undo,
  ungroupSelection,
  useEditor,
} from './editor.ts';
import { insertFile, openFiles, saveCopy, saveFile } from './files.ts';
import { dropStep, nextStep } from './grafcet.ts';
import { isRunning, runStep, toggleDiagram, togglePause, toggleRun } from './run.ts';
import { flipStyle, turnSelection } from './texts.ts';

export const COPY_SUFFIX = '(2)';

/** Opens the file window of the browser */
export const chooseFile = (accept: string, done: (files: FileList) => void): void => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.hidden = true;
  input.onchange = () => {
    if (input.files?.length) done(input.files);
    input.remove();
  };
  input.oncancel = () => input.remove();
  // on the page, so that the browser does not throw it away while its window is open
  document.body.append(input);
  input.click();
};
export const chooseInsert = (): void =>
  chooseFile('.pstn,.json,application/pdf,.pdf', (files) => void insertFile(files));
export const chooseCircuit = (): void =>
  chooseFile('.pstn,.json,application/pdf,.pdf', (files) => void openFiles(files));

const TOOLS: Readonly<Record<string, Tool>> = {
  v: 'select',
  l: 'tube',
  w: 'wire',
  a: 'link',
  t: 'text',
  q: 'rect',
  o: 'ellipse',
};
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
  // a list that is open closes by itself
  if (key === 'Escape' && document.querySelector('.choice-list:popover-open')) return;
  if (key === 'Escape') {
    if (typing) target.blur();
    if (s.dialog) return setDialog(null);
    if (s.valveOf) return useEditor.setState({ valveOf: null });
    useEditor.setState({ placing: null, placingName: null, selection: [], tool: 'select', renaming: null });
    return;
  }
  if (s.screen !== 'editor') return;
  if (e.altKey && key === 'n') return run(() => goTo('start'));
  if (s.dialog || s.valveOf || e.altKey) return;
  const work = s.editing && !typing && !isRunning();

  if (e.ctrlKey || e.metaKey) {
    switch (key) {
      case 's':
        return run(() => (e.shiftKey ? void saveCopy(COPY_SUFFIX) : saveFile()));
      case 'o':
        return run(chooseCircuit);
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
        return run(toggleRun);
    }
    if (!work) return;
    if (isChart() && key !== 'z' && key !== 'y') return;
    switch (key) {
      case 'z':
        return run(e.shiftKey ? redo : undo);
      case 'y':
        return run(redo);
      case 'c':
        // not run(): the browser has to say "copy" too, see clipboard.ts
        if (copySelection()) markFresh();
        return;
      case 'x':
        if (!copySelection()) return;
        markFresh();
        removeSelection();
        return;
      case 'v':
        return expectPaste();
      case 'b':
        return run(() => flipStyle('bold'));
      case 'i':
        return run(() => flipStyle('italic'));
      case 'u':
        return run(() => flipStyle('underline'));
      case 'd':
        return run(duplicateSelection);
      case 'g':
        return run(e.shiftKey ? ungroupSelection : groupSelection);
      case 'a':
        return run(selectAll);
    }
    return;
  }
  if (typing) return;
  if (key === 'PageDown' || key === 'PageUp') return run(() => turnSheet(key === 'PageDown' ? 1 : -1));
  if (key === 'd') return run(toggleDiagram);
  if (isRunning()) return key === 'p' ? run(togglePause) : key === 'n' ? run(runStep) : undefined;
  if (key === 'e') return run(() => setEditing(!s.editing));
  if (!s.editing) return;
  if (isChart()) {
    if (key === 'Delete' || key === 'Backspace') return run(dropStep);
    if (key === 'ArrowUp' || key === 'ArrowDown') return run(() => nextStep(key === 'ArrowDown' ? 1 : -1));
    return;
  }
  if (key === 'Delete' || key === 'Backspace') return run(removeSelection);
  if (key === 'r') return run(turnSelection);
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
  ['Ctrl+G, Ctrl+Shift+G', ['group', 'ungroup'], 'text'],
  ['Ctrl+B, Ctrl+I, Ctrl+U', ['textBold', 'textItalic', 'textUnderline'], 'text'],
  ['Delete, Backspace', ['delete'], 'text'],
  ['R, F', ['rotate', 'mirror'], 'text'],
  ['keyArrows', ['keyMove'], 'key'],
  ['V, L, W, A, T, Q, O', ['keyTools'], 'text'],
  ['Esc', ['keyEsc'], 'text'],
  ['Ctrl+S, Ctrl+Shift+S', ['save', 'saveCopy'], 'text'],
  ['Ctrl+O, Ctrl+P', ['openFile', 'pdfTitle'], 'text'],
  ['Ctrl+F', ['findPart'], 'text'],
  ['keySpace', ['keyPan'], 'key'],
  ['keyWheel', ['keyZoom'], 'key'],
  ['Ctrl +, Ctrl −, Ctrl+0', ['zoomIn', 'zoomOut', 'fitSheet'], 'text'],
  ['Ctrl+Enter', ['keyRun'], 'text'],
  ['P', ['keyPause'], 'text'],
  ['N', ['keyStep'], 'text'],
  ['D', ['pdfDiagram'], 'text'],
  ['E', ['keyMode'], 'text'],
  ['Page Down, Page Up', ['nextSheet'], 'text'],
  ['Alt+N', ['newCircuit'], 'text'],
  ['F1', ['keyHelp'], 'text'],
];
