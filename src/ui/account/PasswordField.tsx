import { useState } from 'react';
import { Icon } from '../common/Icon.tsx';
import { useT } from '../state/text.ts';

export const PasswordField = ({
  label,
  value,
  onChange,
  autoComplete,
  inside = false,
  wrong = false,
  children,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly autoComplete: 'current-password' | 'new-password' | 'off';
  /** The label stands in the empty field, with a lock before it */
  readonly inside?: boolean;
  readonly wrong?: boolean;
  /** One more button in the field */
  readonly children?: React.ReactNode;
}) => {
  const t = useT();
  const [seen, setSeen] = useState(false);
  return (
    <label className={inside ? 'big-field' : 'field'}>
      {!inside && <span>{label}</span>}
      <span className={`with-buttons${children ? ' two' : ''}`}>
        {inside && <Icon name="lock" />}
        <input
          className="text"
          type={seen ? 'text' : 'password'}
          aria-label={label}
          aria-invalid={wrong || undefined}
          placeholder={inside ? label : undefined}
          autoComplete={autoComplete}
          maxLength={72}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          aria-label={t(seen ? 'hidePassword' : 'showPassword')}
          title={t(seen ? 'hidePassword' : 'showPassword')}
          aria-pressed={seen}
          onClick={() => setSeen(!seen)}
        >
          <Icon name="eye" />
        </button>
        {children}
      </span>
    </label>
  );
};
