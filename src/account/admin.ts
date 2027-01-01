import { z } from 'zod';
import type { Circuit } from '../circuit/types.ts';
import { AccountError, server, take } from './server.ts';
import { unpackCircuit } from './sync.ts';

/* The page of the author. The database and the function `accounts` ask themselves who calls, see supabase/ */

const rowSchema = z.object({
  id: z.string(),
  login: z.string(),
  picture: z.string().nullable(),
  is_admin: z.boolean(),
  closed: z.boolean(),
  last_sign_in_at: z.string().nullable(),
  circuits: z.number(),
  bytes: z.number(),
});

export type AccountRow = z.infer<typeof rowSchema>;

/** Bytes of the whole database on the free plan of Supabase */
export const DATABASE_BYTES = 500 * 1024 * 1024;
export const LOGIN = /^[a-z0-9._-]{2,40}$/;

export const listAccounts = async (): Promise<AccountRow[]> => {
  const s = await server();
  return z.array(rowSchema).parse(take(await s.rpc('admin_accounts')));
};

export const closeAccount = async (account: string, shut: boolean): Promise<void> => {
  const s = await server();
  take(await s.rpc('admin_close', { account, shut }));
};

export const removeAccount = async (account: string): Promise<void> => {
  const s = await server();
  take(await s.rpc('admin_delete', { account }));
};

/** Passwords are the business of Supabase itself, so they go through a function on its side */
const call = async (body: Record<string, string>): Promise<void> => {
  const s = await server();
  const { data, error } = await s.functions.invoke('accounts', { body });
  const answer = z.object({ ok: z.boolean(), error: z.string().optional() }).safeParse(data);
  if (error) {
    // without a network this fails as well and says so. Otherwise the function is missing, or has another address
    await listAccounts();
    throw new AccountError('noFunction', error.message);
  }
  if (!answer.success || !answer.data.ok)
    throw new AccountError(answer.data?.error === 'taken' ? 'wrong' : 'failed', answer.data?.error);
};

export const createAccount = (login: string, password: string): Promise<void> =>
  call({ do: 'create', login, password });
export const setPassword = (account: string, password: string): Promise<void> =>
  call({ do: 'password', account, password });

/** Every circuit of every account, for a copy of the database */
export const copyAll = async (): Promise<{ login: string; circuits: Circuit[] }[]> => {
  const s = await server();
  const all: { login: string; circuits: Circuit[] }[] = [];
  for (const { id, login } of await listAccounts()) {
    const rows = z.array(z.object({ data: z.string() })).parse(take(await s.rpc('admin_copy', { account: id })));
    const circuits = await Promise.all(rows.map((r) => unpackCircuit(r.data).catch(() => undefined)));
    all.push({ login, circuits: circuits.filter((c) => c !== undefined) });
  }
  return all;
};

/** Easy to read aloud: without letters and digits that look alike */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newPassword = (): string => {
  const random = crypto.getRandomValues(new Uint32Array(14));
  return [...random].map((n) => LETTERS[n % LETTERS.length]).join('');
};
