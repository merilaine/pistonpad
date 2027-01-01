import { forgetAll } from '../../account/cache.ts';
import { type Answer, accountCircuits, chooseVersion, unsentCount } from '../../account/circuits.ts';
import { type Trouble, troubleOf } from '../../account/server.ts';
import * as session from '../../account/session.ts';
import { sendChanges, syncAll } from '../../account/sync.ts';
import { keepCircuit, listCircuits } from '../../files/browser.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { noteChange, remember, useAccount, wishToSend } from './accountStore.ts';
import { goTo, openCircuit, saveNow, say, setDialog, useEditor } from './editor.ts';
import { listKept } from './keep.ts';

/* What the buttons of the account do, and when the circuits travel */

export const TROUBLES: Readonly<Record<Trouble, MessageKey>> = {
  offline: 'noNetwork',
  noFunction: 'noFunction',
  full: 'accountFull',
  signedOut: 'signedOutByServer',
  wrong: 'wrongLogin',
  failed: 'accountFailed',
};

const PAUSE = 1500;
const AGAIN = 30_000;
const FRESH = 20_000;
let timer: ReturnType<typeof setTimeout> | undefined;
let syncedAt = 0;

/** The server knows this account no more: the circuits stay on this computer */
const thrownOut = async (): Promise<void> => {
  const { account } = useAccount.getState();
  if (!account) return;
  await leaveCopies(account.id);
  await session.signOut();
  remember(null);
  useEditor.setState({ place: 'computer' });
  say('signedOutByServer');
};

const travel = async (work: (owner: string) => Promise<void>): Promise<void> => {
  clearTimeout(timer);
  const { account } = useAccount.getState();
  if (!account) return;
  useAccount.setState({ link: 'sending' });
  try {
    await work(account.id);
    useAccount.setState({ link: 'idle' });
  } catch (error) {
    const trouble = troubleOf(error);
    if (trouble === 'signedOut') return thrownOut();
    useAccount.setState({ link: trouble === 'offline' ? 'offline' : 'trouble' });
    timer = setTimeout(() => void sync(), AGAIN);
  } finally {
    noteChange();
  }
};

export const sync = (): Promise<void> =>
  travel(async (owner) => {
    const { account, bytes } = await syncAll(owner);
    syncedAt = Date.now();
    remember(account);
    useAccount.setState({ bytes });
  });

/** A moment after the last change, so that not every line goes on its way alone */
const sendSoon = (): void => {
  clearTimeout(timer);
  timer = setTimeout(() => void sync(), PAUSE);
};

/** Called once. Gives what stops it */
export const watchAccount = (): (() => void) => {
  const look = (): void => {
    if (document.visibilityState === 'visible' && Date.now() - syncedAt > FRESH) void sync();
  };
  const now = (): void => void sync();
  window.addEventListener('online', now);
  document.addEventListener('visibilitychange', look);
  const stop = useAccount.subscribe((s, before) => {
    if (s.wishes !== before.wishes) sendSoon();
  });
  void sync();
  return () => {
    window.removeEventListener('online', now);
    document.removeEventListener('visibilitychange', look);
    stop();
  };
};

/** Gives what went wrong, or nothing */
const attempt = async (work: () => Promise<void>): Promise<MessageKey | null> => {
  try {
    await work();
    return null;
  } catch (error) {
    return TROUBLES[troubleOf(error)];
  }
};

export const signIn = (login: string, password: string): Promise<MessageKey | null> =>
  attempt(async () => {
    remember(await session.signIn(login, password));
    goTo('start');
    void sync();
  });

/** Puts the circuits of the account beside those of this computer, then the account is forgotten here */
const leaveCopies = async (owner: string): Promise<void> => {
  const taken = new Set((await listCircuits()).map((c) => c.id));
  for (const c of await accountCircuits(owner)) {
    const id = taken.has(c.id) ? crypto.randomUUID() : c.id;
    await keepCircuit({ id, updatedAt: c.updatedAt, circuit: c.circuit });
    if (c.other) await keepCircuit({ ...c.other, id: crypto.randomUUID() });
  }
  await forgetAll(owner);
};

/** Circuits that would be lost when the account is left now. Tries to send them first */
export const stillUnsent = async (): Promise<number> => {
  await saveNow();
  const { account } = useAccount.getState();
  if (!account) return 0;
  await travel(sendChanges);
  return unsentCount(account.id);
};

export const signOut = async (clean: boolean): Promise<void> => {
  const { account } = useAccount.getState();
  if (!account) return;
  await saveNow();
  if (clean) await forgetAll(account.id);
  else await leaveCopies(account.id);
  await session.signOut();
  remember(null);
  goTo('start');
};

export const deleteAccount = (): Promise<MessageKey | null> =>
  attempt(async () => {
    const { account } = useAccount.getState();
    if (!account) return;
    await session.deleteAccount();
    await forgetAll(account.id);
    remember(null);
    goTo('start');
  });

export const changePassword = (password: string): Promise<MessageKey | null> =>
  attempt(() => session.changePassword(password));

export const changePicture = (picture: string | null): Promise<MessageKey | null> =>
  attempt(async () => {
    const { account } = useAccount.getState();
    if (!account) return;
    await session.changePicture(account.id, picture);
    remember({ ...account, picture });
  });

export const askVersion = (id: string): void => {
  useAccount.setState({ asked: id });
  setDialog('versions');
};

export const answerVersion = async (answer: Answer, copyName: string): Promise<void> => {
  const { account, asked } = useAccount.getState();
  if (!account || !asked) return;
  await saveNow();
  await chooseVersion(account.id, asked, answer, copyName);
  const { screen, fileId } = useEditor.getState();
  setDialog(null);
  useAccount.setState({ asked: null });
  if (screen === 'editor' && fileId === asked && answer !== 'here') {
    const chosen = (await listKept()).find((k) => k.id === asked && k.place === 'account');
    if (chosen) openCircuit(chosen.circuit, chosen);
  }
  wishToSend();
};
