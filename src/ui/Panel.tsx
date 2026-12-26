import { useEffect, useState } from 'react';
import { findPart } from '../catalog/index.ts';
import type { FieldId } from '../catalog/types.ts';
import { formatNumber } from '../scheme/draw.ts';
import { linePoints } from '../scheme/ops.ts';
import { endPlace, partBox, valveOf } from '../scheme/parts.ts';
import { route, segmentsOf } from '../scheme/route.ts';
import { partTitle } from '../scheme/title.ts';
import type { Figure, Line, PlacedPart } from '../scheme/types.ts';
import { change, select, useEditor } from './store.ts';
import { useLang, useT } from './t.ts';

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

const LIMITS: Readonly<Partial<Record<FieldId, readonly [number, number]>>> = {
  openingPct: [0, 100],
  positionPct: [0, 100],
  pressureBar: [0, 1000],
  count: [1, 9999],
};

const PartPanel = ({ part }: { readonly part: PlacedPart }) => {
  const t = useT();
  const lang = useLang();
  const def = findPart(part.type);
  if (!def) return null;
  const edit = (recipe: (p: { name: string; fields: Partial<Record<FieldId, number>> }) => void, tag: string): void =>
    change((s) => {
      const p = s.parts.find((q) => q.id === part.id);
      if (p) recipe(p);
    }, tag + part.id);
  return (
    <>
      <p className="what">{partTitle(part, lang)}</p>
      <div className="fields">
        <label className="field">
          {t('name')}
          <input
            id="part-name"
            value={part.name}
            maxLength={60}
            onChange={(e) => {
              const { value } = e.target;
              edit((p) => {
                p.name = value;
              }, 'name');
            }}
          />
        </label>
        {(Object.entries(part.fields) as [FieldId, number][]).map(([id, value]) => (
          <NumberInput
            key={id}
            label={t(id)}
            value={value}
            min={LIMITS[id]?.[0] ?? 0}
            max={LIMITS[id]?.[1] ?? 100000}
            onChange={(v) =>
              edit((p) => {
                p.fields[id] = v;
              }, id)
            }
          />
        ))}
      </div>
      {valveOf(part) && (
        <button type="button" className="plain" onClick={() => useEditor.setState({ valveOf: part.id })}>
          {t('setUpValve')}
        </button>
      )}
    </>
  );
};

const LinePanel = ({ line }: { readonly line: Line }) => {
  const t = useT();
  return (
    <>
      <p className="what">{t(line.medium === 'air' ? 'lineAir' : line.medium === 'oil' ? 'lineOil' : 'lineWire')}</p>
      {line.medium !== 'electric' && (
        <label className="check">
          <input
            type="checkbox"
            checked={line.pilot}
            onChange={(e) => {
              const { checked } = e.target;
              change((s) => {
                const l = s.lines.find((q) => q.id === line.id);
                if (l) l.pilot = checked;
              });
            }}
          />
          {t('pilotLine')}
        </label>
      )}
      {!line.auto && (
        <button
          type="button"
          className="plain"
          onClick={() => {
            const { scheme } = useEditor.getState();
            const [a, b] = [endPlace(scheme, line.a), endPlace(scheme, line.b)];
            if (!a || !b) return;
            const others = scheme.lines
              .filter((l) => l.id !== line.id)
              .flatMap((l) => segmentsOf(linePoints(scheme, l)));
            const points = route(a, b, scheme.parts.map(partBox), others);
            change((s) => {
              const l = s.lines.find((q) => q.id === line.id);
              if (l) Object.assign(l, { points, auto: true });
            });
          }}
        >
          {t('straighten')}
        </button>
      )}
    </>
  );
};

const FigurePanel = ({ figure }: { readonly figure: Figure }) => {
  const t = useT();
  const edit = (values: Partial<Figure>, tag: string): void =>
    change((s) => {
      const f = s.figures.find((q) => q.id === figure.id);
      if (f) Object.assign(f, values);
    }, tag + figure.id);
  const kind = { rect: 'square', ellipse: 'circle', text: 'textHere', image: 'picture' } as const;
  const drawn = figure.kind === 'rect' || figure.kind === 'ellipse';
  return (
    <>
      <p className="what">{t(kind[figure.kind])}</p>
      <div className="fields">
        {figure.kind !== 'image' && (
          <label className="field">
            {t('colour')}
            <input type="color" value={figure.stroke} onChange={(e) => edit({ stroke: e.target.value }, 'stroke')} />
          </label>
        )}
        {drawn && (
          <NumberInput
            label={t('lineWidth')}
            value={figure.lineMm}
            max={10}
            onChange={(v) => edit({ lineMm: v }, 'line')}
          />
        )}
        {figure.kind === 'text' && (
          <NumberInput
            label={t('textSize')}
            value={figure.sizeMm}
            min={1}
            max={100}
            onChange={(v) => edit({ sizeMm: v }, 'size')}
          />
        )}
      </div>
      {drawn && (
        <div className="row">
          <label className="check">
            <input
              type="checkbox"
              checked={figure.fill !== ''}
              onChange={(e) => edit({ fill: e.target.checked ? '#E9EEF0' : '' }, '')}
            />
            {t('fill')}
          </label>
          {figure.fill && (
            <input
              type="color"
              aria-label={t('fill')}
              value={figure.fill}
              onChange={(e) => edit({ fill: e.target.value }, 'fill')}
            />
          )}
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={figure.below} onChange={(e) => edit({ below: e.target.checked }, '')} />
        {t('under')}
      </label>
    </>
  );
};

/** What is selected and what can be changed in it */
export const Panel = () => {
  const t = useT();
  const lang = useLang();
  const scheme = useEditor((s) => s.scheme);
  const selection = useEditor((s) => s.selection);
  const [only] = selection;
  const one = selection.length === 1 ? only : undefined;
  const part = scheme.parts.find((p) => p.id === one);
  const line = scheme.lines.find((l) => l.id === one);
  const figure = scheme.figures.find((f) => f.id === one);
  return (
    <div className="panel">
      {scheme.parts.length > 0 && (
        <label className="chooser">
          {t('selected')}
          <select value={part?.id ?? ''} onChange={(e) => select(e.target.value ? [e.target.value] : [])}>
            <option value="">{selection.length > 1 ? t('manySelected', selection.length) : '—'}</option>
            {scheme.parts
              .toSorted((a, b) => (a.name || '\uffff').localeCompare(b.name || '\uffff', lang, { numeric: true }))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name || partTitle(p, lang)}
                </option>
              ))}
          </select>
        </label>
      )}
      {part && <PartPanel key={part.id} part={part} />}
      {line && <LinePanel line={line} />}
      {figure && <FigurePanel key={figure.id} figure={figure} />}
      {selection.length === 0 && <p className="what">{t('nothingSelected')}</p>}
    </div>
  );
};
