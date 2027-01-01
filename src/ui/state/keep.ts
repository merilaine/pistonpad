import { accountCircuits, keepInAccount, removeFromAccount } from '../../account/circuits.ts';
import type { Circuit } from '../../circuit/types.ts';
import { forgetCircuit, keepCircuit, listCircuits } from '../../files/browser.ts';
import { useAccount, wishToSend } from './accountStore.ts';
import { usePrefs } from './prefs.ts';

/* "My circuits" lie in two places: on this computer and, for those who want it, in the account */

export type Place = 'computer' | 'account';

export interface Kept {
  readonly id: string;
  readonly updatedAt: number;
  readonly circuit: Circuit;
  readonly place: Place;
  /** Changed here and on another computer */
  readonly twoVersions?: boolean;
  /** The account has no room for it, so it is only on this computer */
  readonly noRoom?: boolean;
}

export const placeOfNew = (): Place =>
  useAccount.getState().account && usePrefs.getState().newPlace === 'account' ? 'account' : 'computer';

/** Newest first */
export const listKept = async (): Promise<Kept[]> => {
  const { account } = useAccount.getState();
  const here = (await listCircuits()).map((c): Kept => ({ ...c, place: 'computer' }));
  const there = account
    ? (await accountCircuits(account.id)).map(
        ({ id, updatedAt, circuit, other, full }): Kept => ({
          id,
          updatedAt,
          circuit,
          place: 'account',
          twoVersions: other !== undefined,
          noRoom: full === true,
        }),
      )
    : [];
  return [...here, ...there].toSorted((a, b) => b.updatedAt - a.updatedAt);
};

/** `openedAt`: time of the version the change began with */
export const keep = async ({ id, updatedAt, circuit, place }: Kept, openedAt?: number): Promise<void> => {
  const { account } = useAccount.getState();
  // signed out in another window: the work stays at least on this computer
  if (place === 'computer' || !account) return keepCircuit({ id, updatedAt, circuit });
  await keepInAccount(account.id, id, circuit, updatedAt, openedAt);
  wishToSend();
};

export const forget = async ({ id, place }: Pick<Kept, 'id' | 'place'>): Promise<void> => {
  const { account } = useAccount.getState();
  if (place === 'computer' || !account) return forgetCircuit(id);
  await removeFromAccount(account.id, id);
  wishToSend();
};

/** First the new place, then the old one: whatever happens in between, nothing is lost */
export const moveTo = async (kept: Kept, place: Place, leaveCopy: boolean): Promise<void> => {
  // a copy that was left there earlier is another circuit by now
  const taken = (await listKept()).some((k) => k.id === kept.id && k.place === place);
  await keep({ ...kept, place, id: taken ? crypto.randomUUID() : kept.id });
  if (!leaveCopy) await forget(kept);
};
