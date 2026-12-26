import { NAME_MM, TEXT_PCT } from '../../circuit/labels.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import { SizeInput } from '../common/SizeInput.tsx';
import { change, useEditor } from '../state/editor.ts';
import { useT } from '../state/text.ts';

/** Size of the names, values and numbers on the sheet: of the selected parts, or of all when nothing is selected */
export const LabelSize = ({ parts }: { readonly parts: readonly PlacedPart[] }) => {
  const t = useT();
  const all = useEditor((s) => s.circuit.textPct) ?? TEXT_PCT.usual;
  const [first] = parts;
  const value = first?.textPct ?? all;
  const setAll = (v: number): void =>
    change((s) => {
      s.textPct = v;
      for (const p of s.parts) delete p.textPct;
    }, 'textPct');
  const set = (v: number): void => {
    const pct = Math.min(TEXT_PCT.most, Math.max(TEXT_PCT.least, v));
    if (!first) return setAll(pct);
    const ids = new Set(parts.map((p) => p.id));
    change((s) => {
      for (const p of s.parts) if (ids.has(p.id)) p.textPct = pct;
    }, `textPct${first.id}`);
  };
  return (
    <div className="label-size">
      <SizeInput
        label={t(first ? 'labelSize' : 'labelSizeAll')}
        valueMm={(value * NAME_MM) / 100}
        minMm={(TEXT_PCT.least * NAME_MM) / 100}
        maxMm={(TEXT_PCT.most * NAME_MM) / 100}
        onChange={(mm) => set(Math.round((mm / NAME_MM) * 10000) / 100)}
      />
      {first && value !== all && (
        <button type="button" className="plain" onClick={() => setAll(value)}>
          {t('sizeForAll')}
        </button>
      )}
    </div>
  );
};
