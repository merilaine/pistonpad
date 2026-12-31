import { create } from 'zustand';
import { say, useEditor } from './editor.ts';

/* Parts of the running screen in windows of their own, for a second monitor. All of them show one simulation */

export type OutsideKind = 'program' | 'grafcet' | 'diagram' | 'values' | 'sheet';

export interface OutsideWindow {
  readonly id: string;
  readonly kind: OutsideKind;
  /** Only for a sheet: which one it shows */
  readonly page: string;
  readonly window: Window;
  /** Where the part is drawn */
  readonly body: HTMLElement;
}

/** Width and height at the first moment, then the user pulls the window as he likes */
const SIZES: Readonly<Record<OutsideKind, readonly [number, number]>> = {
  program: [900, 520],
  grafcet: [520, 720],
  diagram: [1100, 380],
  values: [380, 520],
  sheet: [960, 720],
};

export const useOutside = create<{ readonly open: readonly OutsideWindow[] }>()(() => ({ open: [] }));
const all = (): readonly OutsideWindow[] => useOutside.getState().open;

export const isOutside = (kind: OutsideKind): boolean => all().some((w) => w.kind === kind);

// ---- the clock --------------------------------------------------------------
/** A window that is hidden gets no pictures from the browser. After so long another one leads */
const LEADS_MS = 40;
let picture: ((now: number) => void) | null = null;
let leader: Window | null = null;
let ledAt = 0;

const follow = (win: Window): void => {
  const own = picture;
  const onPicture = (): void => {
    if (picture !== own || !picture || win.closed) return;
    win.requestAnimationFrame(onPicture);
    // windows have clocks of their own: only this one counts
    const now = performance.now();
    if (win !== leader && now - ledAt < LEADS_MS) return;
    leader = win;
    ledAt = now;
    picture(now);
  };
  if (own) win.requestAnimationFrame(onPicture);
};

/** Calls a function for every new picture as long as any window of the program can be seen. Returns how to stop it */
export const everyPicture = (run: (now: number) => void): (() => void) => {
  const own = (now: number): void => run(now);
  picture = own;
  for (const win of [window, ...all().map((w) => w.window)]) follow(win);
  return () => {
    if (picture === own) picture = null;
  };
};

// ---- windows ----------------------------------------------------------------
const forget = (id: string): void => useOutside.setState((s) => ({ open: s.open.filter((w) => w.id !== id) }));

/** Closes the window: its part comes back into the main one */
export const bringBack = (id: string): void => {
  const found = all().find((w) => w.id === id);
  forget(id);
  found?.window.close();
};
export const bringBackKind = (kind: OutsideKind): void => {
  for (const w of all()) if (w.kind === kind) bringBack(w.id);
};
const bringBackAll = (): void => {
  for (const w of all()) bringBack(w.id);
};

export const showOutside = (id: string): void =>
  all()
    .find((w) => w.id === id)
    ?.window.focus();

/** Another sheet in a window */
export const turnOutside = (id: string, page: string): void =>
  useOutside.setState((s) => ({ open: s.open.map((w) => (w.id === id ? { ...w, page } : w)) }));

/** A page of its own: an empty one would have the old rules for sizes, and Firefox would throw its content away */
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>PistonPad</title></head><body></body></html>';

/** The same styles as in the main window, and what to wait for until they are there */
const takeStyles = (to: Document): Promise<unknown> =>
  Promise.all(
    [...document.querySelectorAll<HTMLElement>('style, link[rel="stylesheet"], link[rel="icon"]')].map((from) => {
      const copy = to.importNode(from, true);
      if (from instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = from.href;
      to.head.append(copy);
      if (!(from instanceof HTMLLinkElement) || from.rel !== 'stylesheet') return null;
      return new Promise<void>((done) => {
        copy.onload = () => done();
        copy.onerror = () => done();
      });
    }),
  );

let count = 0;

/** Opens a part in its own window, or shows the window that is there already */
export const openOutside = (kind: OutsideKind, page = ''): boolean => {
  const there = all().find((w) => w.kind === kind && w.page === page);
  if (there) {
    showOutside(there.id);
    return true;
  }
  const [width, height] = SIZES[kind];
  const win = window.open('', '_blank', `popup,width=${width},height=${height}`);
  if (!win) {
    say('windowBlocked');
    return false;
  }
  count += 1;
  const id = `${kind}${count}`;
  win.document.open();
  win.document.write(PAGE);
  win.document.close();
  win.document.documentElement.lang = document.documentElement.lang;
  const body = win.document.createElement('div');
  win.addEventListener('pagehide', () => forget(id));
  void takeStyles(win.document).then(() => {
    if (win.closed) return;
    win.document.body.append(body);
    useOutside.setState((s) => ({ open: [...s.open, { id, kind, page, window: win, body }] }));
    follow(win);
  });
  return true;
};

// without the main window there is no simulation
if (typeof window !== 'undefined') window.addEventListener('pagehide', bringBackAll);
useEditor.subscribe((now, before) => {
  if (now.screen !== before.screen && now.screen !== 'editor') bringBackAll();
});
