import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, test } from 'vitest';

/* What one account may do with the circuits of another one: nothing. The real database.sql runs in a real Postgres.
   The rights given to everybody at the start are those of an old Supabase project, so the file has to take them back */

const db = new PGlite();
const id: Record<string, string> = {};

const addUser = async (login: string): Promise<string> => {
  const { rows } = await db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [
    `${login}@pistonpad.invalid`,
  ]);
  return rows[0]?.id ?? '';
};

interface Result {
  readonly rows: Record<string, unknown>[];
  readonly changed: number;
  readonly error?: string;
}

/** Runs a command with the rights of an account, or of a visitor when there is none */
const as = async (account: string | null, sql: string, values: unknown[] = []): Promise<Result> => {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [account ?? '']);
  await db.exec(`set role ${account ? 'authenticated' : 'anon'}`);
  try {
    const r = await db.query<Record<string, unknown>>(sql, values);
    return { rows: r.rows, changed: r.affectedRows ?? 0 };
  } catch (e) {
    return { rows: [], changed: 0, error: (e as Error).message };
  } finally {
    await db.exec('reset role');
  }
};

const ADD = 'insert into public.circuits (id, name, data) values ($1, $2, $3) returning revision';
const mine = crypto.randomUUID();
const theirs = crypto.randomUUID();

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;`);
  await db.exec(readFileSync('supabase/database.sql', 'utf8'));
  for (const login of ['author', 'mari', 'toomas']) id[login] = await addUser(login);
  await as(id.author ?? '', ADD, [theirs, 'of the author', 'AAA']);
  await as(id.mari ?? '', ADD, [mine, 'of mari', 'BBB']);
}, 30_000);

const mari = (sql: string, values?: unknown[]): Promise<Result> => as(id.mari ?? '', sql, values);
const author = (sql: string, values?: unknown[]): Promise<Result> => as(id.author ?? '', sql, values);

test('an account sees and changes only its own circuits', async () => {
  expect((await mari('select id from public.circuits')).rows).toEqual([{ id: mine }]);
  expect((await mari("update public.circuits set name = 'x' where id = $1", [theirs])).changed).toBe(0);
  expect((await mari('delete from public.circuits where id = $1', [theirs])).changed).toBe(0);
  expect((await mari('update public.circuits set owner = $1', [id.author])).error).toMatch(/permission denied/);
  expect(
    (
      await mari("insert into public.circuits (id, name, data, owner) values (gen_random_uuid(), 'x', 'x', $1)", [
        id.author,
      ])
    ).error,
  ).toMatch(/permission denied/);
  expect((await author('select id from public.circuits')).rows).toEqual([{ id: theirs }]);
});

test.each([
  'select * from public.circuits',
  'select * from public.accounts',
  "insert into public.circuits (id, name, data) values (gen_random_uuid(), 'x', 'x')",
  'delete from public.circuits',
  'select * from public.admin_accounts()',
  'select public.delete_my_account()',
  'select private.is_admin()',
  'select * from auth.users',
])('a visitor gets nothing: %s', async (sql) => {
  expect((await as(null, sql)).error).toBeDefined();
});

test.each([
  'select * from public.admin_accounts()',
  'select public.admin_close(id, true) from public.accounts',
  'select public.admin_delete(id) from public.accounts',
  'select public.admin_copy(id) from public.accounts',
  'update public.accounts set is_admin = true',
  'update public.accounts set closed = false',
  "update public.accounts set login = 'zz'",
  'delete from public.accounts',
  'select * from auth.users',
  'truncate public.circuits',
])('an ordinary account is not the author: %s', async (sql) => {
  expect((await mari(sql)).error).toBeDefined();
});

test.each([
  'https://example.com/x.png',
  'data:image/svg+xml;base64,AAAA',
  'data:image/png;base64,AA"><script>',
  `data:image/png;base64,${'A'.repeat(41_000)}`,
])('only a small picture is a picture: %.40s', async (picture) => {
  expect((await mari('update public.accounts set picture = $1', [picture])).error).toBeDefined();
});

test('a change that began with an old version changes nothing', async () => {
  const change = 'update public.circuits set data = $1 where id = $2 and revision = 1 returning revision';
  expect((await mari(change, ['B2', mine])).rows).toEqual([{ revision: 2 }]);
  expect((await mari(change, ['B3', mine])).rows).toEqual([]);
});

test('a closed account reads and writes nothing until it is opened', async () => {
  await author('select public.admin_close($1, true)', [id.mari]);
  expect((await mari('select id from public.circuits')).rows).toEqual([]);
  expect((await mari(ADD, [crypto.randomUUID(), 'x', 'x'])).error).toBeDefined();
  await author('select public.admin_close($1, false)', [id.mari]);
  expect((await mari('select id from public.circuits')).rows).toHaveLength(1);
});

test('100 circuits and 10 MB', async () => {
  const toomas = (sql: string, values?: unknown[]): Promise<Result> => as(id.toomas ?? '', sql, values);
  for (let i = 0; i < 100; i++) await toomas(ADD, [crypto.randomUUID(), `c${i}`, 'x']);
  expect((await toomas(ADD, [crypto.randomUUID(), 'one more', 'x'])).error).toBe('account_full');
  await toomas('delete from public.circuits');
  const big = 'A'.repeat(6 * 1024 * 1024);
  expect((await toomas(ADD, [mine, 'big', big])).error).toBeUndefined();
  expect((await toomas(ADD, [crypto.randomUUID(), 'big too', big])).error).toBe('account_full');
}, 30_000);

test('a deleted account leaves nothing, the author cannot be deleted', async () => {
  expect((await as(id.toomas ?? '', 'select public.delete_my_account()')).error).toBeUndefined();
  await author('select public.admin_delete($1)', [id.mari]);
  await author('select public.admin_delete($1)', [id.author]);
  expect((await author('select public.delete_my_account()')).error).toBe('not_allowed');
  expect((await db.query('select login from public.accounts')).rows).toEqual([{ login: 'author' }]);
  expect((await db.query('select id from public.circuits')).rows).toEqual([{ id: theirs }]);
});
