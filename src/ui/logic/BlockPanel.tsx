import type { Draft } from 'immer';
import { Fragment } from 'react';
import { blockName, type ParamDef } from '../../blocks/index.ts';
import { clockText, DAY_NAMES } from '../../blocks/words.ts';
import {
  canReferTo,
  defOf,
  freeNumber,
  isOutput,
  isTerminal,
  mostOf,
  nameOfBlock,
  paramOf,
  pinsOf,
  setParam,
  setRef,
} from '../../circuit/logic.ts';
import { terminalNames } from '../../circuit/logicDraw.ts';
import { MESSAGE_MAX, secondsIn, UNIT_NAMES, unitOf } from '../../circuit/logicText.ts';
import { type LogicBlock, type LogicWire, TIME_UNITS, type TimeUnit } from '../../circuit/types.ts';
import { CommentField } from '../comments/CommentField.tsx';
import { Choice } from '../common/Choice.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import { blockComment } from '../state/comments.ts';
import { programModule, useEditor } from '../state/editor.ts';
import { changeProgram, removeChosen, useLogic, useProgram } from '../state/logic.ts';
import { useLang, useT } from '../state/text.ts';

const edit = (id: string, recipe: (block: Draft<LogicBlock>) => void, tag = ''): void =>
  changeProgram((p) => {
    const block = p.blocks.find((b) => b.id === id);
    if (block) recipe(block);
  }, tag && `${tag}${id}`);

/** Time with its unit: the number stays the same when the unit changes */
const TimeInput = ({ block, param }: { readonly block: LogicBlock; readonly param: ParamDef }) => {
  const t = useT();
  const lang = useLang();
  const unit = unitOf(block, param.id);
  const value = Math.round((paramOf(block, param.id) / secondsIn(unit)) * 1000) / 1000;
  const write = (amount: number, u: TimeUnit): void =>
    changeProgram((p) => {
      setParam(p, block.id, param.id, Math.min(param.most, amount * secondsIn(u)));
      const b = p.blocks.find((q) => q.id === block.id);
      if (b) b.units = { ...b.units, [param.id]: u };
    }, `${param.id}${block.id}`);
  return (
    <div className="time-field">
      <NumberInput
        label={param.names[lang]}
        value={value}
        max={param.most / secondsIn(unit)}
        onChange={(v) => write(v, unit)}
      />
      <Choice
        label={t('timeUnit')}
        value={unit}
        options={TIME_UNITS.map((u) => ({ value: u, label: UNIT_NAMES[u][lang] }))}
        onChange={(u) => write(value, u)}
      />
    </div>
  );
};

interface ValueProps {
  readonly param: ParamDef;
  readonly value: number;
  readonly onChange: (value: number) => void;
}

const DaysInput = ({ param, value, onChange }: ValueProps) => {
  const lang = useLang();
  return (
    <fieldset className="days-field">
      <legend>{param.names[lang]}</legend>
      {DAY_NAMES[lang].map((name, i) => (
        <button
          key={name}
          type="button"
          aria-pressed={(value & (1 << i)) !== 0}
          onClick={() => onChange(value ^ (1 << i))}
        >
          {name}
        </button>
      ))}
    </fieldset>
  );
};

const ClockInput = ({ param, value, onChange }: ValueProps) => {
  const lang = useLang();
  return (
    <label className="field">
      {param.names[lang]}
      <input
        type="time"
        value={value < 0 ? '' : clockText(value)}
        onChange={(e) => {
          const [h, m] = e.target.value.split(':').map(Number);
          onChange(h === undefined || m === undefined ? -1 : h * 60 + m);
        }}
      />
    </label>
  );
};

/** Day and month: the year does not matter here */
const DateInput = ({ param, value, onChange }: ValueProps) => {
  const lang = useLang();
  const [month, day] = [Math.floor(value / 100), value % 100];
  const last = new Date(Date.UTC(2024, month, 0)).getUTCDate();
  return (
    <div className="time-field date-field">
      <NumberInput
        label={param.names[lang]}
        value={day}
        min={1}
        max={last}
        onChange={(d) => onChange(month * 100 + Math.round(d))}
      />
      <Choice
        label={param.names[lang]}
        value={String(month)}
        options={Array.from({ length: 12 }, (_, i) => ({
          value: String(i + 1),
          label: new Date(Date.UTC(2024, i, 1)).toLocaleString(lang, { month: 'long', timeZone: 'UTC' }),
        }))}
        onChange={(m) => onChange(Number(m) * 100 + Math.min(day, new Date(Date.UTC(2024, Number(m), 0)).getUTCDate()))}
      />
    </div>
  );
};

const OwnValue = ({ block, param }: { readonly block: LogicBlock; readonly param: ParamDef }) => {
  const lang = useLang();
  const value = paramOf(block, param.id);
  const step = 10 ** (param.digits ?? 0);
  const write = (v: number): void => changeProgram((p) => setParam(p, block.id, param.id, v), `${param.id}${block.id}`);
  if (param.kind === 'time') return <TimeInput block={block} param={param} />;
  if (param.kind === 'days') return <DaysInput param={param} value={value} onChange={write} />;
  if (param.kind === 'clock') return <ClockInput param={param} value={value} onChange={write} />;
  if (param.kind === 'date') return <DateInput param={param} value={value} onChange={write} />;
  if (param.choices)
    return (
      <div className="field wide">
        {param.names[lang]}
        <Choice
          label={param.names[lang]}
          value={String(value)}
          options={param.choices.map((c, i) => ({ value: String(i), label: c[lang] }))}
          onChange={(v) => write(Number(v))}
        />
      </div>
    );
  return (
    <NumberInput
      label={param.names[lang]}
      value={value}
      min={param.least}
      max={param.most}
      onChange={(v) => write(Math.round(v * step) / step)}
    />
  );
};

/** A setting has its own number, or takes the value of another block */
export const ParamInput = ({ block, param }: { readonly block: LogicBlock; readonly param: ParamDef }) => {
  const t = useT();
  const lang = useLang();
  const program = useProgram();
  const isBlock = param.kind === 'block';
  const sources = program.blocks.filter((b) => canReferTo(program, block, param.id, b.id));
  if (!param.canRefer && !isBlock) return <OwnValue block={block} param={param} />;
  const source = block.refs?.[param.id] ?? '';
  const choice = (
    <Choice
      label={isBlock ? param.names[lang] : `${param.names[lang]}: ${t('logicFrom')}`}
      value={source}
      options={[
        { value: '', label: isBlock ? '—' : t('logicPlain') },
        ...sources.map((b) => ({ value: b.id, label: nameOfBlock(b), note: b.note || defOf(b).code })),
      ]}
      onChange={(id) => changeProgram((p) => setRef(p, block.id, param.id, id || undefined))}
    />
  );
  if (isBlock)
    return (
      <div className="field">
        {param.names[lang]}
        {choice}
      </div>
    );
  if (sources.length === 0 && !source) return <OwnValue block={block} param={param} />;
  return (
    <div className={source ? 'value-field taken' : 'value-field'}>
      {source ? <div className="field">{param.names[lang]}</div> : <OwnValue block={block} param={param} />}
      {choice}
    </div>
  );
};

/** Which terminal, flag or button the block is, with what is wired there */
const NumberChoice = ({ block }: { readonly block: LogicBlock }) => {
  const t = useT();
  const circuit = useEditor((s) => s.circuit);
  const module = useEditor(programModule);
  const program = useProgram();
  if (!module) return null;
  const most = mostOf(block.type, module);
  if (most === 0) return null;
  const names = isTerminal(block.type) ? terminalNames(circuit, module) : new Map<string, string>();
  const taken = new Set(program.blocks.filter((b) => b.type === block.type && b.id !== block.id).map((b) => b.n));
  const options = Array.from({ length: Math.max(most, block.n) }, (_, i) => i + 1)
    .filter((n) => !isOutput(block.type) || !taken.has(n))
    .map((n) => {
      const label = nameOfBlock({ ...block, n });
      const note = names.get(label);
      return { value: String(n), label, ...(note ? { note } : {}) };
    });
  return (
    <div className="field">
      {t('logicNumberOf')}
      <Choice
        label={t('logicNumberOf')}
        value={String(block.n)}
        options={options}
        onChange={(n) =>
          edit(block.id, (b) => {
            b.n = Number(n);
          })
        }
      />
    </div>
  );
};

/** "B7, TON: On-delay" */
export const BlockTitle = ({ block }: { readonly block: LogicBlock }) => {
  const lang = useLang();
  const def = defOf(block);
  const name = nameOfBlock(block);
  const code = name === def.code || def.group === 'io' ? '' : def.code;
  return (
    <>
      <b>{[name, code].filter(Boolean).join(', ') || def.code}</b>: {blockName(def, lang)}
    </>
  );
};

/** What can be set at a block, for the panel and for its window */
export const BlockFields = ({ block }: { readonly block: LogicBlock }) => {
  const t = useT();
  const lang = useLang();
  const def = defOf(block);
  // a number cannot be turned round
  const pins = pinsOf(block).filter((p) => !p.isNumber);
  return (
    <>
      <p className="hint">{def.hint[lang]}</p>
      <div className="fields">
        <NumberChoice block={block} />
        {def.params.map((p) => (
          <ParamInput key={p.id} block={block} param={p} />
        ))}
        {block.type === 'TEXT' && (
          <label className="field wide">
            {t('logicText')}
            <textarea
              value={block.text ?? ''}
              rows={3}
              maxLength={MESSAGE_MAX}
              onChange={(e) => {
                const { value } = e.target;
                edit(
                  block.id,
                  (b) => {
                    if (value) b.text = value;
                    else delete b.text;
                  },
                  'text',
                );
              }}
            />
          </label>
        )}
        <label className="field wide">
          {t('logicNote')}
          <input
            value={block.note ?? ''}
            maxLength={120}
            onChange={(e) => {
              const { value } = e.target;
              edit(
                block.id,
                (b) => {
                  if (value) b.note = value;
                  else delete b.note;
                },
                'note',
              );
            }}
          />
        </label>
      </div>
      {pins.length > 0 && block.type !== 'X' && (
        <fieldset className="turned-pins">
          <legend>{t('logicTurn')}</legend>
          {pins.map((p) => (
            <label key={p.id} className="check">
              <input
                type="checkbox"
                checked={block.not?.includes(p.id) ?? false}
                onChange={() => turnPin(block.id, p.id)}
              />
              {p.names[lang]}
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
};

/** 1 instead of 0 at this input, or the ordinary way again */
export const turnPin = (block: string, pin: string): void =>
  edit(block, (b) => {
    const not = b.not?.includes(pin) ? b.not.filter((q) => q !== pin) : [...(b.not ?? []), pin];
    if (not.length > 0) b.not = not;
    else delete b.not;
  });

const WireFields = ({ wire }: { readonly wire: LogicWire }) => {
  const t = useT();
  const blocks = useProgram().blocks;
  const nameOf = (id: string): string => {
    const b = blocks.find((q) => q.id === id);
    return b ? nameOfBlock(b) || defOf(b).code : '';
  };
  return (
    <>
      <p className="what">
        <b>
          {nameOf(wire.from)} → {nameOf(wire.to)}
        </b>
      </p>
      {wire.x !== undefined && (
        <button
          type="button"
          className="plain"
          onClick={() =>
            changeProgram((p) => {
              const w = p.wires.find((q) => q.id === wire.id);
              if (w) delete w.x;
            })
          }
        >
          {t('straighten')}
        </button>
      )}
      <button type="button" className="plain" onClick={removeChosen}>
        {t('delete')}
      </button>
    </>
  );
};

/** Settings of the chosen block, or how to begin */
export const BlockPanel = () => {
  const t = useT();
  const program = useProgram();
  const chosen = useLogic((s) => s.chosen);
  const module = useEditor(programModule);
  const blocks = program.blocks.filter((b) => chosen.includes(b.id));
  const wire = program.wires.find((w) => w.id === chosen[0]);
  const [block] = blocks;
  if (blocks.length > 1) return <p className="what">{t('manySelected', blocks.length)}</p>;
  if (block)
    return (
      <Fragment key={block.id}>
        <p className="what">
          <BlockTitle block={block} />
        </p>
        <BlockFields block={block} />
        <CommentField {...blockComment(block)} />
      </Fragment>
    );
  if (wire) return <WireFields wire={wire} />;
  return (
    <p className="what">
      {t(program.blocks.length === 0 ? 'logicStart' : 'logicHow')}
      {module && freeNumber(program, 'Q', module) === 0 ? `. ${t('logicNoOutput', module.name)}` : ''}
    </p>
  );
};
