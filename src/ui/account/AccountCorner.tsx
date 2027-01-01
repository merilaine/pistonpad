import { useEffect, useRef, useState } from 'react';
import { ACCOUNT_BYTES } from '../../account/circuits.ts';
import { hasAccounts } from '../../account/server.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Icon } from '../common/Icon.tsx';
import { useAccount } from '../state/accountStore.ts';
import { goTo, saveNow, setDialog } from '../state/editor.ts';
import { saveAccountCircuits } from '../state/files.ts';
import { listKept } from '../state/keep.ts';
import { setPrefs, usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';
import { Face } from './Face.tsx';

/** A small circuit is not nothing, so it counts as 0.1 */
export const megabytes = (bytes: number, lang: string): string =>
  (bytes === 0 ? 0 : Math.max(0.1, bytes / 1024 / 1024)).toLocaleString(lang, { maximumFractionDigits: 1 });

const Menu = ({ onDone }: { readonly onDone: () => void }) => {
  const t = useT();
  const lang = useLang();
  const account = useAccount((s) => s.account);
  const bytes = useAccount((s) => s.bytes);
  const changes = useAccount((s) => s.changes);
  const newPlace = usePrefs((s) => s.newPlace);
  const [count, setCount] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: counted again when something has changed
  useEffect(() => {
    void listKept().then((all) => setCount(all.filter((k) => k.place === 'account').length));
  }, [changes]);
  if (!account) return null;
  const command = (key: MessageKey, run: () => void, className?: string) => (
    <button
      type="button"
      className={className}
      onClick={() => {
        onDone();
        run();
      }}
    >
      {t(key)}
    </button>
  );
  return (
    <section className="corner-menu" aria-label={t('account')}>
      <div className="corner-who">
        <Face {...account} size={44} />
        <div>
          <strong>{account.login}</strong>
          <span>{t('byLogin')}</span>
        </div>
      </div>
      <h3>{t('keepNewIn')}</h3>
      {/* biome-ignore lint/a11y/useSemanticElements: two buttons that switch */}
      <div className="places" role="group" aria-label={t('keepNewIn')}>
        {(['computer', 'account'] as const).map((place) => (
          <button
            key={place}
            type="button"
            aria-pressed={newPlace === place}
            onClick={() => setPrefs({ newPlace: place })}
          >
            {t(place === 'computer' ? 'onComputer' : 'inAccount')}
          </button>
        ))}
      </div>
      <p className="corner-room">
        <span>{t('accountHolds', count)}</span>
        <span>{t('ofMegabytes', megabytes(bytes, lang), ACCOUNT_BYTES / 1024 / 1024)}</span>
      </p>
      <meter max={ACCOUNT_BYTES} value={bytes} aria-label={t('sizeColumn')} />
      <div className="corner-commands">
        {account.isAdmin && command('manage', () => void saveNow().then(() => goTo('admin')))}
        {command('pictureAndPassword', () => setDialog('profile'))}
        {command('downloadAll', () => void saveAccountCircuits())}
        {command('whatIsStored', () => void saveNow().then(() => goTo('stored')))}
        {command('signOut', () => setDialog('signOut'))}
        {!account.isAdmin && command('deleteAccount', () => setDialog('deleteAccount'), 'danger')}
      </div>
    </section>
  );
};

/** The last thing in the corner of every page: who is signed in, or the way in */
export const AccountCorner = ({ named = false }: { readonly named?: boolean }) => {
  const t = useT();
  const account = useAccount((s) => s.account);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent): void => {
      if (!box.current?.contains(e.target as globalThis.Node)) setOpen(false);
    };
    const onEscape = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', onEscape);
    };
  }, [open]);

  if (!hasAccounts) return null;
  if (!account)
    return (
      <button
        type="button"
        className={named ? 'link' : 'corner-in'}
        aria-label={t('signIn')}
        title={named ? undefined : t('signIn')}
        onClick={() => void saveNow().then(() => goTo('signIn'))}
      >
        <Icon name="person" size={named ? 20 : 22} />
        {named && t('signIn')}
      </button>
    );
  return (
    <div ref={box} className="corner">
      <button
        type="button"
        className={named ? 'corner-named' : 'corner-face'}
        aria-expanded={open}
        aria-label={`${t('account')}: ${account.login}`}
        onClick={() => setOpen(!open)}
      >
        <Face {...account} size={named ? 32 : 40} />
        {named && (
          <>
            <span>{account.login}</span>
            <Icon name="down" size={16} />
          </>
        )}
      </button>
      {open && <Menu onDone={() => setOpen(false)} />}
    </div>
  );
};
