import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { Circuit } from '../circuit/types.ts';

/* Circuits of the account, as this computer knows them. They open and are saved here first, so a missing network
   stops nobody. `sync.ts` takes them to the account and back */

export interface Version {
  readonly circuit: Circuit;
  readonly updatedAt: number;
  readonly revision: number;
}

export interface Cached extends Version {
  readonly owner: string;
  readonly id: string;
  /** Changed here and not yet in the account. `revision` is the one the change began with, 0 for a new circuit */
  readonly unsent: boolean;
  /** Deleted here and not yet in the account */
  readonly removed?: boolean;
  /** The account had no room for it */
  readonly full?: boolean;
  /** Changed on another computer too: the version from the account */
  readonly other?: Version;
}

interface Db extends DBSchema {
  circuits: { key: [string, string]; value: Cached };
}

let opened: Promise<IDBPDatabase<Db>> | undefined;

const db = (): Promise<IDBPDatabase<Db>> => {
  opened ??= openDB<Db>('pistonpad-account', 1, {
    upgrade: (d) => {
      d.createObjectStore('circuits', { keyPath: ['owner', 'id'] });
    },
  });
  return opened;
};

export const cached = async (owner: string): Promise<Cached[]> =>
  (await (await db()).getAll('circuits')).filter((c) => c.owner === owner);

export const oneCached = async (owner: string, id: string): Promise<Cached | undefined> =>
  (await db()).get('circuits', [owner, id]);

/** Reads one circuit and writes it back changed, with nothing in between. `undefined` forgets it */
export const edit = async (
  owner: string,
  id: string,
  recipe: (now: Cached | undefined) => Cached | undefined,
): Promise<Cached | undefined> => {
  const tx = (await db()).transaction('circuits', 'readwrite');
  const now = await tx.store.get([owner, id]);
  const next = recipe(now);
  if (next) await tx.store.put(next);
  else if (now) await tx.store.delete([owner, id]);
  await tx.done;
  return next;
};

export const forgetAll = async (owner: string): Promise<void> => {
  for (const { id } of await cached(owner)) await edit(owner, id, () => undefined);
};
