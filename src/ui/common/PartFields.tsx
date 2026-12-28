import { CHOICES } from '../../catalog/choices.ts';
import { findPart } from '../../catalog/index.ts';
import { isContinuation, isWireMark } from '../../catalog/links.ts';
import { isModule } from '../../catalog/module.ts';
import type { FieldId, Fields } from '../../catalog/types.ts';
import { renameArrow } from '../../circuit/continue.ts';
import { changeField } from '../../circuit/edit.ts';
import { formatNumber, valueText } from '../../circuit/labels.ts';
import {
  coilTypeFor,
  cylinderOf,
  isCoilOfValve,
  isCylinder,
  isSensor,
  sensorsOf,
  watchesRod,
} from '../../circuit/links.ts';
import { namesToJoin, portLabels, sameNamed } from '../../circuit/names.ts';
import { portsOf, valveOf } from '../../circuit/parts.ts';
import { selectivityOf } from '../../circuit/protection.ts';
import { partTitle } from '../../circuit/title.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import { wireUnder } from '../../circuit/wires.ts';
import { ModuleFields } from '../logic/ModuleFields.tsx';
import { change, say, useEditor } from '../state/editor.ts';
import { useLang, useT } from '../state/text.ts';
import { Choice } from './Choice.tsx';
import { Dot } from './ColourChoice.tsx';
import { Icon } from './Icon.tsx';
import { NameInput } from './NameInput.tsx';
import { NumberInput } from './NumberInput.tsx';
import { PressureInput } from './PressureInput.tsx';
import { WirePanel } from './WirePanel.tsx';

export const LIMITS: Readonly<Partial<Record<FieldId, readonly [number, number]>>> = {
  openingPct: [0, 100],
  positionPct: [0, 100],
  startPct: [0, 100],
  pressureBar: [0, 1000],
  count: [1, 9999],
  loadPct: [0, 300],
  phaseV: [0, 1000],
  setA: [0.1, 1000],
  motorA: [0.1, 1000],
  freqHz: [0, 20],
  ampV: [0, 24],
  offsetV: [-24, 24],
  set1V: [0, 10],
  set2V: [0, 10],
  set3V: [0, 10],
  vacuumBar: [0.05, 0.9],
};

/** Place on the stroke of a cylinder: dragged on a line from "in" to "out", or typed */
const StrokeInput = ({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) => {
  const t = useT();
  return (
    <div className="stroke">
      <NumberInput label={label} value={value} max={100} onChange={onChange} />
      <div>
        <input
          type="range"
          aria-label={label}
          min={0}
          max={100}
          step={5}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <p className="faint">
          <span>{t('rodIn')}</span>
          <span>{t('rodOut')}</span>
        </p>
      </div>
    </div>
  );
};

/** A value that is typed, or chosen when it comes only in certain steps */
export const FieldInput = ({
  field,
  value,
  onChange,
}: {
  readonly field: FieldId;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) => {
  const t = useT();
  const lang = useLang();
  const choices = CHOICES[field];
  if (field === 'positionPct') return <StrokeInput label={t(field)} value={value} onChange={onChange} />;
  if (field === 'pressureBar') return <PressureInput label={field} value={value} onChange={onChange} />;
  if (!choices)
    return (
      <NumberInput
        label={t(field)}
        value={value}
        min={LIMITS[field]?.[0] ?? 0}
        max={LIMITS[field]?.[1] ?? 100000}
        onChange={onChange}
      />
    );
  return (
    <div className="field">
      {t(field)}
      <Choice
        label={t(field)}
        value={String(value)}
        options={choices.map((c) => ({
          value: String(c.value),
          label: c.names?.[lang] ?? formatNumber(c.value, lang),
          ...(c.colour ? { picture: <Dot colour={c.colour} /> } : {}),
        }))}
        onChange={(v) => onChange(Number(v))}
      />
    </div>
  );
};

/** Circuits from older versions do not say where N is: it was always on the right */
const sideOfN = (part: PlacedPart): Fields => (findPart(part.type)?.neutralLeft ? { neutralSide: 0 } : {});

/** Changes one value of a part. Typing a number is one step of undo */
export const setField = (part: string, field: FieldId, value: number): void =>
  change((s) => changeField(s, part, field, value), field + part);

/** An empty field brings the automatic number back */
const setLabel = (part: string, port: string, value: string): void =>
  change((s) => {
    const p = s.parts.find((q) => q.id === part);
    if (!p) return;
    const labels = { ...p.labels, [port]: value };
    if (!value) delete labels[port];
    if (Object.keys(labels).length > 0) p.labels = labels;
    else delete p.labels;
  }, `label${port}${part}`);

/** All limit switches of a cylinder with their places: they are drawn in the electrical circuit, far from the cylinder */
const LimitSwitches = ({ cylinder }: { readonly cylinder: PlacedPart }) => {
  const t = useT();
  const parts = useEditor((s) => s.circuit.parts);
  const editing = useEditor((s) => s.editing);
  const names = [
    ...new Set(
      sensorsOf(parts, cylinder)
        .map((s) => s.name)
        .filter(Boolean),
    ),
  ];
  return (
    <fieldset className="switches">
      <legend>{t('limitSwitches')}</legend>
      {names.map((name) => {
        const own = sensorsOf(parts, cylinder).filter((s) => s.name === name);
        return (
          <StrokeInput
            key={name}
            label={t('worksAt', name)}
            value={own[0]?.fields.positionPct ?? 0}
            onChange={(v) =>
              change((s) => {
                for (const p of s.parts) if (own.some((o) => o.id === p.id)) p.fields.positionPct = v;
              }, `switch${name}${cylinder.id}`)
            }
          />
        );
      })}
      <p className="faint">{t(names.length > 0 ? 'limitSwitchNote' : 'noLimitSwitches')}</p>
      {editing && (
        <button
          type="button"
          className="plain"
          onClick={() => useEditor.setState({ selection: [cylinder.id], dialog: 'part' })}
        >
          {t('setUpCylinder')}
        </button>
      )}
    </fieldset>
  );
};

/** A mark has nothing of its own: here the wire it lies on is set up */
const MarkFields = ({ mark }: { readonly mark: PlacedPart }) => {
  const t = useT();
  const line = useEditor((s) => wireUnder(s.circuit, mark)?.line);
  return line ? <WirePanel key={line.id} lines={[line]} /> : <p className="faint">{t('markNote')}</p>;
};

/** Name and values of one part */
export const PartFields = ({ part }: { readonly part: PlacedPart }) => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const { parts } = circuit;
  const cylinders = watchesRod(part) ? parts.filter(isCylinder) : [];
  const numbered = portsOf(part)
    .filter((p) => p.label)
    .toSorted((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
  const automatic = portLabels(circuit, { ...part, labels: undefined });
  const known = namesToJoin(parts, part);
  const taken = sameNamed(parts, part);
  const editing = useEditor((e) => e.editing);
  // solenoids of a valve that have no coil in the electrical circuit yet
  const drawn = new Set(parts.filter((p) => isCoilOfValve(p.type)).map((p) => p.name));
  const missing = Object.values(part.coils ?? {}).filter((n) => n && !drawn.has(n));
  const isArrow = isContinuation(part.type);
  const rename = (value: string): void =>
    change((s) => {
      if (isArrow) return renameArrow(s, part.id, value.trim());
      const p = s.parts.find((q) => q.id === part.id);
      if (p) p.name = value;
    }, `name${part.id}`);
  if (isModule(part.type)) return <ModuleFields part={part} />;
  if (isWireMark(part.type)) return <MarkFields mark={part} />;
  return (
    <div className="fields">
      {known ? (
        <div className="field">
          {t('name')}
          <NameInput
            label={t('name')}
            value={part.name}
            options={known.map((n) => ({
              value: n.name,
              label: n.name,
              note: valveOf(n.part) ? n.part.name : partTitle(n.part, lang),
            }))}
            empty={t('nothingToJoin')}
            isWhole={isArrow}
            onChange={rename}
          />
        </div>
      ) : (
        <label className="field">
          {t('name')}
          <input value={part.name} maxLength={60} onChange={(e) => rename(e.target.value)} />
        </label>
      )}
      {(Object.entries({ ...sideOfN(part), ...part.fields }) as [FieldId, number][]).map(([id, value]) => (
        <FieldInput key={id} field={id} value={value} onChange={(v) => setField(part.id, id, v)} />
      ))}
      {taken.length > 0 && (
        <p className="taken wide">{t('nameTaken', part.name, taken.map((p) => partTitle(p, lang)).join(', '))}</p>
      )}
      {editing &&
        missing.map((coil) => (
          <button
            key={coil}
            type="button"
            className="plain wide"
            onClick={() => {
              useEditor.setState({
                placing: coilTypeFor(part),
                placingName: coil,
                tool: 'select',
                selection: [],
                dialog: null,
              });
              say('placeCoil', coil);
            }}
          >
            {t('createCoil', coil)}
          </button>
        ))}
      {selectivityOf(circuit, part).map(({ upper, upToA }) => (
        <p key={upper.id} className="faint wide">
          {t(upToA ? 'selective' : 'selectiveNo', `${upper.name} ${valueText(upper, lang)}`, upToA)}
        </p>
      ))}
      {cylinders.length > 0 && (
        <div className="field">
          {t('cylinder')}
          <Choice
            label={t('cylinder')}
            value={cylinderOf(parts, part)?.id ?? ''}
            options={cylinders.map((c) => ({ value: c.id, label: c.name || partTitle(c, lang) }))}
            onChange={(id) =>
              change((s) => {
                const p = s.parts.find((q) => q.id === part.id);
                if (p) p.target = id;
              })
            }
          />
        </div>
      )}
      {isCylinder(part) && <LimitSwitches cylinder={part} />}
      {isSensor(part) && cylinderOf(parts, part) && (
        <button
          type="button"
          className="plain wide"
          onClick={() => {
            const id = cylinderOf(parts, part)?.id;
            if (id) useEditor.setState({ selection: [id], dialog: 'part' });
          }}
        >
          {t('showOnCylinder')}
        </button>
      )}
      {numbered.length > 0 && (
        <fieldset className="numbers">
          <legend>{t(part.type.startsWith('el.') ? 'contactNumbers' : 'ownPortNumbers')}</legend>
          {numbered.map((p) => (
            <label key={p.id} title={t('numbersNote')}>
              <input
                aria-label={t('port', automatic[p.id] ?? '')}
                value={part.labels?.[p.id] ?? ''}
                placeholder={automatic[p.id]}
                maxLength={12}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setLabel(part.id, p.id, e.target.value)}
              />
              <Icon name="pen" size={14} />
            </label>
          ))}
          <p className="faint">{t('numbersNote')}</p>
        </fieldset>
      )}
    </div>
  );
};
