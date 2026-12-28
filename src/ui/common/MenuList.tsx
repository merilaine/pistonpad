import type { MessageKey } from '../../i18n/index.ts';
import { useKeyNames } from '../state/keys.ts';
import { useT } from '../state/text.ts';
import { Icon } from './Icon.tsx';

export interface MenuItem {
  readonly key: MessageKey;
  /** What stands in the text of the command, the name of a sheet */
  readonly of?: string;
  readonly hotkey?: string;
  readonly run: () => void;
  readonly off?: boolean;
  readonly checked?: boolean;
  /** A line above the command */
  readonly line?: boolean;
}

/** Commands of a menu: the same list in the header and under the right mouse button */
export const MenuList = ({
  label,
  items,
  onDone,
}: {
  readonly label: string;
  readonly items: readonly MenuItem[];
  readonly onDone: () => void;
}) => {
  const t = useT();
  const keyName = useKeyNames();
  return (
    <div className="menu-list" role="menu" aria-label={label}>
      {items.map((i) => (
        <button
          key={`${i.key}${i.of ?? ''}`}
          type="button"
          role="menuitem"
          className={i.line ? 'line' : undefined}
          disabled={i.off}
          onClick={() => {
            onDone();
            i.run();
          }}
        >
          <span className="tick">{i.checked && <Icon name="check" size={16} />}</span>
          <span>{i.of === undefined ? t(i.key) : t(i.key, i.of)}</span>
          <kbd>{i.hotkey && keyName(i.hotkey)}</kbd>
        </button>
      ))}
    </div>
  );
};
