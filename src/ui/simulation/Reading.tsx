import { namePlace, textScale, valueText } from '../../circuit/labels.ts';
import { partBox } from '../../circuit/parts.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import { fromBar, pressureName } from '../../circuit/units.ts';
import type { Lang } from '../../i18n/lang.ts';
import type { PartState } from '../../simulation/types.ts';
import { useEditor } from '../state/editor.ts';
import { usePrefs } from '../state/prefs.ts';
import { useLang } from '../state/text.ts';

type Value = NonNullable<PartState['value']>;

const UNITS: Readonly<Record<Value['unit'], Readonly<Record<Lang, string>>>> = {
  bar: { en: 'bar', ru: 'бар', et: 'bar' },
  V: { en: 'V', ru: 'В', et: 'V' },
  mA: { en: 'mA', ru: 'мА', et: 'mA' },
  A: { en: 'A', ru: 'А', et: 'A' },
  rpm: { en: 'rpm', ru: 'об/мин', et: 'p/min' },
  s: { en: 's', ru: 'с', et: 's' },
  lpm: { en: 'l/min', ru: 'л/мин', et: 'l/min' },
  degC: { en: '°C', ru: '°C', et: '°C' },
  l: { en: 'l', ru: 'л', et: 'l' },
  times: { en: '×', ru: '×', et: '×' },
};
const DIGITS: Readonly<Record<Value['unit'], number>> = {
  bar: 1,
  V: 1,
  mA: 0,
  A: 2,
  s: 1,
  lpm: 0,
  times: 0,
  rpm: 0,
  degC: 1,
  l: 2,
};

/** "5,9 бар", "230,0 В ~" */
export const readingText = ({ amount, unit, ac }: Value, lang: Lang): string => {
  if (unit === 'bar') {
    const own = usePrefs.getState().pressureUnit;
    const digits = own === 'psi' ? 0 : own === 'MPa' ? 2 : 1;
    const shown = Number(fromBar(amount, own).toFixed(digits)) || 0;
    return `${shown.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${pressureName(own, lang)}`;
  }
  // no "-0"
  const rounded = Number(amount.toFixed(DIGITS[unit])) || 0;
  const text = rounded.toLocaleString(lang, {
    minimumFractionDigits: DIGITS[unit],
    maximumFractionDigits: DIGITS[unit],
  });
  return unit === 'times' ? text : `${text} ${UNITS[unit][lang]}${ac ? ' ~' : ''}`;
};

/** Measured value beside a gauge, a timer or a counter */
export const Reading = ({ part, text }: { readonly part: PlacedPart; readonly text: string }) => {
  const circuit = useEditor((s) => s.circuit);
  const lang = useLang();
  const at = namePlace(circuit, part);
  // a name above the symbol leaves the place beside it free, a name beside it has the value below
  const above = at.y < partBox(part).y0;
  const box = partBox(part);
  const k = textScale(circuit, part);
  const row = (valueText(part, lang) ? 7.2 : 3.8) * k;
  return (
    <text
      className="value"
      x={above ? box.x1 + 1.4 : at.x}
      y={above ? (box.y0 + box.y1) / 2 : at.y + row}
      fontSize={3 * k}
      fontWeight="600"
      textAnchor={above ? 'start' : at.anchor}
    >
      {text}
    </text>
  );
};
