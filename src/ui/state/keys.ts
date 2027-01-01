import type { MessageKey } from '../../i18n/index.ts';
import { setPrefs, usePrefs } from './prefs.ts';

/*
 * Shortcuts the user can change. Every command is known by its usual keys: "Ctrl+Z". The preferences hold only
 * those that have other keys now. hotkeys.ts asks here what the pressed keys mean and knows only the usual ones.
 */

export interface Command {
  readonly usual: string;
  readonly name: MessageKey;
}

export const COMMANDS: readonly { readonly title: MessageKey; readonly list: readonly Command[] }[] = [
  {
    title: 'tools',
    list: [
      { usual: 'V', name: 'toolSelect' },
      { usual: 'L', name: 'toolLine' },
      { usual: 'W', name: 'toolWire' },
      { usual: 'M', name: 'toolMark' },
      { usual: 'A', name: 'toolLink' },
      { usual: 'T', name: 'toolText' },
      { usual: 'Q', name: 'toolRect' },
      { usual: 'O', name: 'toolEllipse' },
      { usual: 'R', name: 'rotate' },
      { usual: 'F', name: 'mirror' },
    ],
  },
  {
    title: 'simulation',
    list: [
      { usual: 'Ctrl+Enter', name: 'keyRun' },
      { usual: 'P', name: 'keyPause' },
      { usual: 'N', name: 'keyStep' },
      { usual: 'D', name: 'pdfDiagram' },
    ],
  },
  {
    title: 'menuEdit',
    list: [
      { usual: 'Ctrl+Z', name: 'undo' },
      { usual: 'Ctrl+Y', name: 'redo' },
      { usual: 'Ctrl+D', name: 'duplicate' },
      { usual: 'Ctrl+A', name: 'selectAll' },
      { usual: 'Ctrl+F', name: 'findPart' },
      { usual: 'Ctrl+G', name: 'group' },
      { usual: 'Ctrl+Shift+G', name: 'ungroup' },
      { usual: 'Ctrl+B', name: 'textBold' },
      { usual: 'Ctrl+I', name: 'textItalic' },
      { usual: 'Ctrl+U', name: 'textUnderline' },
    ],
  },
  {
    title: 'keysFile',
    list: [
      { usual: 'Ctrl+S', name: 'save' },
      { usual: 'Ctrl+Shift+S', name: 'saveCopy' },
      { usual: 'Ctrl+O', name: 'openComputer' },
      { usual: 'Ctrl+P', name: 'pdfTitle' },
      { usual: 'Alt+N', name: 'newCircuit' },
      { usual: 'Ctrl+0', name: 'fitSheet' },
      { usual: 'E', name: 'keyMode' },
      { usual: 'F1', name: 'keyHelp' },
    ],
  },
];
const ALL = COMMANDS.flatMap((g) => g.list);

/** Keys that always do the same: the browser or the drawing needs them */
export const FIXED: readonly (readonly [string | MessageKey, readonly MessageKey[], 'key' | 'text'])[] = [
  ['Ctrl+C, Ctrl+X, Ctrl+V', ['copy', 'cut', 'paste'], 'text'],
  ['Delete, Backspace', ['delete'], 'text'],
  ['keyArrows', ['keyMove'], 'key'],
  ['Esc', ['keyEsc'], 'text'],
  ['keySpace', ['keyPan'], 'key'],
  ['keyWheel', ['keyZoom'], 'key'],
  ['Ctrl +, Ctrl −', ['zoomIn', 'zoomOut'], 'text'],
  ['Page Down, Page Up', ['nextSheet'], 'text'],
  ['1–9', ['keyButtons'], 'text'],
];

type Pressed = Pick<KeyboardEvent, 'code' | 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/** "Ctrl+Shift+G". Letters go by the place on the keyboard, so a Russian layout works too. Nothing for Shift alone */
export const comboOf = (e: Pressed): string | undefined => {
  const main =
    /^Key([A-Z])$/.exec(e.code)?.[1] ??
    /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ??
    (/^(F\d+|Enter|Insert|Home|End)$/.test(e.key) ? e.key : undefined);
  if (!main) return undefined;
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', main].filter(Boolean).join('+');
};

/** Taken by the browser, by the buttons of a circuit, or by the drawing */
const TAKEN =
  /^(Ctrl\+(Shift\+)?[WTNCXVJ1-9]|Ctrl\+(R|H|L|Shift\+[IPQRZ])|Alt\+[DEF]|(Shift\+)?(\d|Enter|Home|End)|(F(3|5|6|7|11|12)))$/;
export const isFreeForUser = (combo: string): boolean => !TAKEN.test(combo) || ALL.some((c) => c.usual === combo);

export type Keys = Readonly<Record<string, string>>;
export const keysOf = (keys: Keys, usual: string): string => keys[usual] ?? usual;

/** The usual keys of the command that is meant, or nothing when these keys mean nothing any more */
export const usualOf = (keys: Keys, pressed: string): string | undefined => {
  const own = ALL.find((c) => keys[c.usual] === pressed);
  if (own) return own.usual;
  const plain = pressed.replace(/^Shift\+/, '');
  return [pressed, plain].some((k) => keys[k] !== undefined) ? undefined : pressed;
};

/** Gives a command other keys. A command that had them gets the old ones of this command: it is returned */
export const withKeys = (
  keys: Keys,
  usual: string,
  combo: string,
): { readonly keys: Keys; readonly moved?: Command } => {
  const old = keysOf(keys, usual);
  const moved = ALL.find((c) => c.usual !== usual && keysOf(keys, c.usual) === combo);
  const next = { ...keys, [usual]: combo, ...(moved ? { [moved.usual]: old } : {}) };
  return {
    keys: Object.fromEntries(Object.entries(next).filter(([a, b]) => a !== b)),
    ...(moved ? { moved } : {}),
  };
};

export const setKeys = (keys: Keys): void => setPrefs({ keys: { ...keys } });

/** For menus and tools: the keys a command has now, by its usual ones */
export const useKeyNames = (): ((usual: string) => string) => {
  const keys = usePrefs((s) => s.keys);
  return (usual) => keysOf(keys, usual);
};
