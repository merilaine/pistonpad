import type { FieldId } from '../../catalog/types.ts';
import { formatNumber } from '../../circuit/labels.ts';
import { partTitle } from '../../circuit/title.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import type { Lang } from '../../i18n/lang.ts';
import { isProtection } from '../../simulation/power.ts';
import type { Problem } from '../../simulation/problems.ts';
import { FieldInput, setField } from '../common/PartFields.tsx';
import { goToPart } from '../sheet/jump.ts';
import { useEditor } from '../state/editor.ts';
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

/** Beside the running sheet: what is forgotten in the circuit and what can be turned */
export const RunPanel = () => {
  const t = useT();
  const lang = useLang();
  const parts = useEditor((s) => s.circuit.parts);
  const lines = useEditor((s) => s.circuit.lines);
  const problems = useRun((s) => s.problems);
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
      <p className="what">{t('liveHow')}</p>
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
          <h2>{t('liveValues')}</h2>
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
