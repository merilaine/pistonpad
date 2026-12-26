import { formatNumber } from '../../circuit/labels.ts';
import { addMarks, marksOn } from '../../circuit/marks.ts';
import { INK } from '../../circuit/shapes.ts';
import type { Line } from '../../circuit/types.ts';
import { EARTH_COLOUR, setWires, USUAL_M, WIRE_AMPS, WIRE_COLOURS, wireOf } from '../../circuit/wires.ts';
import { Choice } from '../common/Choice.tsx';
import { ColourChoice } from '../common/ColourChoice.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import { change, useEditor } from '../state/editor.ts';
import { useLang, useT } from '../state/text.ts';

const Swatch = ({ colour }: { readonly colour: string }) => (
  <svg className="swatch" width="26" height="12" viewBox="0 0 26 12" aria-hidden="true">
    <path d="M1 6H25" stroke={colour} strokeWidth="5" strokeLinecap="round" />
    {colour === EARTH_COLOUR && <path d="M1 6H25" stroke="#F2C200" strokeWidth="5" strokeDasharray="5 5" />}
  </svg>
);

/** Colour, cross-section and length of the selected wires. One selected line stands for its whole wire */
export const WirePanel = ({ lines }: { readonly lines: readonly Line[] }) => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const [first] = lines;
  if (!first) return null;
  const own = new Set(lines.map((l) => l.id));
  const whole = (): ReadonlySet<string> =>
    lines.length > 1 ? own : new Set(wireOf(useEditor.getState().circuit, first.id).map((l) => l.id));
  const colour = first.colour ?? INK;
  const marks = marksOn(circuit, whole());
  const paint = (value: string): void => {
    const ids = whole();
    change((s) => setWires(s, ids, { colour: value === INK ? undefined : value }), `colour${first.id}`);
  };
  return (
    <>
      <div className="fields">
        <div className="field">
          {t('colour')}
          <ColourChoice
            label={t('colour')}
            value={colour}
            options={WIRE_COLOURS.map((c) => ({
              value: c.value,
              label: c.names[lang],
              note: c.code,
              picture: <Swatch colour={c.value} />,
            }))}
            onChange={paint}
          />
        </div>
        <div className="field">
          {t('wireArea')}
          <Choice
            label={t('wireArea')}
            value={String(first.areaMm2 ?? 0)}
            options={[
              { value: '0', label: t('wireIdeal') },
              ...[...WIRE_AMPS].map(([area, amps]) => ({
                value: String(area),
                label: `${formatNumber(area, lang)} ${lang === 'ru' ? 'мм²' : 'mm²'}`,
                note: t('carries', formatNumber(amps, lang)),
              })),
            ]}
            onChange={(v) => {
              const ids = whole();
              change((s) => setWires(s, ids, { areaMm2: Number(v) || undefined }));
            }}
          />
        </div>
        {first.areaMm2 && (
          <NumberInput
            label={t('wireLength')}
            value={first.lengthM ?? USUAL_M}
            min={0.1}
            max={10000}
            onChange={(v) => change((s) => setWires(s, own, { lengthM: v }), `length${first.id}`)}
          />
        )}
      </div>
      <button
        type="button"
        className="plain"
        onClick={() => {
          const ids = whole();
          const old = new Set(marks.map((m) => m.id));
          change((s) => {
            if (old.size > 0) s.parts = s.parts.filter((p) => !old.has(p.id));
            else addMarks(s, ids);
          });
        }}
      >
        {t(marks.length > 0 ? 'removeMark' : 'addMark')}
      </button>
      <p className="faint">{t('wireNote')}</p>
    </>
  );
};
