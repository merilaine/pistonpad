import { useEditor } from '../state/editor.ts';
import { AboutWindow } from './AboutWindow.tsx';
import { HotkeysWindow } from './HotkeysWindow.tsx';
import { OwnPartWindow } from './OwnPartWindow.tsx';
import { PartWindow } from './PartWindow.tsx';
import { PdfWindow } from './PdfWindow.tsx';
import { SettingsWindow } from './SettingsWindow.tsx';
import { StampWindow } from './StampWindow.tsx';

/** The window that is open now */
export const Windows = () => {
  const dialog = useEditor((s) => s.dialog);
  switch (dialog) {
    case 'settings':
      return <SettingsWindow />;
    case 'about':
      return <AboutWindow />;
    case 'hotkeys':
      return <HotkeysWindow />;
    case 'stamp':
      return <StampWindow />;
    case 'pdf':
      return <PdfWindow />;
    case 'part':
      return <PartWindow />;
    case 'own':
      return <OwnPartWindow />;
    default:
      return null;
  }
};
