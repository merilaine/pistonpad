import { AccountWindow } from '../account/AccountWindows.tsx';
import { useEditor } from '../state/editor.ts';
import { AboutWindow } from './AboutWindow.tsx';
import { BlockWindow } from './BlockWindow.tsx';
import { CommentWindow } from './CommentWindow.tsx';
import { HotkeysWindow } from './HotkeysWindow.tsx';
import { LogoSaveWindow } from './LogoSaveWindow.tsx';
import { LogoWindow } from './LogoWindow.tsx';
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
    case 'block':
      return <BlockWindow />;
    case 'comment':
      return <CommentWindow />;
    case 'logo':
      return <LogoWindow />;
    case 'logoSave':
      return <LogoSaveWindow />;
    case 'own':
      return <OwnPartWindow />;
    case 'signOut':
    case 'deleteAccount':
    case 'profile':
    case 'versions':
    case 'full':
      return <AccountWindow name={dialog} />;
    default:
      return null;
  }
};
