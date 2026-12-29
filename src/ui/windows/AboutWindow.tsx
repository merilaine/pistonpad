import { version } from '../../../package.json';
import { Dialog } from '../common/Dialog.tsx';
import { Icon } from '../common/Icon.tsx';
import { REPOSITORY } from '../common/site.ts';
import { setDialog } from '../state/editor.ts';
import { useT } from '../state/text.ts';

const close = (): void => setDialog(null);

export const AboutWindow = () => {
  const t = useT();
  return (
    <Dialog title="PistonPad" onClose={close}>
      <p>{t('aboutText')}</p>
      <p className="outside-links">
        <a href={REPOSITORY} target="_blank" rel="noreferrer">
          {t('sourceCode')}
          <Icon name="outside" size={16} />
        </a>
        <a href={`${REPOSITORY}/issues`} target="_blank" rel="noreferrer">
          {t('reportProblem')}
          <Icon name="outside" size={16} />
        </a>
      </p>
      <p className="faint">{t('version', version)}</p>
      <div className="dialog-end">
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};
