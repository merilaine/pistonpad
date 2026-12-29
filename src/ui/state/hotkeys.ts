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
  programModule,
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
import { comboOf, usualOf } from './keys.ts';
import { chooseAll, copyChosen, doubleChosen, nudgeChosen, pasteBlocks, removeChosen, useLogic } from './logic.ts';
import { usePrefs } from './prefs.ts';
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
  chooseFile('.pstn,.json,application/pdf,.pdf,.lsc', (files) => void openFiles(files));
/** Programs made in LOGO!Soft Comfort */
export const chooseLogo = (): void => chooseFile('.lsc,.lld', (files) => void openFiles(files));

const TOOLS: Readonly<Record<string, Tool>> = {
  v: 'select',
  l: 'tube',
  w: 'wire',
  m: 'mark',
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

/** The same keys as on a sheet, for the blocks of a program */
const PROGRAM_KEYS: Readonly<Record<string, () => void>> = {
  c: copyChosen,
  x: () => {
    if (copyChosen()) removeChosen();
  },
  v: pasteBlocks,
  d: doubleChosen,
  a: chooseAll,
};

/** Letter of the key itself: Ctrl+Z works with a Russian layout too */
const letter = (e: KeyboardEvent): string =>
  /^Key[A-Z]$/.test(e.code) ? (e.code[3] ?? '').toLowerCase() : e.key.length === 1 ? e.key.toLowerCase() : e.key;

interface Meaning {
  readonly key: string;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
}

/** What the pressed keys mean: those the user has changed are turned into the usual ones */
const meaning = (e: KeyboardEvent, typing: boolean): Meaning | undefined => {
  const ctrl = e.ctrlKey || e.metaKey;
  const raw = { key: letter(e), ctrl, alt: e.altKey, shift: e.shiftKey };
  const pressed = comboOf(e);
  // a letter in a field is a letter
  if (!pressed || (typing && !ctrl && !e.altKey && !/^F\d+$/.test(e.key))) return raw;
  const usual = usualOf(usePrefs.getState().keys, pressed);
  if (usual === undefined || usual === pressed) return usual === undefined ? undefined : raw;
  const parts = usual.split('+');
  const main = parts.at(-1) ?? '';
  return {
    key: main.length === 1 ? main.toLowerCase() : main,
    ctrl: parts.includes('Ctrl'),
    alt: parts.includes('Alt'),
    shift: parts.includes('Shift'),
  };
};

export const onKey = (e: KeyboardEvent): void => {
  const s = useEditor.getState();
  const target = e.target as HTMLElement;
  const typing =
    /^(TEXTAREA|SELECT)$/.test(target.tagName) ||
    (target instanceof HTMLInputElement && !/^(checkbox|radio|range)$/.test(target.type));
  const meant = meaning(e, typing);
  if (!meant) return;
  const { key, ctrl, alt, shift } = meant;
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
  if (alt && key === 'n') return run(() => goTo('start'));
  if (s.dialog || s.valveOf || alt) return;
  const work = s.editing && !typing && !isRunning();

  if (ctrl) {
    switch (key) {
      case 's':
        return run(() => (shift ? void saveCopy(COPY_SUFFIX) : saveFile()));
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
    if (programModule() && key !== 'z' && key !== 'y') {
      const command = PROGRAM_KEYS[key];
      return command && run(command);
    }
    switch (key) {
      case 'z':
        return run(shift ? redo : undo);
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
        return run(shift ? ungroupSelection : groupSelection);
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
  if (programModule()) {
    if (key === 'Delete' || key === 'Backspace') return run(removeChosen);
    const way = ARROWS[key];
    if (way && useLogic.getState().chosen.length > 0) run(() => nudgeChosen(way[0], way[1]));
    return;
  }
  if (key === 'Delete' || key === 'Backspace') return run(removeSelection);
  if (key === 'r') return run(turnSelection);
  if (key === 'f') return run(mirrorSelection);
  const arrow = ARROWS[key];
  if (arrow && s.selection.length > 0) {
    const k = shift ? 5 : 1;
    return run(() => nudge(arrow[0] * k, arrow[1] * k));
  }
  const tool = TOOLS[key];
  if (tool) run(() => setTool(tool));
};
