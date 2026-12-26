import { useId, useRef } from 'react';
import { useT } from '../state/text.ts';
import { Icon } from './Icon.tsx';
import { type Option, OptionList } from './OptionList.tsx';

/** A name that can be written, or chosen from the names that are already on the sheet */
export const NameInput = ({
  label,
  value,
  options,
  empty,
  placeholder,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly Option<string>[];
  /** Said in the list when there is nothing on the sheet yet */
  readonly empty: string;
  readonly placeholder?: string;
  readonly onChange: (value: string) => void;
}) => {
  const t = useT();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const list = (): HTMLElement | null => document.getElementById(id);
  return (
    <div className="name-input">
      <input
        ref={field}
        className="text"
        role="combobox"
        aria-label={label}
        aria-expanded="false"
        aria-controls={id}
        value={value}
        placeholder={placeholder}
        maxLength={60}
        onChange={(e) => onChange(e.target.value)}
        onClick={() => {
          if (options.length > 0) list()?.showPopover();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' || options.length === 0) return;
          e.preventDefault();
          list()?.showPopover();
          list()?.querySelector('button')?.focus();
        }}
      />
      <button type="button" aria-label={t('chooseName')} title={t('chooseName')} popoverTarget={id}>
        <Icon name="down" size={16} />
      </button>
      <OptionList
        id={id}
        label={label}
        value={value}
        options={options}
        onChange={onChange}
        anchor={field}
        takesFocus={false}
        empty={empty}
      />
    </div>
  );
};
