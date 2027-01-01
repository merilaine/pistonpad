import { useEffect, useRef, useState } from 'react';
import { type Cached, oneCached } from '../../account/cache.ts';
import { ACCOUNT_BYTES, type Answer } from '../../account/circuits.ts';
import { LEAST_PASSWORD } from '../../account/session.ts';
import { titleOf } from '../../circuit/defaults.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Dialog } from '../common/Dialog.tsx';
import { Icon } from '../common/Icon.tsx';
import { answerVersion, changePassword, changePicture, deleteAccount, signOut, stillUnsent } from '../state/account.ts';
import { useAccount } from '../state/accountStore.ts';
import { goTo, saveNow, say, setDialog, useEditor } from '../state/editor.ts';
import { saveAccountCircuits } from '../state/files.ts';
import { listKept } from '../state/keep.ts';
import { useLang, useT } from '../state/text.ts';
import { megabytes } from './AccountCorner.tsx';
import { type Cut, cutPicture, middleCut } from './cut.ts';
import { Face } from './Face.tsx';
import { PasswordField } from './PasswordField.tsx';
import { PictureCut } from './PictureCut.tsx';

const close = (): void => setDialog(null);

const SignOutWindow = () => {
  const t = useT();
  const [clean, setClean] = useState(true);
  const [unsent, setUnsent] = useState(0);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    void stillUnsent()
      .then(setUnsent)
      .finally(() => setBusy(false));
  }, []);
  return (
    <Dialog title={t('signOutAsk')} onClose={close}>
      <p>{t('signOutText')}</p>
      <label className="check big">
        <input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} />
        <span>
          {t('cleanComputer')}
          <small>{t('cleanHint')}</small>
        </span>
      </label>
      {clean && unsent > 0 && (
        <p className="problem" role="alert">
          {t('unsentWarning', unsent)}
        </p>
      )}
      <div className="dialog-end">
        <button type="button" className="plain" onClick={close}>
          {t('cancel')}
        </button>
        <button type="button" className="main" disabled={busy} onClick={() => void signOut(clean)}>
          {t('signOut')}
        </button>
      </div>
    </Dialog>
  );
};

const DeleteAccountWindow = () => {
  const t = useT();
  const lang = useLang();
  const bytes = useAccount((s) => s.bytes);
  const [count, setCount] = useState(0);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  useEffect(() => {
    void listKept().then((all) => setCount(all.filter((k) => k.place === 'account').length));
  }, []);
  return (
    <Dialog title={t('deleteAccountAsk')} onClose={close}>
      <p>{t('deleteAccountText')}</p>
      {count > 0 && (
        <div className="lost">
          <span>
            <strong>{t('accountHolds', count)}</strong>
            {t('ofMegabytes', megabytes(bytes, lang), ACCOUNT_BYTES / 1024 / 1024)}
          </span>
          <button type="button" className="words" onClick={() => void saveAccountCircuits()}>
            <Icon name="download" size={20} />
            {t('download')}
          </button>
        </div>
      )}
      {problem && (
        <p className="problem" role="alert">
          {t(problem)}
        </p>
      )}
      <div className="dialog-end">
        <button type="button" className="plain" onClick={close}>
          {t('cancel')}
        </button>
        <button type="button" className="main danger" onClick={() => void deleteAccount().then(setProblem)}>
          {t('delete')}
        </button>
      </div>
    </Dialog>
  );
};

const ProfileWindow = () => {
  const t = useT();
  const account = useAccount((s) => s.account);
  const [kept, setKept] = useState(account?.picture ?? null);
  const [chosen, setChosen] = useState<{ readonly image: ImageBitmap; readonly cut: Cut } | null>(null);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  if (!account) return null;
  const save = async (): Promise<void> => {
    if (first && first.length < LEAST_PASSWORD) return setProblem('passwordShort');
    if (first !== second) return setProblem('passwordsDiffer');
    setBusy(true);
    const picture = chosen ? cutPicture(chosen.image, chosen.cut) : kept;
    const wrong =
      (picture === account.picture ? null : await changePicture(picture)) ??
      (first ? await changePassword(first) : null);
    setBusy(false);
    if (wrong) return setProblem(wrong);
    close();
    if (first || picture !== account.picture) say('changed');
  };
  return (
    <Dialog title={t('pictureAndPassword')} onClose={close}>
      <form
        className="profile"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {/* lets the browser put the new password to the right login */}
        <input type="text" autoComplete="username" value={account.login} readOnly hidden />
        {chosen && (
          <PictureCut image={chosen.image} cut={chosen.cut} onChange={(cut) => setChosen({ ...chosen, cut })} />
        )}
        <div className="profile-face">
          {!chosen && <Face login={account.login} picture={kept} size={76} />}
          <div>
            <button type="button" className="plain" onClick={() => file.current?.click()}>
              {t(chosen ? 'anotherPicture' : 'choosePicture')}
            </button>
            {(chosen || kept) && (
              <button
                type="button"
                className="words"
                onClick={() => {
                  setChosen(null);
                  setKept(null);
                }}
              >
                {t('removePicture')}
              </button>
            )}
            {!chosen && <small>{t('pictureHint')}</small>}
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            aria-label={t('choosePicture')}
            onChange={(e) => {
              const [picked] = e.target.files ?? [];
              e.target.value = '';
              if (picked)
                void createImageBitmap(picked).then(
                  (image) => {
                    setChosen({ image, cut: middleCut(image) });
                    setProblem(null);
                  },
                  () => setProblem('errPicture'),
                );
            }}
          />
        </div>
        <PasswordField label={t('newPasswordLabel')} value={first} onChange={setFirst} autoComplete="new-password" />
        <PasswordField label={t('newPasswordAgain')} value={second} onChange={setSecond} autoComplete="new-password" />
        {problem && (
          <p className="problem" role="alert">
            {t(problem)}
          </p>
        )}
        <div className="dialog-end">
          <button type="button" className="plain" onClick={close}>
            {t('cancel')}
          </button>
          <button type="submit" className="main" disabled={busy}>
            {t('keepIt')}
          </button>
        </div>
      </form>
    </Dialog>
  );
};

const VersionsWindow = () => {
  const t = useT();
  const lang = useLang();
  const account = useAccount((s) => s.account);
  const asked = useAccount((s) => s.asked);
  const [kept, setKept] = useState<Cached>();
  const [chosen, setChosen] = useState<Answer>('here');
  useEffect(() => {
    if (account && asked) void saveNow().then(() => oneCached(account.id, asked).then(setKept));
  }, [account, asked]);
  if (!kept?.other) return null;
  const name = titleOf(kept.circuit, lang);
  const card = (answer: Answer, title: MessageKey, at: number, parts: number) => (
    <button type="button" aria-pressed={chosen === answer} onClick={() => setChosen(answer)}>
      <strong>{t(title)}</strong>
      <span>{new Date(at).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' })}</span>
      <span>{t('partsCount', parts)}</span>
    </button>
  );
  const answer = (what: Answer): void => void answerVersion(what, `${name} (${t('fromHere')})`);
  return (
    <Dialog title={t('versionsAsk')} onClose={close}>
      <p>{t('versionsText', name)}</p>
      <div className="versions">
        {card('here', 'versionHere', kept.updatedAt, kept.circuit.parts.length)}
        {card('account', 'versionAccount', kept.other.updatedAt, kept.other.circuit.parts.length)}
      </div>
      <div className="dialog-end">
        <button type="button" className="plain" onClick={() => answer('both')}>
          {t('keepBoth')}
        </button>
        <button type="button" className="main" onClick={() => answer(chosen)}>
          {t('keepChosen')}
        </button>
      </div>
    </Dialog>
  );
};

const FullWindow = () => {
  const t = useT();
  const screen = useEditor((s) => s.screen);
  return (
    <Dialog title={t('accountFull')} onClose={close}>
      <p>{t('fullText', ACCOUNT_BYTES / 1024 / 1024)}</p>
      <div className="dialog-end">
        {screen === 'editor' && (
          <button type="button" className="plain" onClick={() => void saveNow().then(() => goTo('start'))}>
            {t('myCircuits')}
          </button>
        )}
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};

export type AccountDialog = 'signOut' | 'deleteAccount' | 'profile' | 'versions' | 'full';

export const AccountWindow = ({ name }: { readonly name: AccountDialog }) => {
  switch (name) {
    case 'signOut':
      return <SignOutWindow />;
    case 'deleteAccount':
      return <DeleteAccountWindow />;
    case 'profile':
      return <ProfileWindow />;
    case 'versions':
      return <VersionsWindow />;
    case 'full':
      return <FullWindow />;
  }
};
