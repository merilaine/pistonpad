import { useEffect, useState } from 'react';
import { formatNumber } from '../../circuit/labels.ts';
import { useLang } from '../state/text.ts';

/** Number that can be typed with a comma or a point and is stored only when it makes sense */
export const NumberInput = ({
  label,
  value,
  min = 0,
  max = 100000,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly min?: number;
  readonly max?: number;
  readonly onChange: (value: number) => void;
}) => {
  const lang = useLang();
  const shown = formatNumber(value, lang);
  const [text, setText] = useState(shown);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!typing) setText(shown);
  }, [shown, typing]);
  const parsed = Number(text.trim().replace(',', '.'));
  const good = text.trim() !== '' && Number.isFinite(parsed) && parsed >= min && parsed <= max;
  return (
    <label className="field">
      {label}
      <input
        inputMode="decimal"
        value={text}
        aria-invalid={!good}
        onFocus={() => setTyping(true)}
        onBlur={() => {
          setTyping(false);
          setText(shown);
        }}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value.trim().replace(',', '.'));
          if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(v);
        }}
      />
    </label>
  );
};
