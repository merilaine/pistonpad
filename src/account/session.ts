import { z } from 'zod';
import { AccountError, mailOf, SESSION, server, take, troubleOf } from './server.ts';

const accountSchema = z.object({
  id: z.string(),
  login: z.string(),
  picture: z.string().nullable(),
  is_admin: z.boolean(),
  closed: z.boolean(),
});

export interface Account {
  readonly id: string;
  readonly login: string;
  /** A small picture as a data address */
  readonly picture: string | null;
  readonly isAdmin: boolean;
}

export const LEAST_PASSWORD = 8;

/** The account of the one who is signed in, straight from the database */
export const readAccount = async (): Promise<Account> => {
  const s = await server();
  const rows = take(await s.from('accounts').select('id, login, picture, is_admin, closed'));
  const [row] = z.array(accountSchema).parse(rows);
  if (!row || row.closed) throw new AccountError('signedOut');
  return { id: row.id, login: row.login, picture: row.picture, isAdmin: row.is_admin };
};

export const signIn = async (login: string, password: string): Promise<Account> => {
  const s = await server();
  const { error } = await s.auth.signInWithPassword({ email: mailOf(login), password });
  if (error) {
    if (error.status === 400) throw new AccountError('wrong');
    throw new AccountError(error.status ? 'failed' : 'offline', error.message);
  }
  try {
    return await readAccount();
  } catch (e) {
    // a closed account may sign in at the service, but not here
    await signOut();
    throw troubleOf(e) === 'signedOut' ? new AccountError('wrong') : e;
  }
};

/** Works without the network too: this computer forgets the sign-in in any case */
export const signOut = async (): Promise<void> => {
  const s = await server();
  await s.auth.signOut({ scope: 'local' }).catch(() => undefined);
  localStorage.removeItem(SESSION);
};

export const changePassword = async (password: string): Promise<void> => {
  const s = await server();
  const { error } = await s.auth.updateUser({ password });
  if (error) throw new AccountError(error.status ? 'failed' : 'offline', error.message);
};

export const changePicture = async (id: string, picture: string | null): Promise<void> => {
  const s = await server();
  take(await s.from('accounts').update({ picture }).eq('id', id));
};

export const deleteAccount = async (): Promise<void> => {
  const s = await server();
  take(await s.rpc('delete_my_account'));
  await signOut();
};
