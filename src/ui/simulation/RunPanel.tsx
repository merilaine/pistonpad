import { useMemo } from 'react';
import type { FieldId } from '../../catalog/types.ts';
import { formatNumber } from '../../circuit/labels.ts';
import { partTitle } from '../../circuit/title.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import type { Lang } from '../../i18n/lang.ts';
import { nextSwitch } from '../../simulation/clock.ts';
import { clockBlocksOf } from '../../simulation/logic.ts';
import { isProtection } from '../../simulation/power.ts';
import type { Problem } from '../../simulation/problems.ts';
import { Icon } from '../common/Icon.tsx';
import { FieldInput, setField } from '../common/PartFields.tsx';
import { BlockTitle, ParamInput } from '../logic/BlockPanel.tsx';
import { liveParams } from '../logic/RunningProgram.tsx';
import { OutsideButton, useIsOutside } from '../outside/OutsideButton.tsx';
import { goToPart } from '../sheet/jump.ts';
import { say, useEditor } from '../state/editor.ts';
import { useLogic, useProgram } from '../state/logic.ts';
import { problemText } from '../state/problemText.ts';
import { useRun } from '../state/run.ts';
import { useLang, useT } from '../state/text.ts';

/** Goes to the first part a message is about and lights it up */
const showProblem = (p: Problem): void => {
  const { circuit } = useEditor.getState();
  const part = circuit.parts.find((q) => p.parts.includes(q.id));
  if (part) goToPart(part);
};

/** Values that can change while the circuit works. Sizes and places need a stop */
const LIVE: readonly FieldId[] = [
  'pressureBar',
  'openingPct',
  'delayS',
  'count',
  'loadKg',
  'loadPct',
  'setA',
  'powerW',
  'phaseV',
  'faultOhm',
  'vacuumBar',
  'wave',
  'freqHz',
  'ampV',
  'offsetV',
  'set1V',
  'set2V',
  'set3V',
  'rampS',
];
/** Numbers after the decimal point of the amounts in the list of events */
const eventAmount = (amount: number): number => (amount < 10 ? 1 : 0);

const LiveValue = ({
  part,
  field,
  name,
}: {
  readonly part: PlacedPart;
  readonly field: FieldId;
  readonly name: string;
}) => {
  const t = useT();
  const value = part.fields[field] ?? 0;
  return (
    <li>
      <span className="live-name">{name}</span>
      <FieldInput field={field} value={value} onChange={(v) => setField(part.id, field, v)} />
      {field === 'openingPct' && (
        <input
          type="range"
          aria-label={t(field)}
          min="0"
          max="100"
          value={value}
          onChange={(e) => setField(part.id, field, Number(e.target.value))}
        />
      )}
    </li>
  );
};

/** Parts without a name are counted, so that two supplies can be told apart */
const namesOf = (parts: readonly PlacedPart[], lang: Lang): ReadonlyMap<string, string> => {
  const names = new Map<string, string>();
  for (const part of parts) {
    const title = part.name || partTitle(part, lang);
    const same = parts.filter((p) => !p.name && p.type === part.type);
    names.set(part.id, part.name || same.length < 2 ? title : `${title} ${same.indexOf(part) + 1}`);
  }
  return names;
};

/** Settings of the block that was clicked in the running program: they work at once */
const PickedBlock = () => {
  const t = useT();
  const picked = useLogic((s) => s.picked);
  const block = useProgram().blocks.find((b) => b.id === picked?.block);
  if (!picked || !block) return null;
  return (
    <section className="live-block">
      <div className="live-block-top">
        <h2>
          <BlockTitle block={block} />
        </h2>
        <button type="button" aria-label={t('close')} onClick={() => useLogic.setState({ picked: null })}>
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="fields">
        {liveParams(block).map((p) => (
          <ParamInput key={p.id} block={block} param={p} />
        ))}
      </div>
    </section>
  );
};

/** The clock of the modules: it can be set, and jump to the next switching */
const ModuleClock = () => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const simulation = useRun((s) => s.simulation);
  useRun((s) => s.frame);
  const blocks = useMemo(() => clockBlocksOf(circuit), [circuit]);
  if (!simulation || blocks.length === 0) return null;
  const now = new Date(simulation.clockMs);
  const jump = (): void => {
    const next = nextSwitch(blocks, simulation.clockMs);
    if (next === undefined) return say('clockNever');
    simulation.setClock(next - 2000);
  };
  return (
    <section className="live-clock">
      <h2>{t('clockTitle')}</h2>
      <p aria-live="off">
        {now.toLocaleString(lang, { weekday: 'short', timeZone: 'UTC' })}{' '}
        <b>{now.toLocaleTimeString(lang, { timeZone: 'UTC' })}</b>
      </p>
      <label className="field">
        {t('clockSet')}
        <input
          type="datetime-local"
          value={now.toISOString().slice(0, 16)}
          onChange={(e) => {
            const ms = Date.parse(`${e.target.value}:00Z`);
            if (Number.isFinite(ms)) simulation.setClock(ms);
          }}
        />
      </label>
      <button type="button" className="plain" onClick={jump}>
        {t('clockNext')}
      </button>
    </section>
  );
};

/** Beside the running sheet: what is forgotten in the circuit and what can be turned */
export const RunPanel = () => {
  const t = useT();
  const lang = useLang();
  const parts = useEditor((s) => s.circuit.parts);
  const lines = useEditor((s) => s.circuit.lines);
  const problems = useRun((s) => s.problems);
  const isOut = useIsOutside();
  const events = useRun((s) => s.frame?.events);
  // the load of a cylinder is shown only where there is one
  const live = parts.flatMap((part) =>
    LIVE.filter((f) => part.fields[f] !== undefined && (f !== 'loadKg' || part.fields[f] !== 0)).map((field) => ({
      part,
      field,
    })),
  );
  const names = namesOf(
    live.map((l) => l.part),
    lang,
  );
  return (
    <aside className="library run-panel" aria-label={t('simulation')}>
      {isOut && (
        <div className="outside-top">
          <h2>{t('liveValues')}</h2>
          <OutsideButton kind="values" />
        </div>
      )}
      <p className="what">{t('liveHow')}</p>
      {parts.some((p) => p.program?.blocks.length) && <p className="what">{t('liveBlockHow')}</p>}
      <PickedBlock />
      <ModuleClock />
      {parts.some((p) => isProtection(p.type)) && <p className="what">{t('mainsHow')}</p>}
      {events && events.length > 0 && (
        <section className="problems events" aria-live="polite">
          <h2>{t('events')}</h2>
          <ul>
            {events.slice(-8).map((e) => {
              const part = parts.find((p) => p.id === e.part);
              const area = lines.find((l) => l.id === e.part)?.areaMm2;
              const digits = eventAmount(e.amount);
              return (
                <li key={`${e.timeS}${e.part}${e.kind}`}>
                  <b>{e.timeS.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>{' '}
                  {t(
                    e.kind,
                    part ? part.name || partTitle(part, lang) : area ? formatNumber(area, lang) : '',
                    e.amount.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }),
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {problems.length > 0 && (
        <section className="problems">
          <h2>{t('checkCircuit')}</h2>
          <ul>
            {problems.map((p) => (
              <li key={p.kind + p.parts.join()}>
                <button type="button" onClick={() => showProblem(p)}>
                  {problemText(p, t)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {live.length > 0 && (
        <section>
          {!isOut && (
            <h2>
              {t('liveValues')}
              <OutsideButton kind="values" />
            </h2>
          )}
          <ul className="live">
            {live.map(({ part, field }) => (
              <LiveValue key={part.id + field} part={part} field={field} name={names.get(part.id) ?? ''} />
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
};
