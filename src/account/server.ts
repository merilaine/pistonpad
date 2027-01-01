import type { SupabaseClient } from '@supabase/supabase-js';

/* Where the accounts live. Both values are public: what somebody may read is decided by supabase/database.sql.
   In a copy of your own put your project here, or leave the address empty: then there are no accounts at all */
const ADDRESS: string = import.meta.env.VITE_ACCOUNTS_URL ?? 'https://qlllyrapsgcxtezkxqgp.supabase.co';
const KEY: string = import.meta.env.VITE_ACCOUNTS_KEY ?? 'sb_publishable_WT1K1kKTRmBX4XEIkzNfJA_ddRoRFgB';

/** Supabase wants an e-mail address. This one can never belong to anybody, and no letter is ever sent */
export const LOGIN_DOMAIN = 'pistonpad.invalid';
export const mailOf = (login: string): string => `${login.trim().toLowerCase()}@${LOGIN_DOMAIN}`;

/** The browser keeps the sign-in under this name */
export const SESSION = 'pistonpad-session';

export const hasAccounts = ADDRESS !== '';

let client: Promise<SupabaseClient> | undefined;

/** Loaded only by those who have an account */
export const server = (): Promise<SupabaseClient> => {
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(ADDRESS, KEY, { auth: { storageKey: SESSION, detectSessionInUrl: false } }),
  );
  return client;
};

/** What can go wrong, in the words of the program */
export type Trouble = 'offline' | 'noFunction' | 'full' | 'signedOut' | 'wrong' | 'failed';

export class AccountError extends Error {
  readonly trouble: Trouble;
  constructor(trouble: Trouble, detail = '') {
    super(detail || trouble);
    this.trouble = trouble;
  }
}

export const troubleOf = (error: unknown): Trouble => (error instanceof AccountError ? error.trouble : 'failed');

interface Answer<T> {
  readonly data: T | null;
  readonly error: { readonly message: string; readonly code?: string } | null;
  readonly status?: number;
}

/** The data of an answer, or an AccountError */
export const take = <T>({ data, error, status }: Answer<T>): T => {
  if (!error) return data as T;
  if (error.message.includes('account_full')) throw new AccountError('full');
  if (status === 0 || /fetch|network|load failed/i.test(error.message)) throw new AccountError('offline');
  if (status === 401 || error.code === '42501') throw new AccountError('signedOut', error.message);
  throw new AccountError('failed', error.message);
};
