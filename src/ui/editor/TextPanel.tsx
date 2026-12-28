import type { ReactNode } from 'react';
import { FILL_COLOURS, LINE_COLOURS } from '../../circuit/colours.ts';
import { FONT_FAMILIES } from '../../circuit/textFigure.ts';
import { type Figure, TEXT_FONTS, type TextAlign, type TextFont, type TextStyle } from '../../circuit/types.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Choice } from '../common/Choice.tsx';
import { ColourChoice, useColours } from '../common/ColourChoice.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import { SizeInput } from '../common/SizeInput.tsx';
import { useKeyNames } from '../state/keys.ts';
import { useT } from '../state/text.ts';
import { restyle } from '../state/texts.ts';

const FONT_NAMES: Readonly<Record<TextFont, MessageKey>> = {
  onest: 'fontOnest',
  condensed: 'fontCondensed',
  serif: 'fontSerif',
  mono: 'fontMono',
  hand: 'fontHand',
};

/** Letters on the buttons look like what they do */
const LOOKS: readonly (readonly ['bold' | 'italic' | 'underline' | 'strike', MessageKey, string, string])[] = [
  ['bold', 'textBold', 'Ctrl+B', 'b'],
  ['italic', 'textItalic', 'Ctrl+I', 'i'],
  ['underline', 'textUnderline', 'Ctrl+U', 'u'],
  ['strike', 'textStrike', '', 's'],
];
const LETTERS: Readonly<Record<string, ReactNode>> = {
  b: <b>Ж</b>,
  i: <i>К</i>,
  u: <u>Ч</u>,
  s: <s>З</s>,
};
const LATIN: Readonly<Record<string, ReactNode>> = { b: <b>B</b>, i: <i>I</i>, u: <u>U</u>, s: <s>S</s> };

const ALIGNS: readonly (readonly [TextAlign, MessageKey, string])[] = [
  ['left', 'alignLeft', 'M3 5h16M3 11h10M3 17h13'],
  ['center', 'alignCenter', 'M3 5h16M6 11h10M4.5 17h13'],
  ['right', 'alignRight', 'M3 5h16M9 11h10M6 17h13'],
];

/** Everything that can be changed in a text on the sheet */
export const TextPanel = ({ figure, russian }: { readonly figure: Figure; readonly russian: boolean }) => {
  const t = useT();
  const keyName = useKeyNames();
  const lines = useColours(LINE_COLOURS);
  const fills = useColours(FILL_COLOURS);
  const style = figure.style ?? {};
  const set = (values: TextStyle, tag = ''): void => restyle(figure.id, { style: values }, tag);
  return (
    <>
      <div className="fields">
        <div className="field wide">
          {t('textFont')}
          <Choice<TextFont>
            label={t('textFont')}
            value={style.font ?? 'onest'}
            options={TEXT_FONTS.map((f) => ({ value: f, label: t(FONT_NAMES[f]), family: FONT_FAMILIES[f] }))}
            onChange={(font) => set({ font })}
          />
        </div>
        <SizeInput
          label={t('textSize')}
          valueMm={figure.sizeMm}
          minMm={1}
          maxMm={100}
          onChange={(v) => restyle(figure.id, { sizeMm: v }, 'size')}
        />
        <NumberInput
          label={t('textSpacing')}
          value={style.spacing ?? 1.3}
          min={0.8}
          max={4}
          onChange={(spacing) => set({ spacing }, 'spacing')}
        />
      </div>
      <div className="text-buttons">
        {/* biome-ignore lint/a11y/useSemanticElements: buttons that change the letters */}
        <div className="switch" role="group" aria-label={t('textLook')}>
          {LOOKS.map(([key, name, hotkey, letter]) => (
            <button
              key={key}
              type="button"
              aria-pressed={style[key] ?? false}
              aria-label={t(name)}
              title={hotkey ? `${t(name)}  ${keyName(hotkey)}` : t(name)}
              onClick={() => set({ [key]: !style[key] })}
            >
              {(russian ? LETTERS : LATIN)[letter]}
            </button>
          ))}
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: buttons that choose one side */}
        <div className="switch" role="group" aria-label={t('textAlign')}>
          {ALIGNS.map(([align, name, d]) => (
            <button
              key={align}
              type="button"
              aria-pressed={(style.align ?? 'left') === align}
              aria-label={t(name)}
              title={t(name)}
              onClick={() => set({ align })}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 22 22"
                stroke="currentColor"
                strokeWidth="1.9"
                aria-hidden="true"
              >
                <path d={d} />
              </svg>
            </button>
          ))}
        </div>
      </div>
      <div className="fields">
        <div className="field">
          {t('colour')}
          <ColourChoice
            label={t('colour')}
            value={figure.stroke}
            options={lines}
            onChange={(stroke) => restyle(figure.id, { stroke }, 'stroke')}
          />
        </div>
        <NumberInput
          label={t('textAngle')}
          value={style.angle ?? 0}
          max={360}
          onChange={(angle) => set({ angle: angle % 360 }, 'angle')}
        />
      </div>
      <div className="row">
        <label className="check">
          <input type="checkbox" checked={style.framed ?? false} onChange={(e) => set({ framed: e.target.checked })} />
          {t('textFrame')}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={figure.fill !== ''}
            onChange={(e) => restyle(figure.id, { fill: e.target.checked ? '#FFF3B0' : '' })}
          />
          {t('textBackground')}
        </label>
        {figure.fill && (
          <ColourChoice
            label={t('textBackground')}
            value={figure.fill}
            options={fills}
            onChange={(fill) => restyle(figure.id, { fill }, 'fill')}
          />
        )}
      </div>
    </>
  );
};
