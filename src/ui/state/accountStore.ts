import { z } from 'zod';
import { create } from 'zustand';
import { hasAccounts, SESSION } from '../../account/server.ts';
import type { Account } from '../../account/session.ts';

/** `idle` everything is in the account, `sending` on the way, `offline` no network, `trouble` something else */
export type Link = 'idle' | 'sending' | 'offline' | 'trouble';

interface AccountState {
  readonly account: Account | null;
  readonly link: Link;
  /** Bytes the account holds, as far as it is known */
  readonly bytes: number;
  /** Grows when the circuits of the account look different on this computer */
  readonly changes: number;
  /** Grows when the user has changed something that has to go to the account */
  readonly wishes: number;
  /** The circuit the window "Which version stays?" asks about */
  readonly asked: string | null;
}

const KNOWN = 'pistonpad-account';
const knownSchema = z.object({
  id: z.string(),
  login: z.string(),
  picture: z.string().nullable(),
  isAdmin: z.boolean(),
});

/** The one who was signed in last time: the program begins with it at once, without the network */
const known = (): Account | null => {
  try {
    if (!hasAccounts || !localStorage.getItem(SESSION)) return null;
    const read = knownSchema.safeParse(JSON.parse(localStorage.getItem(KNOWN) ?? 'null'));
    return read.success ? read.data : null;
  } catch {
    return null;
  }
};

export const useAccount = create<AccountState>()(() => ({
  account: known(),
  link: 'idle',
  bytes: 0,
  changes: 0,
  wishes: 0,
  asked: null,
}));

export const remember = (account: Account | null): void => {
  try {
    if (account) localStorage.setItem(KNOWN, JSON.stringify(account));
    else localStorage.removeItem(KNOWN);
  } catch {
    // without storage the sign-in lasts as long as the page is open
  }
  useAccount.setState({ account });
};

export const noteChange = (): void => useAccount.setState((s) => ({ changes: s.changes + 1 }));

export const wishToSend = (): void => useAccount.setState((s) => ({ changes: s.changes + 1, wishes: s.wishes + 1 }));
