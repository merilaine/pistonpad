import { useState } from 'react';
import picture from '../../assets/sign-in.svg';
import type { MessageKey } from '../../i18n/index.ts';
import { Icon } from '../common/Icon.tsx';
import { LangChoice } from '../common/LangChoice.tsx';
import { signIn } from '../state/account.ts';
import { goTo, useEditor } from '../state/editor.ts';
import { useT } from '../state/text.ts';
import { PasswordField } from './PasswordField.tsx';

export const SignInPage = () => {
  const t = useT();
  const back = useEditor((s) => s.back);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (): Promise<void> => {
    if (busy || !login.trim() || !password) return;
    setBusy(true);
    setProblem(null);
    const wrong = await signIn(login, password);
    if (wrong) {
      setProblem(wrong);
      setBusy(false);
    }
  };
  const wrong = problem === 'wrongLogin';
  return (
    <div className="sign-in">
      <aside>
        <span className="logo">
          <img src="./icon.svg" alt="" width={44} height={44} />
          PistonPad
        </span>
        <p>{t('signInLead')}</p>
        <img src={picture} alt="" />
      </aside>
      <main>
        <LangChoice />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <h1>{t('signInTitle')}</h1>
          <label className="big-field">
            <span className="with-buttons none">
              <Icon name="person" />
              <input
                className="text"
                // biome-ignore lint/a11y/noAutofocus: the page has nothing else to do
                autoFocus
                aria-label={t('login')}
                aria-invalid={wrong || undefined}
                placeholder={t('login')}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={40}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
              />
            </span>
          </label>
          <PasswordField
            inside
            label={t('password')}
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            wrong={wrong}
          />
          {problem && (
            <p className="problem" role="alert">
              {t(problem)}
            </p>
          )}
          <button type="submit" className="main" disabled={busy}>
            {t('signIn')}
          </button>
          <p className="faint">{t('signInNote')}</p>
          <button type="button" className="plain" onClick={() => goTo(back === 'editor' ? 'editor' : 'start')}>
            <Icon name="computer" />
            {t('withoutAccount')}
          </button>
          <button type="button" className="words" onClick={() => goTo('stored')}>
            {t('whatIsStored')}
          </button>
        </form>
      </main>
    </div>
  );
};
