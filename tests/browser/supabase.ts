import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import type { BrowserContext, Route } from '@playwright/test';

/* Stands in for Supabase in the tests: the real database.sql in a real Postgres, and just as much of the
   web addresses as PistonPad uses. Nothing goes to the network */

const ADDRESS = 'https://qlllyrapsgcxtezkxqgp.supabase.co';
const SECRET = 'secret-key-of-the-test';

const word = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
const tokenOf = (id: string): string =>
  [word({ alg: 'HS256' }), word({ sub: id, exp: Date.now() / 1000 + 3600, role: 'authenticated' }), 'x'].join('.');
const userOf = (header: string | null | undefined): string | undefined => {
  try {
    return JSON.parse(Buffer.from((header ?? '').split('.')[1] ?? '', 'base64url').toString()).sub;
  } catch {
    return undefined;
  }
};

const NAME = /^[a-z_]+$/;
const name = (text: string): string => {
  if (!NAME.test(text.trim())) throw new Error(`name ${text}`);
  return text.trim();
};

export class FakeSupabase {
  /** No network for anybody */
  down = false;
  readonly db = new PGlite();
  private readonly passwords = new Map<string, string>();
  private handler: ((request: Request) => Promise<Response>) | undefined;
  private queue: Promise<unknown> = Promise.resolve();

  async start(): Promise<void> {
    await this.db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
      create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, last_sign_in_at timestamptz);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth, public to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant all on functions to anon, authenticated;`);
    await this.db.exec(readFileSync('supabase/database.sql', 'utf8'));
    await this.loadFunction();
  }

  /** The function runs as it is, only Deno and its import are replaced */
  private async loadFunction(): Promise<void> {
    const env: Readonly<Record<string, string>> = {
      SUPABASE_URL: ADDRESS,
      SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'public' }),
      SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }),
    };
    const { createClient } = await import('@supabase/supabase-js');
    const { stripTypeScriptTypes } = await import('node:module');
    const source = readFileSync('supabase/functions/accounts/index.ts', 'utf8').replace(/^import .*$/m, '');
    const deno = {
      env: { get: (key: string) => env[key] },
      serve: (handler: (request: Request) => Promise<Response>) => {
        this.handler = handler;
      },
    };
    const inside = (url: string, key: string, options: object) =>
      createClient(url, key, {
        ...options,
        global: { ...('global' in options ? (options.global as object) : {}), fetch: this.answer },
      });
    new Function('createClient', 'Deno', stripTypeScriptTypes(source))(inside, deno);
  }

  async addUser(login: string, password: string): Promise<string> {
    const { rows } = await this.db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [
      `${login}@pistonpad.invalid`,
    ]);
    const id = rows[0]?.id ?? '';
    this.passwords.set(id, password);
    return id;
  }

  /** A browser that talks to this server */
  async serve(context: BrowserContext): Promise<void> {
    await context.route(`${ADDRESS}/**`, async (route: Route) => {
      if (this.down) return route.abort('internetdisconnected');
      const r = route.request();
      const body = r.postData();
      const answer = await this.answer(r.url(), {
        method: r.method(),
        headers: await r.allHeaders(),
        ...(body === null ? {} : { body }),
      });
      await route.fulfill({
        status: answer.status,
        headers: {
          ...Object.fromEntries(answer.headers),
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
        body: await answer.text(),
      });
    });
  }

  private readonly answer = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response('ok');
    if (url.pathname === '/functions/v1/accounts')
      return (await this.handler?.(request)) ?? new Response('', { status: 404 });
    // one request after another: they share one connection to the database
    const next = this.queue.then(() =>
      (url.pathname.startsWith('/auth/') ? this.auth(request, url) : this.rest(request, url)).catch(
        (e: Error & { code?: string }) => Response.json({ message: e.message, code: e.code }, { status: 400 }),
      ),
    );
    this.queue = next;
    return next;
  };

  private async auth(request: Request, url: URL): Promise<Response> {
    const path = url.pathname.replace('/auth/v1', '');
    const body = request.method === 'GET' || path === '/logout' ? {} : await request.json();
    const wrong = (): Response =>
      Response.json(
        { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
        { status: 400 },
      );
    const session = (id: string, email: string): Response =>
      Response.json({
        access_token: tokenOf(id),
        refresh_token: id,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, email, aud: 'authenticated' },
      });
    if (path === '/token') {
      const refresh = url.searchParams.get('grant_type') === 'refresh_token';
      const { rows } = await this.db.query<{ id: string; email: string }>(
        'select id, email from auth.users where email = $1 or id::text = $2',
        [body.email ?? '', body.refresh_token ?? ''],
      );
      const [user] = rows;
      if (!user || (!refresh && this.passwords.get(user.id) !== body.password)) return wrong();
      await this.db.query('update auth.users set last_sign_in_at = now() where id = $1', [user.id]);
      return session(user.id, user.email);
    }
    if (path === '/logout') return new Response(null, { status: 204 });
    const id = userOf(request.headers.get('authorization'));
    if (path === '/user' && id) {
      if (body.password) this.passwords.set(id, body.password);
      return Response.json({ id, aud: 'authenticated' });
    }
    if (path.startsWith('/admin/users') && request.headers.get('apikey') === SECRET) {
      if (request.method === 'POST')
        return Response.json({ id: await this.addUser(String(body.email).split('@')[0] ?? '', body.password) });
      const account = path.split('/').at(-1) ?? '';
      this.passwords.set(account, body.password);
      return Response.json({ id: account });
    }
    return Response.json({ msg: 'no' }, { status: 401 });
  }

  /** PostgREST: only the questions PistonPad asks */
  private async rest(request: Request, url: URL): Promise<Response> {
    const id = userOf(request.headers.get('authorization'));
    const text = await request.text();
    const body = text ? JSON.parse(text) : {};
    const target = name(url.pathname.split('/').at(-1) ?? '');
    const values: unknown[] = [];
    const put = (value: unknown): string => `$${values.push(value)}`;
    const where = [...url.searchParams]
      .filter(([key]) => !['select', 'columns'].includes(key))
      .map(([key, rule]) => {
        if (rule.startsWith('eq.')) return `${name(key)}::text = ${put(rule.slice(3))}`;
        const list = rule
          .slice(4, -1)
          .split(',')
          .map((v) => v.replace(/^"|"$/g, ''));
        return `${name(key)}::text in (${list.map(put).join(', ')})`;
      });
    const select = url.searchParams.get('select');
    const columns = select ? select.split(',').map(name).join(', ') : '';
    const query = (): string => {
      if (url.pathname.includes('/rpc/'))
        return `select * from public.${target}(${Object.entries(body)
          .map(([k, v]) => `${name(k)} => ${put(v)}`)
          .join(', ')})`;
      const condition = where.length > 0 ? ` where ${where.join(' and ')}` : '';
      const back = columns ? ` returning ${columns}` : '';
      if (request.method === 'GET') return `select ${columns} from public.${target}${condition}`;
      if (request.method === 'DELETE') return `delete from public.${target}${condition}${back}`;
      if (request.method === 'PATCH')
        return `update public.${target} set ${Object.entries(body)
          .map(([k, v]) => `${name(k)} = ${put(v)}`)
          .join(', ')}${condition}${back}`;
      const keys = Object.keys(body);
      return `insert into public.${target} (${keys.map(name).join(', ')}) values (${keys.map((k) => put(body[k])).join(', ')})${back}`;
    };
    await this.db.query("select set_config('request.jwt.claim.sub', $1, false)", [id ?? '']);
    await this.db.exec(`set role ${id ? 'authenticated' : 'anon'}`);
    try {
      const { rows } = await this.db.query(query(), values);
      return Response.json(JSON.parse(JSON.stringify(rows, (_, v) => (typeof v === 'bigint' ? Number(v) : v))));
    } catch (error) {
      const { message, code } = error as Error & { code?: string };
      return Response.json({ message, code: code ?? 'P0001' }, { status: code === '42501' ? 403 : 400 });
    } finally {
      await this.db.exec('reset role');
    }
  }
}
