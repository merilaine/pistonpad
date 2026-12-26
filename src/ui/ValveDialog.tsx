import { useMemo, useState } from 'react';
import { type Actuator, type ValveKind, type ValveSpec, VENT_KINDS, type VentKind } from '../catalog/types.ts';
import { buildValve, drawVent, restPosition, ventOf } from '../catalog/valve.ts';
import type { MessageKey } from '../i18n/index.ts';
import { changeValve } from '../scheme/ops.ts';
import { valveOf } from '../scheme/parts.ts';
import type { PlacedPart } from '../scheme/types.ts';
import { controls } from './ActuatorMenu.tsx';
import { Dialog } from './Dialog.tsx';
import { change, useEditor } from './store.ts';
import { useT } from './t.ts';

type Kind = Extract<ValveKind, '2' | '3' | '4' | '5'>;
const KINDS: readonly Kind[] = ['2', '3', '4', '5'];

/** Ways the ports can be joined in one position */
const FLOWS: Readonly<Record<Kind, readonly string[]>> = {
  '2': ['1>2', '1x 2x'],
  '3': ['1>2 3x', '2>3 1x', '1x 2x 3x'],
  '4': ['1>4 2>3', '1>2 4>3', '1x 2x 3x 4x', '1=3 2x 4x', '4~2~3 1x', '1~2~3~4'],
  '5': ['1>4 2>3 5x', '1>2 4>5 3x', '1x 2x 3x 4x 5x', '4>5 2>3 1x', '1>4 1>2 3x 5x'],
};

const START: Readonly<Record<Kind, { readonly two: readonly string[]; readonly middle: string }>> = {
  '2': { two: ['1>2', '1x 2x'], middle: '1x 2x' },
  '3': { two: ['1>2 3x', '2>3 1x'], middle: '1x 2x 3x' },
  '4': { two: ['1>4 2>3', '1>2 4>3'], middle: '1x 2x 3x 4x' },
  '5': { two: ['1>4 2>3 5x', '1>2 4>5 3x'], middle: '1x 2x 3x 4x 5x' },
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
const CellPicture = ({ kind, flow }: { readonly kind: Kind; readonly flow: string }) => {
  const { shape, box } = useMemo(
    () => buildValve({ ports: kind, cells: [flow, flow], left: [], right: [], rest: 0 }, 'air'),
    [kind, flow],
  );
  const half = (box.x1 - box.x0) / 2;
  return (
    <svg
      viewBox={`${box.x0 - 1} -13 ${half + 2} 26`}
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

/** Main operating element of a side; springs that centre the valve and pilot stages are added to it */
const mainOf = (side: readonly Actuator[]): Actuator | 'none' =>
  side.findLast((k) => k !== 'sprs' && k !== 'int') ?? 'none';

/** A three-position valve goes back to the middle by springs on both sides */
const withCentring = (spec: ValveSpec): ValveSpec => {
  const strip = (side: readonly Actuator[]): Actuator[] => side.filter((k) => k !== 'sprs');
  const [left, right] = [strip(spec.left), strip(spec.right)];
  const active = (side: readonly Actuator[]): boolean => side.length > 0 && !['spr', 'sel'].includes(mainOf(side));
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
  const [spec, setSpec] = useState(start);
  const [name, setName] = useState(part.name);
  const [port, setPort] = useState<string | null>(null);
  const kind = KINDS.find((k) => k === spec.ports);
  const built = useMemo(() => buildValve(spec, oil ? 'oil' : 'air'), [spec, oil]);
  const close = (): void => useEditor.setState({ valveOf: null });
  const set = (next: ValveSpec): void => setSpec(withCentring(next));

  const positions: readonly MessageKey[] =
    spec.cells.length === 3 ? ['posLeft', 'posMiddle', 'posRight'] : ['posLeft', 'posRight'];
  const flows = port ? built.flows.filter((f) => f.ports.includes(port)) : [];
  const list = controls(oil);
  const width = built.box.x1 - built.box.x0;
  const height = built.box.y1 - built.box.y0;

  const side = (which: 'left' | 'right') => (
    <label className="field">
      {t(which === 'left' ? 'leftControl' : 'rightControl')}
      <select
        value={
          list.some((c) => c.kinds[0] === mainOf(spec[which]))
            ? mainOf(spec[which])
            : spec[which].length > 0
              ? 'keep'
              : 'none'
        }
        onChange={(e) => {
          const { value } = e.target;
          if (value !== 'keep') set({ ...spec, [which]: value === 'none' ? [] : [value as Actuator] });
        }}
      >
        <option value="none">{t('ctlNone')}</option>
        {list.map((c) => (
          <option key={c.key} value={c.kinds[0]}>
            {t(c.key)}
          </option>
        ))}
        {spec[which].length > 0 && !list.some((c) => c.kinds[0] === mainOf(spec[which])) && (
          <option value="keep">…</option>
        )}
      </select>
    </label>
  );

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
              strokeWidth="1.3"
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
                    <circle cx={p.x + dx} cy={p.y + dy} r="4" />
                    <text x={p.x + dx} y={p.y + dy + 1.6} textAnchor="middle" fontSize="4.4">
                      {p.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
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
                {t(p)}
              </button>
            ))}
          </div>
        </div>
        <div>
          {kind && (
            <>
              <div className="fields">
                <div>
                  <h3>{t('positions')}</h3>
                  {/* biome-ignore lint/a11y/useSemanticElements: buttons that choose a number */}
                  <div className="switch" role="group" aria-label={t('positions')}>
                    {[2, 3].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={spec.cells.length === n}
                        onClick={() => {
                          if (spec.cells.length === n) return;
                          const [a = '', b = '', c = ''] = spec.cells;
                          set({ ...without(spec, 'rest'), cells: n === 3 ? [a, START[kind].middle, b] : [a, c] });
                        }}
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
                          const [a = '', b = ''] = START[k].two;
                          const cells = spec.cells.length === 3 ? [a, START[k].middle, b] : [a, b];
                          set({
                            ...without(spec, 'exhaust', 'vents', 'externalPilot', 'proportional', 'restrictor'),
                            ports: k,
                            cells,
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
                <div key={p} className="pictures" role="group" aria-label={t(p)}>
                  <span>{t(p)}</span>
                  {FLOWS[kind].map((flow) => (
                    <button
                      key={flow}
                      type="button"
                      aria-label={flow}
                      aria-pressed={spec.cells[i] === flow}
                      onClick={() => set({ ...spec, cells: spec.cells.map((c, j) => (j === i ? flow : c)) })}
                    >
                      <CellPicture kind={kind} flow={flow} />
                    </button>
                  ))}
                </div>
              ))}
              {!oil && ['3', '5'].some((k) => k <= kind) && kind !== '2' && (
                <>
                  <h3>{t('exhaust')}</h3>
                  {(kind === '5' ? ['5', '3'] : ['3']).map((k) => (
                    // biome-ignore lint/a11y/useSemanticElements: buttons that choose one picture
                    <div key={k} className="pictures" role="group" aria-label={t('port', k)}>
                      <span>{t('port', k)}</span>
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
                  ))}
                </>
              )}
            </>
          )}
          <div className="fields spaced">
            {side('left')}
            {side('right')}
          </div>
        </div>
      </div>
      <div className="dialog-end">
        <button type="button" className="plain" onClick={close}>
          {t('cancel')}
        </button>
        <button
          type="button"
          className="main"
          onClick={() => {
            change((s) => {
              const p = s.parts.find((q) => q.id === part.id);
              if (p) p.name = name;
              if (spec !== start) changeValve(s, part.id, spec);
            });
            close();
          }}
        >
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};

export const ValveDialog = () => {
  const id = useEditor((s) => s.valveOf);
  const part = useEditor((s) => s.scheme.parts.find((p) => p.id === s.valveOf));
  const spec = part && valveOf(part);
  return id && part && spec ? <Editor key={id} part={part} start={spec} /> : null;
};
