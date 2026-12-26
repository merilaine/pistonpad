import { useMemo, useState } from 'react';
import {
  type Actuator,
  DETENTS,
  MANUAL,
  MECHANICAL,
  SIGNALS,
  SPRINGS,
  type ValveKind,
  type ValveSpec,
  VENT_KINDS,
  type VentKind,
} from '../../catalog/types.ts';
import { arrowEnds, buildValve, drawVent, joinsOf, restPosition, turnArrow, ventOf } from '../../catalog/valve.ts';
import { addDrive, relayNames } from '../../circuit/drive.ts';
import { changeValve } from '../../circuit/edit.ts';
import { coilSides, fillLinks, type Side } from '../../circuit/links.ts';
import { coilsForValve } from '../../circuit/names.ts';
import { valveOf } from '../../circuit/parts.ts';
import type { CoilNames, PlacedPart } from '../../circuit/types.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { ActuatorPicture, type ControlGroup, controlGroups } from '../common/ActuatorPicture.tsx';
import { Choice } from '../common/Choice.tsx';
import { Dialog } from '../common/Dialog.tsx';
import { Icon } from '../common/Icon.tsx';
import { NameInput } from '../common/NameInput.tsx';
import { change, currentSheet, say, select, setDialog, useEditor } from '../state/editor.ts';
import { useT } from '../state/text.ts';

const KINDS: readonly ValveKind[] = ['2', '3', '4', '5', '6', '8'];
const COUNTS = [2, 3, 4] as const;

/** Ways the ports can be joined in one position */
const FLOWS: Readonly<Record<ValveKind, readonly string[]>> = {
  '2': ['1>2', '1x 2x'],
  '3': ['1>2 3x', '2>3 1x', '1~2~3', '1x 2x 3x', '2x 1=3'],
  '4': ['1>4 2>3', '1>2 4>3', '1x 2x 3x 4x', '1=3 2x 4x', '4~2~3 1x', '1~2~3~4'],
  '5': ['1>4 2>3 5x', '1>2 4>5 3x', '1x 2x 3x 4x 5x', '4>5 2>3 1x', '1>4 1>2 3x 5x', '5~1~3~4~2'],
  '6': [
    '4>3 1x 5>2 6x',
    '4>3 2x 1>6 5x',
    '3>4 1>2 5>6',
    '1>4 6>5 2x 3x',
    '1>6 4>3 2x 5x',
    '1>2 3x 4x 5x 6x',
    '1x 2x 3x 4x 5x 6x',
    '3~1~5~4~2~6',
  ],
  '8': [
    'e>b f>c ax dx gx hx',
    'f>a g>b h>c dx ex',
    'e>a f>b g>c h>d',
    'e>b f>a g>d h>c',
    'ax bx cx dx ex fx gx hx',
    'e~f~g~h~a~b~c~d',
  ],
};

/** What a valve begins with when its ports are changed: the two ends and the positions between them */
const START: Readonly<Record<ValveKind, { readonly two: readonly [string, string]; readonly middle: string }>> = {
  '2': { two: ['1>2', '1x 2x'], middle: '1x 2x' },
  '3': { two: ['1>2 3x', '2>3 1x'], middle: '1x 2x 3x' },
  '4': { two: ['1>4 2>3', '1>2 4>3'], middle: '1x 2x 3x 4x' },
  '5': { two: ['1>4 2>3 5x', '1>2 4>5 3x'], middle: '1x 2x 3x 4x 5x' },
  '6': { two: ['4>3 1x 5>2 6x', '4>3 2x 1>6 5x'], middle: '1x 2x 3x 4x 5x 6x' },
  '8': { two: ['e>b f>c ax dx gx hx', 'f>a g>b h>c dx ex'], middle: 'ax bx cx dx ex fx gx hx' },
};

/** Ports the air leaves through: they can have a silencer or a plug */
const EXHAUSTS: Readonly<Record<ValveKind, readonly string[]>> = {
  '2': [],
  '3': ['3'],
  '4': ['3'],
  '5': ['5', '3'],
  '6': ['3', '5'],
  '8': [],
};

/** Ways to choose from. One that is already in the valve keeps its own arrows, and a file can bring a way of its own */
const waysOf = (kind: ValveKind, first: string, now: string): readonly string[] => {
  const ways = new Map(FLOWS[kind].map((f) => [joinsOf(f), f]));
  for (const cell of [first, now]) if (cell) ways.set(joinsOf(cell), cell);
  return [...ways.values()];
};

/** Fewer positions lose the ones in the middle, more get closed ones there. The ends stay */
const withCount = (cells: readonly string[], count: number, middle: string): readonly string[] => {
  const [first = middle, last = middle] = [cells[0], cells.at(-1)];
  const between = cells.slice(1, -1).slice(0, count - 2);
  while (between.length < count - 2) between.push(middle);
  return [first, ...between, last];
};

const VENTS: Readonly<Record<VentKind, MessageKey>> = {
  air: 'ventAir',
  thread: 'ventThread',
  silencer: 'ventSilencer',
  throttled: 'ventThrottled',
  pipe: 'ventPipe',
  plug: 'ventPlug',
};

/** One position alone, for the button that chooses it */
const CellPicture = ({ kind, flow }: { readonly kind: ValveKind; readonly flow: string }) => {
  const { shape, box } = useMemo(
    () => buildValve({ ports: kind, cells: [flow], left: [], right: [], rest: 0 }, 'air'),
    [kind, flow],
  );
  return (
    <svg
      viewBox={`${box.x0 - 0.6} -13 ${box.x1 - box.x0 + 1.2} 26`}
      width="40"
      height="34"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <path d={shape.d} />
    </svg>
  );
};

/** Only a coil is drawn for a solenoid, no contact */
const COIL = '+';

const STAGES: readonly Actuator[] = ['int', 'amp', 'thr'];
const GROUPS: readonly (readonly Actuator[])[] = [MANUAL, MECHANICAL, SIGNALS, SPRINGS];

/** Controls of a side one by one, each with its pilot stage. Springs that centre the valve are added by themselves */
const splitSide = (side: readonly Actuator[]): Actuator[][] => {
  const out: Actuator[][] = [[]];
  for (const kind of side) {
    if (kind === 'sprs') continue;
    out.at(-1)?.push(kind);
    if (!STAGES.includes(kind)) out.push([]);
  }
  return out.filter((c) => c.length > 0);
};

/** true for two buttons, two rollers and so on: a side has one of them */
const sameGroup = (a: readonly Actuator[], b: readonly Actuator[]): boolean => {
  const [x, y] = [a.at(-1), b.at(-1)];
  return GROUPS.some((g) => x !== undefined && y !== undefined && g.includes(x) && g.includes(y));
};

/** A three-position valve goes back to the middle by springs on both sides */
const withCentring = (spec: ValveSpec): ValveSpec => {
  const strip = (side: readonly Actuator[]): Actuator[] => side.filter((k) => k !== 'sprs');
  const [left, right] = [strip(spec.left), strip(spec.right)];
  const active = (side: readonly Actuator[]): boolean =>
    side.length > 0 && !side.some((k) => k === 'spr' || DETENTS.includes(k));
  if (spec.cells.length === 3 && active(left) && active(right)) {
    return { ...spec, left: ['sprs', ...left], right: ['sprs', ...right] };
  }
  return { ...spec, left, right };
};

const without = (spec: ValveSpec, ...keys: readonly (keyof ValveSpec)[]): ValveSpec =>
  Object.fromEntries(
    Object.entries(spec).filter(([k]) => !keys.includes(k as keyof ValveSpec)),
  ) as unknown as ValveSpec;

const Editor = ({ part, start }: { readonly part: PlacedPart; readonly start: ValveSpec }) => {
  const t = useT();
  const oil = part.type.startsWith('oil.');
  const parts = useEditor((s) => s.circuit.parts);
  const [spec, setSpec] = useState(start);
  const [name, setName] = useState(part.name);
  const [coils, setCoils] = useState<CoilNames>(part.coils ?? {});
  const [port, setPort] = useState<string | null>(null);
  const kind = spec.ports;
  const count = spec.cells.length;
  const built = useMemo(() => buildValve(spec, oil ? 'oil' : 'air'), [spec, oil]);
  const close = (): void => useEditor.setState({ valveOf: null });
  const set = (next: ValveSpec): void => setSpec(withCentring(next));
  /** A proportional valve has its middle and two ends, with other positions it only switches */
  const setCells = (cells: readonly string[]): void =>
    set({ ...without(spec, 'rest', ...(cells.length === 3 ? [] : (['proportional'] as const))), cells });

  const setCell = (i: number, cell: string): void =>
    set({ ...spec, cells: spec.cells.map((c, j) => (j === i ? cell : c)) });
  const portName = (id: string): string => built.ports.find((p) => p.id === id)?.label ?? id;

  const positions: readonly string[] =
    count === 4
      ? [1, 2, 3, 4].map((n) => t('position', n))
      : ((count === 3 ? ['posLeft', 'posMiddle', 'posRight'] : ['posLeft', 'posRight']) as MessageKey[]).map((k) =>
          t(k),
        );
  const flows = port ? built.flows.filter((f) => f.ports.includes(port)) : [];
  const relays = relayNames(parts);
  /** What the program draws for a solenoid whose coil is not on the sheet: nothing, a coil, or a contact of a relay too */
  const [drives, setDrives] = useState<Readonly<Partial<Record<Side, string>>>>({});
  const hasCoil = (which: Side): boolean => known.some((k) => k.value === coils[which]);

  /** What happens at the port under the mouse in the rest position */
  const tip = (): string => {
    const at = built.ports.find((p) => p.id === port);
    if (!at) return t('portHint');
    const others = [...new Set(flows.flatMap((f) => f.ports))].filter((id) => id !== port);
    const isDrawn = (spec.cells[restPosition(spec)] ?? '').includes(at.id);
    if (others.length === 0) return isDrawn ? t('portClosed', at.label) : t('port', at.label);
    return t('portJoined', at.label, others.map((id) => built.ports.find((p) => p.id === id)?.label ?? id).join(', '));
  };

  const finish = (): void => {
    let made = false;
    change((s) => {
      const p = s.parts.find((q) => q.id === part.id);
      if (!p) return;
      p.name = name;
      // an empty field gets the next free name
      const names = Object.fromEntries(Object.entries(coils).filter(([, v]) => v.trim()));
      if (JSON.stringify(names) !== JSON.stringify(p.coils ?? {})) p.coils = names;
      if (spec !== start) changeValve(s, part.id, spec);
      else fillLinks(s.parts, p);
      for (const which of coilSides(spec)) {
        const drive = drives[which];
        const coil = p.coils?.[which];
        if (!drive || !coil || hasCoil(which)) continue;
        addDrive(s, currentSheet(), { type: p.type, valve: spec }, coil, drive === COIL ? undefined : drive);
        made = true;
      }
    });
    close();
    if (made) say('driveAdded');
  };
  const groups = controlGroups(oil);
  const known = coilsForValve(parts, part).map((c) => ({
    value: c.name,
    label: c.name,
    ...(c.usedBy ? { note: t('usedBy', c.usedBy) } : {}),
  }));
  // the ports of these stand one grid step apart
  const isTight = Number(kind) > 4;
  const width = built.box.x1 - built.box.x0;
  const height = built.box.y1 - built.box.y0;

  /** One control of a group on one side. The others on this side stay */
  const control = (which: Side, group: ControlGroup) => {
    const now = splitSide(spec[which]);
    const own = now.find((kinds) => group.controls.some((c) => sameGroup(c.kinds, kinds))) ?? [];
    const value = own.join('+') || 'none';
    const isListed = group.controls.some((c) => c.kinds.join('+') === value);
    const label = `${t(which === 'left' ? 'onTheLeft' : 'onTheRight')}: ${t(group.key)}`;
    return (
      <Choice<string>
        label={label}
        value={value}
        options={[
          { value: 'none', label: t('ctlNone') },
          ...group.controls.map((c) => ({
            value: c.kinds.join('+'),
            label: t(c.key),
            picture: <ActuatorPicture kinds={c.kinds} side={which} />,
          })),
          // something the list does not have, for example a proportional solenoid, stays until it is changed
          ...(isListed || value === 'none'
            ? []
            : [{ value, label: t('ctlOther'), picture: <ActuatorPicture kinds={own} side={which} /> }]),
        ]}
        onChange={(next) => {
          if (next === value) return;
          const added = group.controls.find((c) => c.kinds.join('+') === next)?.kinds ?? [];
          const all = [...now.filter((kinds) => kinds !== own), added];
          // the order of the groups is the order from top to bottom
          const place = (kinds: readonly Actuator[]): number =>
            groups.findIndex((g) => g.controls.some((c) => sameGroup(c.kinds, kinds)));
          set({ ...spec, [which]: all.toSorted((a, b) => place(a) - place(b)).flat() });
        }}
      />
    );
  };

  return (
    <Dialog
      wide
      onClose={close}
      title={
        <span className="row">
          {t('valveTitle', `${spec.ports}/${spec.cells.length}`)}
          <input
            className="text name"
            aria-label={t('name')}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
        </span>
      }
    >
      <div className="valve">
        <div>
          <div className="valve-view">
            <svg
              viewBox={`${built.box.x0 - 8} ${built.box.y0 - 9} ${width + 16} ${height + 18}`}
              fill="none"
              stroke="#17242B"
              strokeWidth="1"
              strokeLinejoin="round"
              strokeLinecap="round"
              role="img"
              aria-label={t('valveTitle', `${spec.ports}/${spec.cells.length}`)}
            >
              <path d={built.shape.d} />
              <path d={built.shape.dashed} strokeDasharray="3 2" />
              <path d={built.shape.solid} fill="#17242B" />
              {flows.map((f) => (
                <path key={f.d} d={f.d} className="flow" strokeWidth="2" />
              ))}
              {built.ports.map((p) => {
                const [dx, dy] = { u: [0, -4.5], d: [0, 4.5], l: [-4.5, 0], r: [4.5, 0] }[p.dir] as [number, number];
                const on = port === p.id || flows.some((f) => f.ports.includes(p.id));
                return (
                  <g
                    key={p.id}
                    className={on ? 'tag on' : 'tag'}
                    onPointerEnter={() => setPort(p.id)}
                    onPointerLeave={() => setPort(null)}
                  >
                    <circle cx={p.x + dx} cy={p.y + dy} r={isTight ? 2.8 : 4} />
                    <text
                      x={p.x + dx}
                      y={p.y + dy + (isTight ? 1.3 : 1.6)}
                      textAnchor="middle"
                      fontSize={isTight ? 3.6 : 4.4}
                    >
                      {p.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <p className="faint" aria-live="polite">
            {tip()}
          </p>
          <h3>{t('restPosition')}</h3>
          {/* biome-ignore lint/a11y/useSemanticElements: buttons that choose one position */}
          <div className="switch" role="group" aria-label={t('restPosition')}>
            {positions.map((p, i) => (
              <button
                key={p}
                type="button"
                aria-pressed={restPosition(spec) === i}
                onClick={() => set({ ...spec, rest: i })}
              >
                {count === 4 ? i + 1 : p}
              </button>
            ))}
          </div>
          {[...spec.left, ...spec.right].includes('int') && (
            <label className="check">
              <input
                type="checkbox"
                checked={spec.externalPilot === true}
                onChange={(e) =>
                  set(e.target.checked ? { ...spec, externalPilot: true } : without(spec, 'externalPilot'))
                }
              />
              {t('externalPilot')}
            </label>
          )}
        </div>
        <div>
          <div className="fields">
            <div>
              <h3>{t('positions')}</h3>
              {/* biome-ignore lint/a11y/useSemanticElements: buttons that choose a number */}
              <div className="switch" role="group" aria-label={t('positions')}>
                {COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={count === n}
                    onClick={() => n !== count && setCells(withCount(spec.cells, n, START[kind].middle))}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h3>{t('ports')}</h3>
              {/* biome-ignore lint/a11y/useSemanticElements: buttons that choose a number */}
              <div className="switch" role="group" aria-label={t('ports')}>
                {KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={kind === k}
                    onClick={() => {
                      if (k === kind) return;
                      const { two, middle } = START[k];
                      set({
                        ...without(spec, 'exhaust', 'vents', 'restrictor'),
                        ports: k,
                        cells: withCount(two, count, middle),
                      });
                    }}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <h3>{t('flows')}</h3>
          {positions.map((p, i) => (
            // biome-ignore lint/a11y/useSemanticElements: buttons that choose one picture
            <div key={p} className="pictures" role="group" aria-label={p}>
              <span>{count === 4 ? i + 1 : p}</span>
              <div>
                {/* a position from a file can have its own way of joining the ports */}
                {waysOf(kind, start.ports === kind ? (start.cells[i] ?? '') : '', spec.cells[i] ?? '').map((flow) => (
                  <button
                    key={joinsOf(flow)}
                    type="button"
                    aria-label={flow}
                    aria-pressed={spec.cells[i] === flow}
                    onClick={() => setCell(i, flow)}
                  >
                    <CellPicture kind={kind} flow={flow} />
                  </button>
                ))}
                {count > 2 && (
                  <button
                    type="button"
                    className="drop"
                    title={t('removePosition')}
                    aria-label={t('removePosition')}
                    onClick={() => setCells(spec.cells.filter((_, j) => j !== i))}
                  >
                    <Icon name="close" size={16} />
                  </button>
                )}
                {(spec.cells[i] ?? '').split(' ').some(arrowEnds) && (
                  <p className="arrows">
                    {(spec.cells[i] ?? '').split(' ').map((token, k, all) => {
                      const ends = arrowEnds(token);
                      if (!ends) return null;
                      const text = `${portName(ends[0])} ${token.includes('<') ? '↔' : '→'} ${portName(ends[1])}`;
                      return (
                        <button
                          key={ends.toSorted().join('')}
                          type="button"
                          title={t('turnArrow')}
                          aria-label={`${text}. ${t('turnArrow')}`}
                          onClick={() => setCell(i, all.with(k, turnArrow(token)).join(' '))}
                        >
                          {text}
                        </button>
                      );
                    })}
                  </p>
                )}
              </div>
            </div>
          ))}
          {!oil && EXHAUSTS[kind].length > 0 && (
            <>
              <h3>{t('exhaust')}</h3>
              {EXHAUSTS[kind].map((k) => (
                // biome-ignore lint/a11y/useSemanticElements: buttons that choose one picture
                <div key={k} className="pictures" role="group" aria-label={t('port', k)}>
                  <span>{t('port', k)}</span>
                  <div>
                    {VENT_KINDS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        title={t(VENTS[v])}
                        aria-label={t(VENTS[v])}
                        aria-pressed={(ventOf(spec, k) ?? 'pipe') === v}
                        onClick={() => set({ ...spec, vents: { ...spec.vents, [k]: v } })}
                      >
                        <svg
                          viewBox="-10 -2 20 20"
                          width="34"
                          height="34"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.1"
                          aria-hidden="true"
                        >
                          <path d={`M-9 0H9${drawVent(v, 0, 0)}`} />
                        </svg>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
      <table className="controls">
        <thead>
          <tr>
            <td />
            {groups.map((g) => (
              <th key={g.key} scope="col">
                {t(g.key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['left', 'right'] as const).map((which) => (
            <tr key={which}>
              <th scope="row">{t(which === 'left' ? 'onTheLeft' : 'onTheRight')}</th>
              {groups.map((g) => (
                <td key={g.key}>{control(which, g)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {coilSides(spec).length > 0 && (
        <div className="coils">
          {coilSides(spec).map((which) => (
            <div key={which} className="coil">
              <div className="field">
                {t(which === 'left' ? 'coilLeft' : 'coilRight')}
                <NameInput
                  label={t(which === 'left' ? 'coilLeft' : 'coilRight')}
                  value={coils[which] ?? ''}
                  placeholder={which === 'left' ? '1M1' : '1M2'}
                  options={known}
                  empty={t('noCoilsYet')}
                  onChange={(value) => setCoils({ ...coils, [which]: value })}
                />
              </div>
              {!hasCoil(which) && (
                <div className="field">
                  {t('drivenBy')}
                  <Choice
                    label={t('drivenBy')}
                    value={drives[which] ?? ''}
                    options={[
                      { value: '', label: t('driveNone') },
                      { value: COIL, label: t('driveCoil') },
                      ...(spec.proportional ? [] : relays).map((r) => ({
                        value: r,
                        label: t('driveRelay', r),
                        note: t('driveRelayNote'),
                      })),
                    ]}
                    onChange={(drive) => setDrives({ ...drives, [which]: drive })}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="dialog-end between">
        <button
          type="button"
          className="plain"
          onClick={() => {
            finish();
            select([part.id]);
            setDialog('own');
          }}
        >
          {t('saveOwn')}
        </button>
        <span className="row">
          <button type="button" className="plain" onClick={close}>
            {t('cancel')}
          </button>
          <button type="button" className="main" onClick={finish}>
            {t('done')}
          </button>
        </span>
      </div>
    </Dialog>
  );
};

export const ValveWindow = () => {
  const id = useEditor((s) => s.valveOf);
  const part = useEditor((s) => s.circuit.parts.find((p) => p.id === s.valveOf));
  const spec = part && valveOf(part);
  return id && part && spec ? <Editor key={id} part={part} start={spec} /> : null;
};
