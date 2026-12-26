import { useRef } from 'react';
import type { NamedColour } from '../../circuit/colours.ts';
import { useLang, useT } from '../state/text.ts';
import { Choice } from './Choice.tsx';
import type { Option } from './OptionList.tsx';

const OWN = 'own';

export const Dot = ({ colour }: { readonly colour: string }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="10" r="8.4" fill={colour} stroke="#8A9AA1" strokeWidth="1.2" />
  </svg>
);

/** Options for colours with names */
export const useColours = (colours: readonly NamedColour[]): readonly Option<string>[] => {
  const lang = useLang();
  return colours.map((c) => ({ value: c.value, label: c.names[lang], picture: <Dot colour={c.value} /> }));
};

/** A colour by its name with a small sample, or any other one from the window of the browser */
export const ColourChoice = ({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly Option<string>[];
  readonly onChange: (value: string) => void;
}) => {
  const t = useT();
  const any = useRef<HTMLInputElement>(null);
  const known = options.some((o) => o.value === value);
  return (
    <div className="colour-choice">
      <Choice
        label={label}
        value={known ? value : OWN}
        {...(known ? {} : { text: value.toUpperCase() })}
        options={[
          ...options,
          { value: OWN, label: t('ownColour'), ...(known ? {} : { picture: <Dot colour={value} /> }) },
        ]}
        onChange={(v) => {
          if (v === OWN) any.current?.click();
          else onChange(v);
        }}
      />
      <input
        ref={any}
        type="color"
        tabIndex={-1}
        aria-label={`${label}: ${t('ownColour')}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
};
