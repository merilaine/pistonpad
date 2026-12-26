import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { produce } from 'immer';
import type { Circuit } from '../circuit/types.ts';
import { fillFields, upgrade } from './upgrade.ts';

export interface SavedCircuit {
  readonly id: string;
  readonly updatedAt: number;
  readonly circuit: Circuit;
}

/** The names inside the database never change: circuits saved by older versions must open */
interface Stored {
  readonly id: string;
  readonly updatedAt: number;
  readonly scheme: Circuit;
}

interface Db extends DBSchema {
  schemes: { key: string; value: Stored };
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

/** "My circuits": kept in this browser only. Newest first */
export const listCircuits = async (): Promise<SavedCircuit[]> =>
  (await (await db()).getAll('schemes'))
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
    .map(({ id, updatedAt, scheme }) => ({
      id,
      updatedAt,
      circuit: produce(Number(scheme.version) === 1 ? upgrade(scheme) : scheme, fillFields),
    }));

export const keepCircuit = async ({ id, updatedAt, circuit }: SavedCircuit): Promise<void> => {
  await (await db()).put('schemes', { id, updatedAt, scheme: circuit });
};

export const forgetCircuit = async (id: string): Promise<void> => {
  await (await db()).delete('schemes', id);
};
