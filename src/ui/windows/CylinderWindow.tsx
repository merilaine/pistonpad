import { type PointerEvent, useRef, useState } from 'react';
import { allParts } from '../../catalog/index.ts';
import type { FieldId } from '../../catalog/types.ts';
import { freeShift } from '../../circuit/arrange.ts';
import { addPart, changeType, deleteItems } from '../../circuit/edit.ts';
import { joinCylinder, sensorsOf } from '../../circuit/links.ts';
import { bodyOf, valveOf } from '../../circuit/parts.ts';
import { INK, LINE_MM } from '../../circuit/shapes.ts';
import { emptyCircuit } from '../../circuit/sheet.ts';
import { partTitle } from '../../circuit/title.ts';
import type { Circuit, PlacedPart } from '../../circuit/types.ts';
import { UNIT_MM } from '../../geometry.ts';
import { startPct } from '../../simulation/cylinder.ts';
import { isReached } from '../../simulation/valve.ts';
import { Choice } from '../common/Choice.tsx';
import { Dialog } from '../common/Dialog.tsx';
import { Icon } from '../common/Icon.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import { FieldInput, setField } from '../common/PartFields.tsx';
import { Cylinder } from '../simulation/RunningPart.tsx';
import { change, currentSheet, say, setDialog, useEditor } from '../state/editor.ts';
import { useLang, useT } from '../state/text.ts';

const ROLLER = 'el.limit-switch-with-roller';
const MAKE = `${ROLLER}-make`;
const BREAK = `${ROLLER}-break`;
const CHANGEOVER = `${ROLLER}-changeover`;
const KINDS = [
  [MAKE, 'makeContact', 'makeShort'],
  [BREAK, 'breakContact', 'breakShort'],
  [CHANGEOVER, 'changeContact', 'changeShort'],
] as const;
const isRollerType = (type: string): boolean => KINDS.some(([id]) => id === type);
/** Sensors that can be chosen in the table. The one with a roller has three kinds of contacts */
const TYPES = allParts.filter(
  (p) => p.id.startsWith('el.') && p.fields?.positionPct !== undefined && (p.id === MAKE || !isRollerType(p.id)),
);

/** Contacts with one name are one switch on the cylinder */
interface Sensor {
  readonly name: string;
  readonly contacts: readonly PlacedPart[];
  readonly pct: number;
  readonly actsOn: number;
}

const sensorsAt = (parts: readonly PlacedPart[], cylinder: PlacedPart): Sensor[] => {
  const byName = new Map<string, PlacedPart[]>();
  for (const s of sensorsOf(parts, cylinder)) {
    const key = s.name || s.id;
    byName.set(key, [...(byName.get(key) ?? []), s]);
  }
  return [...byName.values()].flatMap((contacts) => {
    const [first] = contacts;
    return first
      ? [
          {
            name: first.name,
            contacts,
            pct: first.fields.positionPct ?? 0,
            actsOn: first.fields.actsOn ?? 0,
          },
        ]
      : [];
  });
};

const setAll = (sensor: Sensor, field: FieldId, value: number): void => {
  const ids = new Set(sensor.contacts.map((c) => c.id));
  change((d) => {
    for (const p of d.parts) if (ids.has(p.id)) p.fields[field] = value;
  }, `${field}${sensor.contacts[0]?.id}`);
};

/** The contact comes to a free place of the sheet, it is wired there later */
const addSensor = (cylinder: PlacedPart, type: string, pct?: number): void => {
  const { circuit } = useEditor.getState();
  const sheet = currentSheet();
  let name = '';
  change((d) => {
    const alone = emptyCircuit(circuit.domain, '', 'en');
    const middle = { x: sheet.widthMm / 2, y: sheet.heightMm / 2 };
    const sample: Circuit = {
      ...alone,
      parts: [{ id: '', type, ...middle, rotation: 0, mirrored: false, name: '1B1', fields: {} }],
    };
    const shift = freeShift(circuit, sheet, sample) ?? { x: sheet.x, y: 0 };
    const id = addPart(d, type, { x: middle.x + shift.x, y: middle.y + shift.y });
    joinCylinder(d, id, cylinder.id);
    const part = d.parts.find((p) => p.id === id);
    if (part && pct !== undefined) part.fields.positionPct = pct;
    name = part?.name ?? '';
  });
  say('sensorAdded', name);
};

const Drawing = ({
  part,
  sensors,
  rod,
  outward,
  onAdd,
}: {
  readonly part: PlacedPart;
  readonly sensors: readonly Sensor[];
  readonly rod: number;
  readonly outward: boolean;
  readonly onAdd: (pct: number) => void;
}) => {
  const t = useT();
  const svg = useRef<SVGSVGElement>(null);
  const held = useRef<Sensor | null>(null);
  const body = bodyOf(part);
  const moves = body?.moves;
  if (!body || moves?.kind !== 'cylinder') return null;
  const u = (mm: number): number => mm / UNIT_MM;
  const box = { x0: u(body.box.x0), x1: u(body.box.x1), y0: u(body.box.y0), y1: u(body.box.y1) };
  const [start, end] = [moves.tip + moves.from, moves.tip + moves.to];
  const at = (pct: number): number => start + ((end - start) * pct) / 100;
  const scaleY = box.y1 + 6;
  const flagY = moves.top - 11;
  /** Sensors at one place stand one above the other */
  const levelOf = (s: Sensor): number =>
    sensors.slice(0, sensors.indexOf(s)).filter((o) => Math.abs(at(o.pct) - at(s.pct)) < 7).length;
  const top = flagY - 6 - 8 * Math.max(1, ...sensors.map(levelOf));
  const right = Math.max(box.x1, start, end) + 10;
  const left = Math.min(box.x0, start, end) - 6;
  /** Percent of the stroke under the mouse, in steps of 5 */
  const pctAt = (e: PointerEvent): number => {
    const m = svg.current?.getScreenCTM();
    if (!m) return 0;
    const x = (e.clientX - m.e) / m.a;
    return Math.min(100, Math.max(0, Math.round((((x - start) / (end - start)) * 100) / 5) * 5));
  };
  return (
    <svg
      ref={svg}
      viewBox={`${left} ${top} ${right - left} ${scaleY + 7 - top}`}
      fill="none"
      stroke={INK}
      strokeWidth={LINE_MM / UNIT_MM}
      strokeLinejoin="round"
      strokeLinecap="round"
      role="img"
      aria-label={t('strokeScale')}
      onPointerMove={(e) => {
        if (held.current) setAll(held.current, 'positionPct', pctAt(e));
      }}
      onPointerUp={() => {
        held.current = null;
      }}
      onPointerCancel={() => {
        held.current = null;
      }}
    >
      <Cylinder moves={moves} state={{ stroke: rod / 100 }} />
      <g className="stroke-scale">
        <path d={`M${start} ${scaleY}H${end}`} />
        {Array.from({ length: 11 }, (_, i) => i * 10).map((pct) => (
          <g key={pct}>
            <path d={`M${at(pct)} ${scaleY - 1}v2`} />
            <text x={at(pct)} y={scaleY + 4.6} textAnchor="middle" fontSize="2.3">
              {pct}
            </text>
          </g>
        ))}
        <rect
          className="add-here"
          x={Math.min(start, end) - 3}
          y={scaleY - 4}
          width={Math.abs(end - start) + 6}
          height="11"
          onPointerDown={(e) => onAdd(pctAt(e))}
        >
          <title>{t('scaleHint')}</title>
        </rect>
      </g>
      {sensors.map((s) => {
        const on = isReached(rod, s.pct) && (s.actsOn === 0 || (s.actsOn === 1) === outward);
        const y = flagY - levelOf(s) * 8;
        return (
          <g
            key={s.contacts[0]?.id}
            className={on ? 'sensor on' : 'sensor'}
            onPointerDown={(e) => {
              svg.current?.setPointerCapture(e.pointerId);
              held.current = s;
            }}
          >
            <path d={`M${at(s.pct)} ${y + 3}V${scaleY}`} strokeDasharray="1.2 1.2" />
            <rect x={at(s.pct) - 2} y={y} width="4" height="3" />
            <text x={at(s.pct)} y={y - 1.4} textAnchor="middle" fontSize="3">
              {s.name}
            </text>
            <rect className="grip" x={at(s.pct) - 4} y={y - 5} width="8" height="10" />
          </g>
        );
      })}
    </svg>
  );
};

/** Values of a cylinder and its limit switches on a scale of the stroke */
export const CylinderWindow = ({ part }: { readonly part: PlacedPart }) => {
  const t = useT();
  const lang = useLang();
  const parts = useEditor((s) => s.circuit.parts);
  const editing = useEditor((s) => s.editing);
  const [rod, setRod] = useState(Math.round(startPct(part)));
  const [outward, setOutward] = useState(true);
  const sensors = sensorsAt(parts, part);
  const close = (): void => setDialog(null);
  const moves = bodyOf(part)?.moves;
  const hasStart = moves?.kind === 'cylinder' && !moves.first;
  const last = sensors.at(-1)?.contacts[0]?.type;
  const type = last && TYPES.some((p) => p.id === last) ? last : MAKE;

  const setType = (sensor: Sensor, next: string): void => {
    const wires = useEditor.getState().circuit.lines.length;
    change((d) => {
      for (const c of sensor.contacts) changeType(d, c.id, next);
    });
    if (useEditor.getState().circuit.lines.length < wires) say('sensorWires', sensor.name);
  };

  return (
    <Dialog
      wide
      onClose={close}
      title={
        <span className="row">
          {partTitle(part, lang)}
          <input
            className="text name"
            aria-label={t('name')}
            value={part.name}
            maxLength={60}
            onChange={(e) => {
              const { value } = e.target;
              change((d) => {
                const p = d.parts.find((q) => q.id === part.id);
                if (p) p.name = value;
              }, `name${part.id}`);
            }}
          />
        </span>
      }
    >
      <div className="cylinder-view">
        <Drawing
          part={part}
          sensors={sensors}
          rod={rod}
          outward={outward}
          onAdd={(pct) => editing && addSensor(part, type, pct)}
        />
        <label>
          {t('moveRod')}
          <input
            type="range"
            min={0}
            max={100}
            value={rod}
            onChange={(e) => {
              const next = Number(e.target.value);
              setOutward(next > rod);
              setRod(next);
            }}
          />
          <output>{rod} %</output>
        </label>
      </div>
      <div className="fields many">
        {(Object.entries(part.fields) as [FieldId, number][])
          .filter(([id]) => id !== 'startPct')
          .map(([id, value]) => (
            <FieldInput key={id} field={id} value={value} onChange={(v) => setField(part.id, id, v)} />
          ))}
        {/* the first chamber of a multiple-position cylinder has a piston of its own */}
        {hasStart && (
          <FieldInput
            field="startPct"
            value={Math.round(startPct(part))}
            onChange={(v) => {
              setField(part.id, 'startPct', v);
              setRod(v);
            }}
          />
        )}
      </div>
      <div className="row">
        <h3>{t('limitSwitches')}</h3>
        <span className="faint">{t(sensors.length > 0 ? 'scaleHint' : 'noLimitSwitches')}</span>
      </div>
      {sensors.length > 0 && (
        <table className="sensors">
          <thead>
            <tr>
              <th scope="col">{t('name')}</th>
              <th scope="col">{t('ofStroke')}</th>
              <th scope="col">{t('sensorType')}</th>
              <th scope="col">{t('actsOn')}</th>
              <th scope="col">{t('contactKind')}</th>
              <td />
            </tr>
          </thead>
          <tbody>
            {sensors.map((s) => {
              const [first] = s.contacts;
              if (!first) return null;
              const types = new Set(s.contacts.map((c) => c.type));
              const own = isRollerType(first.type) ? MAKE : first.type;
              const isElectric = first.type.startsWith('el.');
              const isRoller = [...types].every(isRollerType);
              const isOn = isReached(rod, s.pct) && (s.actsOn === 0 || (s.actsOn === 1) === outward);
              return (
                <tr key={first.id}>
                  <th scope="row">
                    <span className={isOn ? 'dot on' : 'dot'} />
                    {s.name}
                  </th>
                  <td>
                    <NumberInput
                      label={t('worksAt', s.name)}
                      value={s.pct}
                      max={100}
                      onChange={(v) => setAll(s, 'positionPct', v)}
                    />
                  </td>
                  <td>
                    {isElectric ? (
                      <Choice
                        label={t('sensorType')}
                        value={own}
                        options={TYPES.map((p) => ({
                          value: p.id,
                          label: p.id === MAKE ? t('rollerSwitch') : p.names[lang],
                        }))}
                        onChange={(next) => next !== own && setType(s, next)}
                      />
                    ) : (
                      <span className="fixed">{valveOf(first) ? partTitle(first, lang) : ''}</span>
                    )}
                  </td>
                  <td>
                    {first.fields.actsOn === undefined ? (
                      <span className="fixed">—</span>
                    ) : (
                      <FieldInput field="actsOn" value={s.actsOn} onChange={(v) => setAll(s, 'actsOn', v)} />
                    )}
                  </td>
                  <td>
                    {isRoller && s.contacts.length === 1 ? (
                      <Choice
                        label={t('contactKind')}
                        value={first.type}
                        options={KINDS.map(([value, key]) => ({ value, label: t(key) }))}
                        onChange={(next) => setType(s, next)}
                      />
                    ) : (
                      <span className="fixed">
                        {isRoller
                          ? s.contacts
                              .map((c) => t(KINDS.find(([id]) => id === c.type)?.[2] ?? 'makeShort'))
                              .join(' + ')
                          : isElectric
                            ? t('makeContact')
                            : '—'}
                      </span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="plain"
                      title={t('removeSensor', s.name)}
                      aria-label={t('removeSensor', s.name)}
                      onClick={() => change((d) => deleteItems(d, new Set(s.contacts.map((c) => c.id))))}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="dialog-end between">
        <button type="button" className="plain" onClick={() => addSensor(part, type)}>
          + {t('addSensor')}
        </button>
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};
