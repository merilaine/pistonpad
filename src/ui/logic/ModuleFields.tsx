import { LETTERS, rangeOf, sizeOf, TERMINAL_FIELDS, type TerminalField } from '../../catalog/module.ts';
import { heldTerminal, resizeModule } from '../../circuit/logic.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import { change, openProgram, useEditor } from '../state/editor.ts';
import { useT } from '../state/text.ts';

const PRESETS = [
  [8, 4],
  [8, 8],
  [16, 16],
  [32, 32],
] as const;

/** Number of inputs or outputs: minus, plus and a line to drag. It does not go below a terminal that is used */
const Terminals = ({ part, field }: { readonly part: PlacedPart; readonly field: TerminalField }) => {
  const t = useT();
  const circuit = useEditor((s) => s.circuit);
  const editing = useEditor((s) => s.editing);
  const [fewest, most] = rangeOf(field);
  const value = sizeOf(part.fields)[field];
  const held = heldTerminal(circuit, part, field);
  const least = Math.max(fewest, held.n);
  const set = (n: number): void => change((s) => resizeModule(s, part.id, field, n), field + part.id);
  return (
    <div className="terminals">
      <div>
        <span>{t(field)}</span>
        <button
          type="button"
          aria-label={t('oneLess', t(field))}
          disabled={!editing || value <= least}
          onClick={() => set(value - 1)}
        >
          −
        </button>
        <output>{value}</output>
        <button
          type="button"
          aria-label={t('oneMore', t(field))}
          disabled={!editing || value >= most}
          onClick={() => set(value + 1)}
        >
          +
        </button>
      </div>
      <input
        type="range"
        aria-label={t(field)}
        min={least}
        max={most}
        value={value}
        disabled={!editing}
        onChange={(e) => set(Number(e.target.value))}
      />
      <p className="faint">
        {value <= least && held.n > 0
          ? t(held.by === 'wire' ? 'heldByWire' : 'heldByProgram', `${LETTERS[field]}${held.n}`)
          : t('upTo', most)}
      </p>
    </div>
  );
};

/** Settings of a logic module */
export const ModuleFields = ({ part }: { readonly part: PlacedPart }) => {
  const t = useT();
  const circuit = useEditor((s) => s.circuit);
  const editing = useEditor((s) => s.editing);
  const { inputs, outputs } = sizeOf(part.fields);
  const [i, q] = [heldTerminal(circuit, part, 'inputs').n, heldTerminal(circuit, part, 'outputs').n];
  return (
    <div className="module-fields">
      <label className="field">
        {t('name')}
        <input
          value={part.name}
          maxLength={60}
          disabled={!editing}
          onChange={(e) => {
            const { value } = e.target;
            change((s) => {
              const p = s.parts.find((x) => x.id === part.id);
              if (p) p.name = value;
            }, `name${part.id}`);
          }}
        />
      </label>
      <button type="button" className="plain open-program" onClick={() => openProgram(part.id)}>
        {t('programOpen', part.name)}
      </button>
      <p className="faint">{t('modulePresets')}</p>
      <div className="presets">
        {PRESETS.map(([a, b]) => (
          <button
            key={`${a}/${b}`}
            type="button"
            aria-pressed={inputs === a && outputs === b}
            disabled={!editing || a < i || b < q}
            onClick={() =>
              change((s) => {
                resizeModule(s, part.id, 'inputs', a);
                resizeModule(s, part.id, 'outputs', b);
              })
            }
          >
            {a} / {b}
          </button>
        ))}
      </div>
      {TERMINAL_FIELDS.map((field) => (
        <Terminals key={field} part={part} field={field} />
      ))}
    </div>
  );
};
