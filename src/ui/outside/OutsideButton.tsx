import { createContext, useContext } from 'react';
import { Icon } from '../common/Icon.tsx';
import { bringBack, type OutsideKind, openOutside } from '../state/outside.ts';
import { useT } from '../state/text.ts';

/** Id of the window a part stands in, nothing in the main one */
export const OutsideId = createContext<string | undefined>(undefined);
export const useIsOutside = (): boolean => useContext(OutsideId) !== undefined;

/** Puts a part into a window of its own, and there it brings the part back */
export const OutsideButton = ({ kind }: { readonly kind: OutsideKind }) => {
  const t = useT();
  const id = useContext(OutsideId);
  if (id !== undefined)
    return (
      <button type="button" className="bring-back" title={t('windowBackHow')} onClick={() => bringBack(id)}>
        <Icon name="windowBack" size={17} />
        {t('windowBack')}
      </button>
    );
  return (
    <button
      type="button"
      className="take-out"
      aria-label={t('windowOut')}
      title={t('windowOut')}
      onClick={() => openOutside(kind)}
    >
      <Icon name="window" size={17} />
    </button>
  );
};
