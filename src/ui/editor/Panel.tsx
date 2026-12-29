import { useMemo } from 'react';
import { isWireMark } from '../../catalog/links.ts';
import { FILL_COLOURS, LINE_COLOURS } from '../../circuit/colours.ts';
import { dashOf } from '../../circuit/draw.ts';
import { copyItems, linePoints } from '../../circuit/edit.ts';
import { linkedParts } from '../../circuit/linked.ts';
import { solenoidSides } from '../../circuit/links.ts';
import { endPlace, partBox, valveOf } from '../../circuit/parts.ts';
import { route, segmentsOf } from '../../circuit/route.ts';
import { sheetAt } from '../../circuit/sheet.ts';
import { partTitle } from '../../circuit/title.ts';
import { type Figure, LINE_DASHES, type Line, type LineDash, type PlacedPart } from '../../circuit/types.ts';
import { hintOf } from '../../study/hints.ts';
import { CommentField } from '../comments/CommentField.tsx';
import { Choice } from '../common/Choice.tsx';
import { ColourChoice, useColours } from '../common/ColourChoice.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import { PartFields } from '../common/PartFields.tsx';
import { SizeEdge } from '../common/SizeEdge.tsx';
import { WirePanel } from '../common/WirePanel.tsx';
import { goToPart, sheetName } from '../sheet/jump.ts';
import { bringIntoView } from '../sheet/view.ts';
import { partComment } from '../state/comments.ts';
import { change, flash, select, showSheet, useEditor } from '../state/editor.ts';
import { PANEL_LEAST, PANEL_MOST, PANEL_PCT, setPrefs, usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';
import { ArrangePanel } from './ArrangePanel.tsx';
import { LabelSize } from './LabelSize.tsx';
import { TextPanel } from './TextPanel.tsx';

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
            const { circuit } = useEditor.getState();
            const [a, b] = [endPlace(circuit, line.a), endPlace(circuit, line.b)];
            if (!a || !b) return;
            const others = circuit.lines
              .filter((l) => l.id !== line.id)
              .flatMap((l) => segmentsOf(linePoints(circuit, l)));
            const points = route(a, b, circuit.parts.map(partBox), others);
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

const DASH_NAMES = {
  solid: 'lineSolid',
  dashed: 'lineDashed',
  'dash-dot': 'lineDashDot',
  dotted: 'lineDotted',
} as const;

const DashPicture = ({ dash }: { readonly dash: LineDash | 'solid' }) => (
  <svg className="swatch" width="40" height="12" viewBox="0 0 13 4" aria-hidden="true">
    <path
      d="M0.5 2H12.5"
      stroke="currentColor"
      strokeWidth="0.6"
      strokeLinecap="round"
      strokeDasharray={dash === 'solid' ? undefined : dashOf(dash, 0.35).join(' ')}
    />
  </svg>
);

const FigurePanel = ({ figure }: { readonly figure: Figure }) => {
  const t = useT();
  const lines = useColours(LINE_COLOURS);
  const fills = useColours(FILL_COLOURS);
  const lang = useLang();
  const edit = (values: Partial<Figure>, tag: string): void =>
    change((s) => {
      const f = s.figures.find((q) => q.id === figure.id);
      if (f) Object.assign(f, values);
    }, tag + figure.id);
  const kind = { rect: 'square', ellipse: 'circle', text: 'textHere', image: 'picture' } as const;
  const drawn = figure.kind === 'rect' || figure.kind === 'ellipse';
  const isPicture = figure.kind === 'image';
  const hasLine = drawn || (isPicture && figure.framed === true);
  return (
    <>
      <p className="what">{t(kind[figure.kind])}</p>
      {figure.kind === 'text' && <TextPanel figure={figure} russian={lang === 'ru'} />}
      <div className="fields">
        {figure.kind !== 'text' && (
          <div className="field wide">
            {t('outline')}
            <Choice
              label={t('outline')}
              value={hasLine ? (figure.dash ?? 'solid') : 'none'}
              options={[
                ...(isPicture ? [{ value: 'none' as const, label: t('lineNone') }] : []),
                ...(['solid', ...LINE_DASHES] as const).map((v) => ({
                  value: v,
                  label: t(DASH_NAMES[v]),
                  picture: <DashPicture dash={v} />,
                })),
              ]}
              onChange={(v) =>
                edit(
                  {
                    dash: v === 'solid' || v === 'none' ? undefined : v,
                    ...(isPicture ? { framed: v === 'none' ? undefined : true } : {}),
                  },
                  '',
                )
              }
            />
          </div>
        )}
        {hasLine && (
          <div className="field">
            {t('colour')}
            <ColourChoice
              label={t('colour')}
              value={figure.stroke}
              options={lines}
              onChange={(stroke) => edit({ stroke }, 'stroke')}
            />
          </div>
        )}
        {hasLine && (
          <NumberInput
            label={t('lineWidth')}
            value={figure.lineMm}
            max={10}
            onChange={(v) => edit({ lineMm: v }, 'line')}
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
            <ColourChoice
              label={t('fill')}
              value={figure.fill}
              options={fills}
              onChange={(fill) => edit({ fill }, 'fill')}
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

const hasSolenoid = (part: PlacedPart): boolean => solenoidSides(part).length > 0;

/** What the part is for, in a sentence or two */
const Hint = ({ part }: { readonly part: PlacedPart }) => {
  const t = useT();
  const lang = useLang();
  const spec = valveOf(part);
  const text = spec
    ? t(
        spec.proportional ? 'valveHintProportional' : hasSolenoid(part) ? 'valveHintSolenoid' : 'valveHint',
        spec.ports,
        spec.cells.length,
      )
    : hintOf(part.type)?.[lang];
  return text ? <p className="hint">{text}</p> : null;
};

/** Where the device goes on: a click shows it, on another sheet too */
const Linked = ({ part }: { readonly part: PlacedPart }) => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const linked = isWireMark(part.type) ? [] : linkedParts(circuit.parts, part);
  if (linked.length === 0) return null;
  return (
    <section className="found">
      <p className="faint">{t('linked')}</p>
      <ul>
        {linked.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => goToPart(p)}>
              <b>{p.name}</b> {partTitle(p, lang)}
              {circuit.moreSheets?.length ? <small> {sheetName(circuit, p, t)}</small> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** What is selected and what can be changed in it */
export const Panel = () => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const selection = useEditor((s) => s.selection);
  const [only] = selection;
  const one = selection.length === 1 ? only : undefined;
  const part = circuit.parts.find((p) => p.id === one);
  const line = circuit.lines.find((l) => l.id === one);
  const figure = circuit.figures.find((f) => f.id === one);
  // several wires at once: the selected ones and those between selected parts
  const wires = useMemo(() => {
    const ids = new Set(selection);
    const between = ids.size > 1 ? new Set(copyItems(circuit, ids).lines.map((l) => l.id)) : ids;
    return circuit.lines.filter(
      (l) => l.medium === 'electric' && (ids.has(l.id) || (ids.size > 1 && between.has(l.id))),
    );
  }, [circuit, selection]);
  const pct = usePrefs((s) => s.panelPct);
  const parts = circuit.parts.filter((p) => selection.includes(p.id));
  return (
    <>
      <SizeEdge
        label={t('dragDiagram')}
        axis="y"
        value={pct ?? PANEL_PCT}
        min={PANEL_LEAST}
        max={PANEL_MOST}
        step={-4}
        valueAt={({ clientY }, edge) => {
          const all = edge.parentElement?.getBoundingClientRect();
          return all ? ((all.bottom - clientY) / all.height) * 100 : PANEL_PCT;
        }}
        onChange={(panelPct) => setPrefs({ panelPct })}
        onReset={() => setPrefs({ panelPct: undefined })}
      />
      <div className="panel" style={pct ? { flex: `0 0 ${pct}%`, maxHeight: 'none' } : undefined}>
        {circuit.parts.length > 0 && (
          <div className="chooser">
            {t('selected')}
            <Choice
              label={t('selected')}
              value={part?.id ?? ''}
              text={
                part
                  ? part.name || partTitle(part, lang)
                  : selection.length > 1
                    ? t('manySelected', selection.length)
                    : '—'
              }
              options={circuit.parts
                .filter((p) => !isWireMark(p.type))
                .toSorted((a, b) => (a.name || '\uffff').localeCompare(b.name || '\uffff', lang, { numeric: true }))
                // three K1 in a row are told apart by what they are
                .map((p) => ({
                  value: p.id,
                  label: p.name || partTitle(p, lang),
                  ...(p.name ? { note: partTitle(p, lang) } : {}),
                }))}
              onPoint={(id) => useEditor.setState({ shown: id })}
              onChange={(id) => {
                const chosen = circuit.parts.find((p) => p.id === id);
                if (chosen) showSheet(sheetAt(circuit, chosen.x));
                select([id]);
                if (chosen) bringIntoView(partBox(chosen));
                flash(id);
              }}
            />
          </div>
        )}
        {part && (
          <>
            <p className="what">{partTitle(part, lang)}</p>
            <Hint part={part} />
            <PartFields key={part.id} part={part} />
            <CommentField key={`comment${part.id}`} {...partComment(part)} />
            <Linked part={part} />
            {valveOf(part) && (
              <button type="button" className="plain" onClick={() => useEditor.setState({ valveOf: part.id })}>
                {t('setUpValve')}
              </button>
            )}
          </>
        )}
        {line && <LinePanel line={line} />}
        {wires.length > 0 && <WirePanel key={wires[0]?.id} lines={wires} />}
        {figure && <FigurePanel key={figure.id} figure={figure} />}
        {(parts.length > 0 || (selection.length === 0 && circuit.parts.length > 0)) && <LabelSize parts={parts} />}
        {parts.length + circuit.figures.filter((f) => selection.includes(f.id)).length > 1 && <ArrangePanel />}
        {selection.length === 0 && <p className="what">{t('nothingSelected')}</p>}
      </div>
    </>
  );
};
