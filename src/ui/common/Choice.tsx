import { useId, useRef } from 'react';
import { Icon } from './Icon.tsx';
import { type Option, OptionList } from './OptionList.tsx';

/** A list to choose from: looks the same in every browser and can show pictures, a plain <select> cannot */
export const Choice = <T extends string>({
  label,
  value,
  options,
  onChange,
  text,
  className = '',
  onPoint,
}: {
  readonly label: string;
  readonly value: T;
  readonly options: readonly Option<T>[];
  readonly onChange: (value: T) => void;
  /** Shown on the button instead of the chosen option */
  readonly text?: string;
  readonly className?: string;
  readonly onPoint?: (value: T | null) => void;
}) => {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const chosen = options.find((o) => o.value === value);
  return (
    <div className={`choice ${className}`}>
      <button
        ref={button}
        type="button"
        className="choice-button"
        aria-haspopup="listbox"
        aria-label={`${label}: ${text ?? chosen?.label ?? ''}`}
        popoverTarget={id}
      >
        {chosen?.picture}
        <span style={chosen?.family ? { fontFamily: chosen.family } : undefined}>{text ?? chosen?.label ?? '—'}</span>
        <Icon name="down" size={16} />
      </button>
      <OptionList
        id={id}
        label={label}
        value={value}
        options={options}
        onChange={onChange}
        onPoint={onPoint}
        anchor={button}
      />
    </div>
  );
};
