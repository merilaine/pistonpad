import { useEffect, useId, useRef, useState } from 'react';
import { formatNumber } from '../../circuit/labels.ts';
import { useLang, useT } from '../state/text.ts';
import { Icon } from './Icon.tsx';
import { OptionList } from './OptionList.tsx';

/** Sizes every text editor offers */
const SIZES = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 96, 128];

/** A pixel is 1/96 of an inch, on paper too */
const PX_MM = 25.4 / 96;
export const mmOf = (px: number): number => Math.round(px * PX_MM * 1000) / 1000;
/** 12.85 is shown as 13, a size like 10.5 stays */
export const pxOf = (mm: number): number => {
  const px = mm / PX_MM;
  return Math.abs(px - Math.round(px)) < 0.2 ? Math.round(px) : Math.round(px * 10) / 10;
};

/** Size of letters in pixels: written, or chosen from a list. It is kept in millimetres */
export const SizeInput = ({
  label,
  valueMm,
  minMm,
  maxMm,
  onChange,
}: {
  readonly label: string;
  readonly valueMm: number;
  readonly minMm: number;
  readonly maxMm: number;
  readonly onChange: (mm: number) => void;
}) => {
  const t = useT();
  const lang = useLang();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const value = pxOf(valueMm);
  const shown = formatNumber(value, lang);
  const [text, setText] = useState(shown);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!typing) setText(shown);
  }, [shown, typing]);
  const fits = (px: number): boolean => mmOf(px) >= minMm && mmOf(px) <= maxMm;
  const read = (written: string): number | undefined => {
    const px = Number(written.trim().replace(',', '.'));
    return written.trim() !== '' && Number.isFinite(px) && fits(px) ? px : undefined;
  };
  const list = (): HTMLElement | null => document.getElementById(id);
  return (
    <div className="field">
      {label}
      <div className="name-input">
        <input
          ref={field}
          className="text"
          role="combobox"
          inputMode="decimal"
          aria-label={label}
          aria-expanded="false"
          aria-controls={id}
          aria-invalid={read(text) === undefined}
          value={text}
          onFocus={(e) => {
            setTyping(true);
            e.currentTarget.select();
          }}
          onBlur={() => {
            setTyping(false);
            setText(shown);
          }}
          onClick={() => list()?.showPopover()}
          onChange={(e) => {
            setText(e.target.value);
            const px = read(e.target.value);
            if (px !== undefined) onChange(mmOf(px));
          }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown') return;
            e.preventDefault();
            list()?.showPopover();
            list()?.querySelector('button')?.focus();
          }}
        />
        <button type="button" aria-label={t('chooseSize')} title={t('chooseSize')} popoverTarget={id}>
          <Icon name="down" size={16} />
        </button>
        <OptionList
          id={id}
          label={label}
          value={String(value)}
          options={SIZES.filter(fits).map((px) => ({ value: String(px), label: String(px) }))}
          onChange={(px) => {
            setText(px);
            onChange(mmOf(Number(px)));
          }}
          anchor={field}
          takesFocus={false}
        />
      </div>
    </div>
  );
};
