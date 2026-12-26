import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { Scheme } from '../scheme/types.ts';

export interface SavedScheme {
  readonly id: string;
  readonly updatedAt: number;
  readonly scheme: Scheme;
}

interface Db extends DBSchema {
  schemes: { key: string; value: SavedScheme };
}

let opened: Promise<IDBPDatabase<Db>> | undefined;

const db = (): Promise<IDBPDatabase<Db>> => {
  opened ??= openDB<Db>('pistonpad', 1, {
    upgrade: (d) => {
      d.createObjectStore('schemes', { keyPath: 'id' });
    },
  });
  return opened;
};

/** "My schemes": kept in this browser only. Newest first */
export const listSchemes = async (): Promise<SavedScheme[]> =>
  (await (await db()).getAll('schemes')).toSorted((a, b) => b.updatedAt - a.updatedAt);

export const loadScheme = async (id: string): Promise<SavedScheme | undefined> => (await db()).get('schemes', id);

export const keepScheme = async (saved: SavedScheme): Promise<void> => {
  await (await db()).put('schemes', saved);
};

export const forgetScheme = async (id: string): Promise<void> => {
  await (await db()).delete('schemes', id);
};
