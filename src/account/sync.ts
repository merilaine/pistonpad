import { z } from 'zod';
import type { Circuit } from '../circuit/types.ts';
import { pack, unpack } from '../files/pack.ts';
import { readText, writeCircuit } from '../files/pstn.ts';
import { type Cached, cached, edit, type Version } from './cache.ts';
import { AccountError, server, take, troubleOf } from './server.ts';
import { type Account, readAccount } from './session.ts';

/* Keeps this computer and the account the same. A circuit has a number that grows with every change in the account.
   A change is only taken when it began with the last number, so nobody writes over the work from another computer */

const rowSchema = z.object({
  id: z.string(),
  data: z.string(),
  revision: z.number(),
  changed_at: z.string(),
});
const headSchema = z.object({ id: z.string(), revision: z.number(), size: z.number() });

export const packCircuit = (circuit: Circuit): Promise<string> => pack(new TextEncoder().encode(writeCircuit(circuit)));

/** `undefined` for a circuit that a newer PistonPad has made */
export const unpackCircuit = async (data: string): Promise<Circuit | undefined> => {
  const read = readText(new TextDecoder().decode(await unpack(data)));
  return read.ok ? read.circuits[0] : undefined;
};

const versionOf = async (row: z.infer<typeof rowSchema>): Promise<Version | undefined> => {
  const circuit = await unpackCircuit(row.data).catch(() => undefined);
  return circuit && { circuit, updatedAt: Date.parse(row.changed_at), revision: row.revision };
};

const fetchRows = async (ids: readonly string[]): Promise<z.infer<typeof rowSchema>[]> => {
  const s = await server();
  const rows = take(
    await s
      .from('circuits')
      .select('id, data, revision, changed_at')
      .in('id', [...ids]),
  );
  return z.array(rowSchema).parse(rows);
};

/** Marks what has come into the account. A change made in the meantime stays for the next time */
const arrived = (sent: Cached, revision: number): Promise<Cached | undefined> =>
  edit(sent.owner, sent.id, (now) => {
    if (!now) return undefined;
    const { full: _, ...rest } = now;
    return { ...rest, revision, unsent: now.updatedAt !== sent.updatedAt };
  });

const send = async (c: Cached): Promise<void> => {
  const s = await server();
  const data = await packCircuit(c.circuit);
  const name = c.circuit.name;
  if (c.revision > 0) {
    const rows = take(
      await s.from('circuits').update({ name, data }).eq('id', c.id).eq('revision', c.revision).select('revision'),
    );
    const [row] = z.array(z.object({ revision: z.number() })).parse(rows);
    if (row) return void (await arrived(c, row.revision));
  }
  const [there] = await fetchRows([c.id]);
  if (!there) {
    // new, or deleted on another computer: the work that was done here wins
    const rows = take(await s.from('circuits').insert({ id: c.id, name, data }).select('revision'));
    const [row] = z.array(z.object({ revision: z.number() })).parse(rows);
    return void (await arrived(c, row?.revision ?? 1));
  }
  // the answer to the last try was lost on the way, or both computers have done the same
  if (there.data === data) return void (await arrived(c, there.revision));
  const other = await versionOf(there);
  if (!other) throw new AccountError('failed', 'newer');
  await edit(c.owner, c.id, (now) => now && { ...now, other });
};

const push = async (c: Cached): Promise<void> => {
  if (c.removed) {
    const s = await server();
    take(await s.from('circuits').delete().eq('id', c.id));
    await edit(c.owner, c.id, (now) => (now?.removed ? undefined : now));
    return;
  }
  try {
    await send(c);
  } catch (error) {
    if (troubleOf(error) !== 'full') throw error;
    await edit(c.owner, c.id, (now) => now && { ...now, full: true });
  }
};

const pull = async (owner: string): Promise<number> => {
  const s = await server();
  const heads = z.array(headSchema).parse(take(await s.from('circuits').select('id, revision, size')));
  const there = new Map(heads.map((h) => [h.id, h.revision]));
  const here = new Map((await cached(owner)).map((c) => [c.id, c]));
  for (const c of here.values())
    if (!there.has(c.id) && !c.unsent && c.revision > 0)
      await edit(owner, c.id, (now) => (now?.unsent ? now : undefined));
  const news = heads.filter((h) => {
    const c = here.get(h.id);
    return !c || (!c.unsent && !c.removed && c.revision !== h.revision);
  });
  for (let i = 0; i < news.length; i += 10) {
    for (const row of await fetchRows(news.slice(i, i + 10).map((h) => h.id))) {
      const version = await versionOf(row);
      if (version)
        await edit(owner, row.id, (now) =>
          now?.unsent || now?.removed ? now : { owner, id: row.id, unsent: false, ...version },
        );
    }
  }
  return heads.reduce((sum, h) => sum + h.size, 0);
};

let last: Promise<unknown> = Promise.resolve();

/** One at a time, in all windows of the program */
const alone = <T>(work: () => Promise<T>): Promise<T> => {
  const next = last.then(
    () => (navigator.locks ? navigator.locks.request('pistonpad-account', work) : work()) as Promise<T>,
  );
  last = next.catch(() => undefined);
  return next;
};

/** Sends what has changed here. Circuits with two versions wait for the answer of the user */
export const sendChanges = (owner: string): Promise<void> =>
  alone(async () => {
    for (const c of await cached(owner)) if ((c.unsent || c.removed) && !c.other) await push(c);
  });

/** Sends, then takes what has changed on other computers. Gives the account and the bytes it holds */
export const syncAll = async (owner: string): Promise<{ readonly account: Account; readonly bytes: number }> => {
  // first of all: a closed account reads an empty list, and that must not look like deleted circuits
  const account = await readAccount();
  if (account.id !== owner) throw new AccountError('signedOut');
  await sendChanges(owner);
  return { account, bytes: await alone(() => pull(owner)) };
};
