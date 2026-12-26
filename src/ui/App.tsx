import { type CSSProperties, useEffect } from 'react';
import { Notice } from './common/Notice.tsx';
import { Editor } from './editor/Editor.tsx';
import { AllParts } from './help/AllParts.tsx';
import { Guide } from './help/Guide.tsx';
import { Start } from './start/Start.tsx';
import { listenToClipboard } from './state/clipboard.ts';
import { saveNow, useEditor } from './state/editor.ts';
import { onKey } from './state/hotkeys.ts';
import { usePrefs } from './state/prefs.ts';
import { Study } from './study/Study.tsx';
import { CircuitSetup } from './windows/CircuitSetup.tsx';
import { Windows } from './windows/Windows.tsx';

export const App = () => {
  const screen = useEditor((s) => s.screen);
  const domain = useEditor((s) => s.circuit.domain);
  const lang = usePrefs((s) => s.lang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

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

  const oil = domain === 'hydraulic' && screen !== 'start';
  const colours = { '--accent': oil ? '#A8430B' : '#1259C3', '--tint': oil ? '#FBEFE8' : '#EAF1FC' } as CSSProperties;
  return (
    <div className="app" style={colours}>
      {screen === 'start' && <Start />}
      {screen === 'project' && <CircuitSetup />}
      {screen === 'editor' && <Editor />}
      {screen === 'guide' && <Guide />}
      {screen === 'parts' && <AllParts />}
      {screen === 'study' && <Study />}
      <Windows />
      <Notice />
    </div>
  );
};
