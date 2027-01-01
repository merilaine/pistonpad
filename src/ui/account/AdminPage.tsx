import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type AccountRow,
  closeAccount,
  copyAll,
  createAccount,
  DATABASE_BYTES,
  setPassword as givePassword,
  LOGIN,
  listAccounts,
  newPassword,
  removeAccount,
} from '../../account/admin.ts';
import { troubleOf } from '../../account/server.ts';
import { LEAST_PASSWORD } from '../../account/session.ts';
import { download } from '../../files/download.ts';
import { EXTENSION, fileName, writeCollection } from '../../files/pstn.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Dialog } from '../common/Dialog.tsx';
import { Icon } from '../common/Icon.tsx';
import { Top } from '../help/Top.tsx';
import { TROUBLES } from '../state/account.ts';
import { useAccount } from '../state/accountStore.ts';
import { say } from '../state/editor.ts';
import { useLang, useT } from '../state/text.ts';
import { megabytes } from './AccountCorner.tsx';
import { Face } from './Face.tsx';
import { PasswordField } from './PasswordField.tsx';

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Makes an account, or gives a new password to the one of `row` */
const PasswordWindow = ({
  row,
  onClose,
  onDone,
}: {
  readonly row: AccountRow | null;
  readonly onClose: () => void;
  readonly onDone: () => void;
}) => {
  const t = useT();
  const [login, setLogin] = useState(row?.login ?? '');
  const [password, setPassword] = useState(newPassword);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<void> => {
    const name = login.trim().toLowerCase();
    if (!LOGIN.test(name)) return setProblem('loginRules');
    if (password.length < LEAST_PASSWORD) return setProblem('passwordShort');
    setBusy(true);
    try {
      await (row ? givePassword(row.id, password) : createAccount(name, password));
      await navigator.clipboard?.writeText(`${name}\n${password}`).then(
        () => say('copiedLogin'),
        () => say('changed'),
      );
      onDone();
    } catch (error) {
      const trouble = troubleOf(error);
      setProblem(trouble === 'wrong' ? 'loginTaken' : TROUBLES[trouble]);
      setBusy(false);
    }
  };
  return (
    <Dialog title={row ? `${t('giveNewPassword')}: ${row.login}` : t('createAccount')} onClose={onClose}>
      <form
        className="profile"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {!row && (
          <label className="field">
            {t('login')}
            <input
              data-first
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={40}
              value={login}
              onChange={(e) => setLogin(e.target.value)}
            />
          </label>
        )}
        <PasswordField label={t('password')} value={password} onChange={setPassword} autoComplete="off">
          <button
            type="button"
            aria-label={t('anotherPassword')}
            title={t('anotherPassword')}
            onClick={() => setPassword(newPassword())}
          >
            <Icon name="again" />
          </button>
        </PasswordField>
        <p className="faint">{t('passwordOnce')}</p>
        {problem && (
          <p className="problem" role="alert">
            {t(problem)}
          </p>
        )}
        <div className="dialog-end">
          <button type="button" className="plain" onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="submit" className="main" disabled={busy}>
            {t(row ? 'saveAndCopy' : 'createAndCopy')}
          </button>
        </div>
      </form>
    </Dialog>
  );
};

/** Accounts, only for the author. The server does not answer anybody else */
export const AdminPage = () => {
  const t = useT();
  const lang = useLang();
  const me = useAccount((s) => s.account);
  const [rows, setRows] = useState<readonly AccountRow[]>([]);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [asked, setAsked] = useState<{ readonly what: 'password' | 'remove'; readonly row: AccountRow | null } | null>(
    null,
  );
  const table = useRef<HTMLDivElement>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      setRows(await listAccounts());
      setProblem(null);
    } catch (error) {
      setProblem(TROUBLES[troubleOf(error)]);
    }
  }, []);
  useEffect(() => void reload(), [reload]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent): void => {
      if (!(e.target as Element).closest('.admin-menu, .admin-dots')) setOpen(null);
    };
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  }, [open]);

  const act = (work: Promise<void>): void => {
    setOpen(null);
    void work.then(reload, (error) => setProblem(TROUBLES[troubleOf(error)]));
  };
  const copy = async (): Promise<void> => {
    const full = (await copyAll()).filter((a) => a.circuits.length > 0);
    if (full.length === 0) return say('noCircuitsYet');
    for (const { login, circuits } of full)
      download(
        writeCollection(circuits),
        fileName(`PistonPad ${login} ${new Date().toISOString().slice(0, 10)}`, EXTENSION),
        'application/json',
      );
  };

  if (!me?.isAdmin) return <Top title={t('manage')} />;
  const bytes = rows.reduce((sum, r) => sum + r.bytes, 0);
  const visited = rows.filter((r) => r.last_sign_in_at && Date.now() - Date.parse(r.last_sign_in_at) < WEEK).length;
  const number = (name: MessageKey, value: string) => (
    <div>
      <dt>{t(name)}</dt>
      <dd>{value}</dd>
    </div>
  );
  return (
    <div className="stored admin">
      <Top title={t('account')} />
      <main>
        <div className="admin-top">
          <h1>{t('manage')}</h1>
          <button type="button" className="main" onClick={() => setAsked({ what: 'password', row: null })}>
            <Icon name="plus" size={20} />
            {t('createAccount')}
          </button>
        </div>
        <dl className="admin-numbers">
          {number('accountsCount', String(rows.length))}
          {number('visitedWeek', String(visited))}
          {number('databaseHolds', t('ofMegabytes', megabytes(bytes, lang), DATABASE_BYTES / 1024 / 1024))}
        </dl>
        <div className="admin-tools">
          <label className="with-buttons none">
            <Icon name="search" size={20} />
            <input
              className="text"
              type="search"
              aria-label={t('findLogin')}
              placeholder={t('findLogin')}
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="plain"
            onClick={() => void copy().catch((error) => setProblem(TROUBLES[troubleOf(error)]))}
          >
            <Icon name="download" size={20} />
            {t('databaseCopy')}
          </button>
        </div>
        {problem && (
          <p className="problem" role="alert">
            {t(problem)}
          </p>
        )}
        <div className="admin-table" ref={table}>
          <table>
            <thead>
              <tr>
                <th>{t('login')}</th>
                <th>{t('circuitsColumn')}</th>
                <th>{t('sizeColumn')}</th>
                <th>{t('lastVisit')}</th>
                <th aria-label={t('actionsFor', '')} />
              </tr>
            </thead>
            <tbody>
              {rows
                .filter((r) => r.login.includes(find.trim().toLowerCase()))
                .map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Face login={r.login} picture={r.picture} />
                      <strong>{r.login}</strong>
                      {r.id === me.id && <em>{t('itIsYou')}</em>}
                      {r.closed && <em className="shut">{t('isClosed')}</em>}
                    </td>
                    <td>{r.circuits}</td>
                    <td>{t('ofMegabytes', megabytes(r.bytes, lang), 10)}</td>
                    <td>
                      {r.last_sign_in_at
                        ? new Date(r.last_sign_in_at).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' })
                        : t('never')}
                    </td>
                    <td>
                      {!r.is_admin && (
                        <button
                          type="button"
                          className="admin-dots"
                          aria-label={t('actionsFor', r.login)}
                          aria-expanded={open === r.id}
                          onClick={() => setOpen(open === r.id ? null : r.id)}
                        >
                          <Icon name="dots" />
                        </button>
                      )}
                      {open === r.id && (
                        <div className="admin-menu">
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(null);
                              setAsked({ what: 'password', row: r });
                            }}
                          >
                            {t('giveNewPassword')}
                          </button>
                          <button type="button" onClick={() => act(closeAccount(r.id, !r.closed))}>
                            {t(r.closed ? 'openAccount' : 'closeAccount')}
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => {
                              setOpen(null);
                              setAsked({ what: 'remove', row: r });
                            }}
                          >
                            {t('deleteAccount')}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </main>
      {asked?.what === 'password' && (
        <PasswordWindow
          row={asked.row}
          onClose={() => setAsked(null)}
          onDone={() => {
            setAsked(null);
            void reload();
          }}
        />
      )}
      {asked?.what === 'remove' && asked.row && (
        <Dialog title={t('deleteAccountAsk')} onClose={() => setAsked(null)}>
          <p>{t('removeAccountAsk', asked.row.login)}</p>
          <div className="dialog-end">
            <button type="button" className="plain" onClick={() => setAsked(null)}>
              {t('cancel')}
            </button>
            <button
              type="button"
              className="main danger"
              onClick={() => {
                if (asked.row) act(removeAccount(asked.row.id));
                setAsked(null);
              }}
            >
              {t('delete')}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
};
