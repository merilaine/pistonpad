// Makes accounts and gives new passwords, only for the author of PistonPad.
// Supabase: Edge Functions, Deploy a new function, Via Editor, name "accounts".
// The secret key stays on the side of Supabase: it is read from the environment and never written here.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const answer = (body: { ok: boolean; error?: string }): Response => Response.json(body, { headers: CORS });

const named = (list: string, old: string): string => {
  try {
    return JSON.parse(Deno.env.get(list) ?? '').default ?? Deno.env.get(old) ?? '';
  } catch {
    return Deno.env.get(old) ?? '';
  }
};

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL') ?? '';
    const Authorization = request.headers.get('Authorization') ?? '';
    // asked with the rights of the caller: the database gives this list to nobody but the author
    const caller = createClient(url, named('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization } },
      auth: { persistSession: false },
    });
    const { data: accounts, error: refused } = await caller.rpc('admin_accounts');
    if (refused || !Array.isArray(accounts)) return answer({ ok: false, error: 'not_allowed' });

    const body = await request.json();
    const password = String(body.password ?? '');
    if (password.length < 8 || password.length > 72) return answer({ ok: false, error: 'password' });
    const admin = createClient(url, named('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false },
    });

    if (body.do === 'create') {
      const login = String(body.login ?? '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{2,40}$/.test(login)) return answer({ ok: false, error: 'login' });
      if (accounts.some((a) => a.login === login)) return answer({ ok: false, error: 'taken' });
      const { error } = await admin.auth.admin.createUser({
        email: `${login}@pistonpad.invalid`,
        password,
        email_confirm: true,
      });
      return answer(error ? { ok: false, error: error.message } : { ok: true });
    }
    if (body.do === 'password') {
      const account = accounts.find((a) => a.id === body.account && !a.is_admin);
      if (!account) return answer({ ok: false, error: 'not_allowed' });
      const { error } = await admin.auth.admin.updateUserById(account.id, { password });
      return answer(error ? { ok: false, error: error.message } : { ok: true });
    }
    return answer({ ok: false, error: 'unknown' });
  } catch (error) {
    return answer({ ok: false, error: String(error) });
  }
});
