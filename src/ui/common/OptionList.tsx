import { type KeyboardEvent, type ReactNode, type RefObject, useRef } from 'react';
import { Icon } from './Icon.tsx';
import { windowOf } from './windowOf.ts';

export interface Option<T extends string> {
  readonly value: T;
  readonly label: string;
  /** Small drawing before the name */
  readonly picture?: ReactNode;
  /** Pale words after the name */
  readonly note?: string;
  /** Font of the name */
  readonly family?: string;
}

/** The list that opens under a button or a field, or above it when there is no room */
export const OptionList = <T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  anchor,
  takesFocus = true,
  empty,
  onPoint,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: T;
  readonly options: readonly Option<T>[];
  readonly onChange: (value: T) => void;
  /** Element the list belongs to */
  readonly anchor: RefObject<HTMLElement | null>;
  /** false for a field: the cursor stays in it */
  readonly takesFocus?: boolean;
  /** Said instead of the list when there is nothing to choose from */
  readonly empty?: string;
  /** The mouse or the keyboard stands on an option, null when it leaves the list */
  readonly onPoint?: ((value: T | null) => void) | undefined;
}) => {
  const list = useRef<HTMLDivElement>(null);
  const picked = useRef(false);

  const place = (): void => {
    const [b, l] = [anchor.current?.getBoundingClientRect(), list.current];
    if (!b || !l) return;
    const { innerHeight, innerWidth } = windowOf(l);
    const below = innerHeight - b.bottom - 14;
    const above = b.top - 14;
    const wanted = Math.min(l.scrollHeight + 2, 420);
    const under = below >= wanted || below >= above;
    l.style.minWidth = `${b.width}px`;
    l.style.maxHeight = `${Math.min(wanted, under ? below : above)}px`;
    l.style.left = `${Math.max(8, Math.min(b.left, innerWidth - l.offsetWidth - 8))}px`;
    l.style.top = under ? `${b.bottom + 6}px` : '';
    l.style.bottom = under ? '' : `${innerHeight - b.top + 6}px`;
  };

  const move = (e: KeyboardEvent): void => {
    const items = [...(list.current?.querySelectorAll('button') ?? [])];
    const now = items.indexOf(list.current?.ownerDocument.activeElement as HTMLButtonElement);
    const next = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    items[(next + items.length) % items.length]?.focus();
  };

  return (
    <div
      ref={list}
      id={id}
      className="choice-list"
      role="listbox"
      aria-label={label}
      popover="auto"
      tabIndex={-1}
      onKeyDown={move}
      onToggle={(e) => {
        if (e.newState !== 'open') {
          // after a choice the caller decides what stays shown
          if (!picked.current) onPoint?.(null);
          return;
        }
        picked.current = false;
        place();
        if (!takesFocus) return;
        const items = [...(list.current?.querySelectorAll('button') ?? [])];
        (items.find((i) => i.getAttribute('aria-selected') === 'true') ?? items[0])?.focus({ preventScroll: true });
      }}
    >
      {options.length === 0 && empty && <p className="choice-empty">{empty}</p>}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="option"
          aria-selected={o.value === value}
          onPointerEnter={() => onPoint?.(o.value)}
          onFocus={() => onPoint?.(o.value)}
          onClick={() => {
            picked.current = true;
            list.current?.hidePopover();
            anchor.current?.focus();
            onChange(o.value);
          }}
        >
          {o.picture}
          <span style={o.family ? { fontFamily: o.family } : undefined}>
            {o.label}
            {o.note && <small>{o.note}</small>}
          </span>
          {o.value === value && <Icon name="check" size={16} />}
        </button>
      ))}
    </div>
  );
};
