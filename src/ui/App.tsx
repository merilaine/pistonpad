import { useEffect } from 'react';
import { AdminPage } from './account/AdminPage.tsx';
import { SignInPage } from './account/SignInPage.tsx';
import { StoredPage } from './account/StoredPage.tsx';
import { coloursOf } from './common/colours.ts';
import { Notice } from './common/Notice.tsx';
import { Editor } from './editor/Editor.tsx';
import { AllParts } from './help/AllParts.tsx';
import { Guide } from './help/Guide.tsx';
import { Start } from './start/Start.tsx';
import { watchAccount } from './state/account.ts';
import { listenToClipboard } from './state/clipboard.ts';
import { watchDesktop } from './state/desktop.ts';
import { saveNow, useEditor } from './state/editor.ts';
import { onKey } from './state/hotkeys.ts';
import { usePrefs } from './state/prefs.ts';
import { Study } from './study/Study.tsx';
import { CircuitSetup } from './windows/CircuitSetup.tsx';
import { Windows } from './windows/Windows.tsx';

/** Pages that belong to no circuit */
const NEUTRAL: ReadonlySet<string> = new Set(['start', 'signIn', 'stored', 'admin']);

export const App = () => {
  const screen = useEditor((s) => s.screen);
  const domain = useEditor((s) => s.circuit.domain);
  const lang = usePrefs((s) => s.lang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => watchAccount(), []);
  useEffect(() => watchDesktop(), []);

  useEffect(() => {
    // the last changes are kept even when the page is closed at once
    const leave = (): void => void saveNow();
    window.addEventListener('keydown', onKey);
    const stopClipboard = listenToClipboard();
    document.addEventListener('visibilitychange', leave);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopClipboard();
      document.removeEventListener('visibilitychange', leave);
    };
  }, []);

  return (
    <div className="app" style={coloursOf(NEUTRAL.has(screen) ? undefined : domain)}>
      {screen === 'start' && <Start />}
      {screen === 'project' && <CircuitSetup />}
      {screen === 'editor' && <Editor />}
      {screen === 'guide' && <Guide />}
      {screen === 'parts' && <AllParts />}
      {screen === 'study' && <Study />}
      {screen === 'signIn' && <SignInPage />}
      {screen === 'stored' && <StoredPage />}
      {screen === 'admin' && <AdminPage />}
      <Windows />
      <Notice />
    </div>
  );
};
