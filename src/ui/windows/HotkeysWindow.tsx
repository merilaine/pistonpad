import { Dialog } from '../common/Dialog.tsx';
import { HotkeyTable } from '../common/HotkeyTable.tsx';
import { setDialog } from '../state/editor.ts';
import { useT } from '../state/text.ts';

const close = (): void => setDialog(null);

export const HotkeysWindow = () => {
  const t = useT();
  return (
    <Dialog title={t('hotkeys')} onClose={close}>
      <HotkeyTable />
    </Dialog>
  );
};
