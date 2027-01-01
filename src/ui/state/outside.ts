import { create } from 'zustand';
import { say, useEditor } from './editor.ts';
import { writePage } from './outsidePage.ts';
import { shell } from './shell.ts';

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

const close = async ({ id, window: win }: Pick<OutsideWindow, 'id' | 'window'>): Promise<void> => {
  // in the application a page can only empty its window, the frame around it is closed from outside
  if ((await shell?.core.invoke('close_outside', { id }).catch(() => false)) !== true) win.close();
};

/** Closes the window: its part comes back into the main one */
export const bringBack = (id: string): void => {
  const found = all().find((w) => w.id === id);
  forget(id);
  if (found) void close(found);
};
export const bringBackKind = (kind: OutsideKind): void => {
  for (const w of all()) if (w.kind === kind) bringBack(w.id);
};
const bringBackAll = (): void => {
  for (const w of all()) bringBack(w.id);
};

export const showOutside = (id: string): void => {
  void shell?.core.invoke('show_outside', { id }).catch(() => undefined);
  all()
    .find((w) => w.id === id)
    ?.window.focus();
};

/** Another sheet in a window */
export const turnOutside = (id: string, page: string): void =>
  useOutside.setState((s) => ({ open: s.open.map((w) => (w.id === id ? { ...w, page } : w)) }));

const LOOK_MS = 300;

/** Puts a part into its window and looks after it until it is closed */
const fill = async (own: Omit<OutsideWindow, 'body'>): Promise<void> => {
  const { id, window: win } = own;
  const page = win.document;
  const body = await writePage(win);
  if (win.closed) return;
  useOutside.setState((s) => ({ open: [...s.open, { ...own, body }] }));
  follow(win);
  const look = (): void => {
    const isThere = all().some((w) => w.id === id);
    if (isThere && !win.closed && win.document === page) return;
    clearInterval(timer);
    forget(id);
    // the window has only loaded its empty page anew
    if (isThere && !win.closed) void fill(own);
  };
  const timer = setInterval(look, LOOK_MS);
  win.addEventListener('pagehide', () => setTimeout(look));
};

let count = 0;

/** Opens a part in its own window, or shows the window that is there already */
export const openOutside = (kind: OutsideKind, page = ''): boolean => {
  const there = all().find((w) => w.kind === kind && w.page === page);
  if (there) {
    showOutside(there.id);
    return true;
  }
  const [width, height] = SIZES[kind];
  const id = `${kind}${count + 1}`;
  // the application knows its windows by this address
  const win = window.open(shell ? `about:blank#${id}` : '', '_blank', `popup,width=${width},height=${height}`);
  if (!win) {
    say('windowBlocked');
    return false;
  }
  count += 1;
  void fill({ id, kind, page, window: win });
  return true;
};

// without the main window there is no simulation
if (typeof window !== 'undefined') window.addEventListener('pagehide', bringBackAll);
void shell?.event.listen('outside-closed', (e) => forget(String(e.payload)));
useEditor.subscribe((now, before) => {
  if (now.screen !== before.screen && now.screen !== 'editor') bringBackAll();
});
