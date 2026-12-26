import { fromBar, pressureName, toBar } from '../../circuit/units.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';
import { NumberInput } from './NumberInput.tsx';

/** A pressure is kept in bar and typed in the unit the user has chosen */
export const PressureInput = ({
  label,
  value,
  onChange,
}: {
  readonly label: Extract<MessageKey, 'pressureBar' | 'circuitPressure' | 'airPressure' | 'oilPressure'>;
  readonly value: number;
  readonly onChange: (bar: number) => void;
}) => {
  const t = useT();
  const lang = useLang();
  const unit = usePrefs((s) => s.pressureUnit);
  return (
    <NumberInput
      label={t(label, pressureName(unit, lang))}
      value={fromBar(value, unit)}
      max={fromBar(1000, unit)}
      onChange={(v) => onChange(toBar(v, unit))}
    />
  );
};
