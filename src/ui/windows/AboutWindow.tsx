import { version } from '../../../package.json';
import { Dialog } from '../common/Dialog.tsx';
import { setDialog } from '../state/editor.ts';
import { useT } from '../state/text.ts';

const close = (): void => setDialog(null);

export const AboutWindow = () => {
  const t = useT();
  return (
    <Dialog title="PistonPad" onClose={close}>
      <p>{t('aboutText')}</p>
      <p className="faint">{t('version', version)}</p>
      <div className="dialog-end">
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};
