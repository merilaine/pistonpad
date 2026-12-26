import { type ReactNode, useEffect, useRef } from 'react';
import { useT } from '../state/text.ts';
import { Icon } from './Icon.tsx';

export const Dialog = ({
  title,
  onClose,
  wide = false,
  children,
}: {
  readonly title: ReactNode;
  readonly onClose: () => void;
  readonly wide?: boolean;
  readonly children: ReactNode;
}) => {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // the browser would choose the cross
    dialog?.querySelector<HTMLInputElement>('[data-first]')?.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-top">
          <h2>{title}</h2>
          <button type="button" className="close" aria-label={t('close')} onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
};
