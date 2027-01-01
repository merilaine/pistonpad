import { z } from 'zod';
import { create } from 'zustand';
import { version } from '../../../package.json';
import { REPOSITORY } from '../common/site.ts';
import { say, useEditor } from './editor.ts';
import { openFiles } from './files.ts';
import { shell } from './shell.ts';

/* What is different in the Windows application, see src-tauri/ */

const fileSchema = z.object({ name: z.string(), text: z.string() });

const open = async (given: unknown): Promise<void> => {
  const file = fileSchema.safeParse(given);
  if (file.success) await openFiles([new File([file.data.text], file.data.name)]);
};

/** A browser shows itself that a file is there, the application has to say it */
const saved = (name: unknown): void => {
  if (typeof name !== 'string') return say('errSave');
  useEditor.setState({
    notice: {
      key: 'savedAs',
      values: [name],
      at: Date.now(),
      act: { key: 'showInFolder', run: () => void shell?.core.invoke('show_saved') },
    },
  });
};

export interface Update {
  readonly version: string;
  /** What is new */
  readonly page: string;
  /** The installer, or the page while it is not there yet */
  readonly get: string;
}

export const useUpdate = create<{ readonly update: Update | null }>()(() => ({ update: null }));

const releaseSchema = z.object({
  tag_name: z.string(),
  html_url: z.string(),
  assets: z.array(z.object({ name: z.string(), browser_download_url: z.string() })),
});

/** true when `a` is a later version than `b` */
export const isLater = (a: string, b: string): boolean => {
  const [x, y] = [a, b].map((v) => v.replace(/^v/, '').split('.').map(Number));
  for (let i = 0; i < 3; i++) {
    const d = (x?.[i] ?? 0) - (y?.[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
};

const SKIPPED = 'pistonpad-skipped';

/** The site is always the newest one, an installed program has to ask */
const lookForUpdate = async (): Promise<void> => {
  const answer = await fetch(`${REPOSITORY.replace('github.com', 'api.github.com/repos')}/releases/latest`);
  if (!answer.ok) return;
  const r = releaseSchema.parse(await answer.json());
  const later = r.tag_name.replace(/^v/, '');
  if (!isLater(later, version) || localStorage.getItem(SKIPPED) === later) return;
  const setup = r.assets.find((a) => a.name.endsWith('.exe'));
  useUpdate.setState({
    update: { version: later, page: r.html_url, get: setup?.browser_download_url ?? r.html_url },
  });
};

export const skipUpdate = (): void => {
  const { update } = useUpdate.getState();
  if (update) localStorage.setItem(SKIPPED, update.version);
  useUpdate.setState({ update: null });
};

/** Called once. On the site it does nothing */
export const watchDesktop = (): void => {
  if (!shell) return;
  void shell.event.listen('open-file', (e) => void open(e.payload));
  void shell.event.listen('saved', (e) => saved(e.payload));
  const { invoke } = shell.core;
  // the window is hidden until now, so that nobody sees it empty
  void invoke('waiting_file')
    .then(open)
    .finally(() => setTimeout(() => void invoke('page_ready')));
  void lookForUpdate().catch(() => undefined);
};
