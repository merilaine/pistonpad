import type { Circuit } from '../circuit/types.ts';
import { type Cached, cached, edit, type Version } from './cache.ts';

/* What the program does with a circuit of the account. All of it happens on this computer, `sync.ts` does the rest */

export const ACCOUNT_BYTES = 10 * 1024 * 1024;

/** How many circuits have changes that have not reached the account */
export const unsentCount = async (owner: string): Promise<number> =>
  (await cached(owner)).filter((c) => c.unsent || c.removed).length;

/** Newest first */
export const accountCircuits = async (owner: string): Promise<Cached[]> =>
  (await cached(owner)).filter((c) => !c.removed).toSorted((a, b) => b.updatedAt - a.updatedAt);

/**
 * Keeps a changed circuit. `openedAt` is the time of the version the change began with: when another one has come
 * from the account since then, both stay and the user is asked
 */
export const keepInAccount = async (
  owner: string,
  id: string,
  circuit: Circuit,
  updatedAt: number,
  openedAt?: number,
): Promise<void> => {
  await edit(owner, id, (now) => {
    if (!now) return { owner, id, circuit, updatedAt, revision: 0, unsent: true };
    const { removed: _, full: __, ...rest } = now;
    const newer = !now.unsent && openedAt !== undefined && now.updatedAt !== openedAt;
    const other: Version | undefined = newer
      ? { circuit: now.circuit, updatedAt: now.updatedAt, revision: now.revision }
      : now.other;
    return { ...rest, circuit, updatedAt, unsent: true, ...(other ? { other } : {}) };
  });
};

export const removeFromAccount = async (owner: string, id: string): Promise<void> => {
  // a circuit that never reached the account is simply forgotten
  await edit(owner, id, (now) => now && (now.revision === 0 ? undefined : { ...now, removed: true, unsent: false }));
};

export type Answer = 'here' | 'account' | 'both';

/** The answer to "which version stays?" */
export const chooseVersion = async (owner: string, id: string, answer: Answer, copyName: string): Promise<void> => {
  let mine: Cached | undefined;
  await edit(owner, id, (now) => {
    if (!now?.other) return now;
    mine = now;
    const { other, ...rest } = now;
    return answer === 'here'
      ? { ...rest, revision: other.revision, unsent: true }
      : { ...rest, ...other, unsent: false };
  });
  if (mine && answer === 'both')
    await keepInAccount(owner, crypto.randomUUID(), { ...mine.circuit, name: copyName }, mine.updatedAt);
};
