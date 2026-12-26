import type { Point } from '../../geometry.ts';
import { pasteClip, useEditor } from './editor.ts';
import { addPicture } from './files.ts';
import { isRunning } from './run.ts';

/*
 * Copied parts stay inside the program, a picture comes from the clipboard of the computer.
 * An old screenshot often lies there, so copying a part puts a word into the clipboard instead of it.
 */

const WORD = 'PistonPad';
/** The browser says "paste" at once. Inside another page it sometimes says nothing */
const WAIT_MS = 80;

/** true from copying a part until the window is left: nothing newer can be in the clipboard */
let isFresh = false;
let waiting = 0;
let mouse: Point | null = null;

/** Place of the mouse on the sheet: Ctrl+V puts the copy there */
export const rememberMouse = (at: Point | null): void => {
  mouse = at;
};

const canEdit = (target: EventTarget | null): boolean => {
  const s = useEditor.getState();
  const typing = target instanceof Element && /^(INPUT|TEXTAREA)$/.test(target.tagName);
  return !typing && s.screen === 'editor' && s.editing && !isRunning() && !s.dialog && !s.valveOf;
};

const pasteOwn = (): void => pasteClip(mouse ?? undefined);

/** Ctrl+V was pressed */
export const expectPaste = (): void => {
  clearTimeout(waiting);
  waiting = window.setTimeout(pasteOwn, WAIT_MS);
};

export const markFresh = (): void => {
  isFresh = true;
};

const onPaste = (e: ClipboardEvent): void => {
  clearTimeout(waiting);
  if (!canEdit(e.target)) return;
  e.preventDefault();
  const picture = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
  if (picture && !(isFresh && useEditor.getState().clip)) void addPicture(picture);
  else pasteOwn();
};

const onCopy = (e: ClipboardEvent): void => {
  if (!canEdit(e.target) || !useEditor.getState().clip) return;
  e.clipboardData?.setData('text/plain', WORD);
  e.preventDefault();
};

const onLeave = (): void => {
  isFresh = false;
};

export const listenToClipboard = (): (() => void) => {
  const events = [
    ['paste', onPaste],
    ['copy', onCopy],
    ['cut', onCopy],
    ['blur', onLeave],
  ] as const;
  for (const [name, run] of events) window.addEventListener(name, run as EventListener);
  return () => {
    for (const [name, run] of events) window.removeEventListener(name, run as EventListener);
  };
};
