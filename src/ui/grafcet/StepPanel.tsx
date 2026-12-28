import type { Draft } from 'immer';
import { coilNote, coilsOf, inputsOf, termNote } from '../../circuit/grafcet.ts';
import { GRAFCET_MODES, type GrafcetAction, type GrafcetStep, type GrafcetTerm } from '../../circuit/types.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Choice } from '../common/Choice.tsx';
import { Icon } from '../common/Icon.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import type { Option } from '../common/OptionList.tsx';
import { change, useEditor } from '../state/editor.ts';
import { useGrafcet } from '../state/grafcet.ts';
import { useLang, useT } from '../state/text.ts';

const MODES: Readonly<Record<GrafcetAction['mode'], MessageKey>> = {
  while: 'modeWhile',
  set: 'modeSet',
  reset: 'modeReset',
};

const changeStep = (id: string, recipe: (step: Draft<GrafcetStep>) => void, tag = ''): void =>
  change((s) => {
    const step = s.grafcet?.steps.find((q) => q.id === id);
    if (step) recipe(step);
  }, tag);

/** What a condition asks for as one value of a list */
const codeOf = (term: GrafcetTerm): string =>
  term.kind === 'time'
    ? 'time'
    : term.kind === 'input'
      ? `input:${term.name}`
      : `rod:${term.out ? 1 : 0}:${term.cylinder}`;
const termOf = (code: string): GrafcetTerm => {
  if (code === 'time') return { kind: 'time', seconds: 3 };
  if (code.startsWith('input:')) return { kind: 'input', name: code.slice(6) };
  return { kind: 'rod', out: code[4] === '1', cylinder: code.slice(6) };
};

/** Everything a condition can ask for: buttons, sensors, the ends of every cylinder, time */
const useTerms = (): Option<string>[] => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const { buttons, sensors, cylinders } = inputsOf(circuit);
  const free =
    Array.from({ length: buttons.length + 1 }, (_, i) => `S${i + 1}`).find((n) => !buttons.includes(n)) ?? 'S1';
  const option = (term: GrafcetTerm, label: string): Option<string> => ({
    value: codeOf(term),
    label,
    note: termNote(circuit, term, lang),
  });
  return [
    ...buttons.map((name) => option({ kind: 'input', name }, name)),
    { value: `input:${free}`, label: t('whenNewButton', free) },
    ...sensors.map((p) => option({ kind: 'input', name: p.name }, p.name)),
    ...cylinders.flatMap((c) => [
      option({ kind: 'rod', cylinder: c.id, out: true }, `${c.name}+`),
      option({ kind: 'rod', cylinder: c.id, out: false }, `${c.name}−`),
    ]),
    { value: 'time', label: t('whenTime') },
  ];
};

const Actions = ({ step }: { readonly step: GrafcetStep }) => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const coils = coilsOf(circuit);
  const options = (own?: string): Option<string>[] =>
    [...new Set([...coils, ...(own ? [own] : [])])].map((coil) => ({
      value: coil,
      label: coil,
      note: coilNote(circuit, coil, lang),
    }));
  return (
    <section>
      <h3>{t('stepActions')}</h3>
      {step.actions.length === 0 && <p className="what">{t(coils.length > 0 ? 'stepNoActions' : 'noSolenoids')}</p>}
      {step.actions.map((a, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: an action is known only by its place
        <div key={i} className="chart-row chart-action">
          <Choice
            label={t('actionCoil')}
            value={a.coil}
            options={options(a.coil)}
            onChange={(coil) =>
              changeStep(step.id, (s) => {
                const action = s.actions[i];
                if (action) action.coil = coil;
              })
            }
          />
          <Choice
            label={t('actionMode')}
            value={a.mode}
            options={GRAFCET_MODES.map((mode) => ({ value: mode, label: t(MODES[mode]) }))}
            onChange={(mode) =>
              changeStep(step.id, (s) => {
                const action = s.actions[i];
                if (action) action.mode = mode;
              })
            }
          />
          <button
            type="button"
            className="chart-remove"
            aria-label={t('removeOne', a.coil)}
            title={t('removeOne', a.coil)}
            onClick={() => changeStep(step.id, (s) => void s.actions.splice(i, 1))}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
      {coils.length > 0 && (
        <button
          type="button"
          className="plain"
          onClick={() =>
            changeStep(step.id, (s) => {
              const free = coils.find((coil) => !s.actions.some((a) => a.coil === coil));
              s.actions.push({ coil: free ?? coils[0] ?? '', mode: 'while' });
            })
          }
        >
          {t('actionAdd')}
        </button>
      )}
    </section>
  );
};

const When = ({ step, next }: { readonly step: GrafcetStep; readonly next: number }) => {
  const t = useT();
  const terms = useTerms();
  const known = new Set(terms.map((o) => o.value));
  const setTerm = (i: number, term: GrafcetTerm, tag = ''): void =>
    changeStep(step.id, (s) => void s.when.terms.splice(i, 1, term), tag);
  return (
    <section>
      <h3>{t('whenTitle', next)}</h3>
      {step.when.terms.length > 1 && (
        // biome-ignore lint/a11y/useSemanticElements: two buttons that choose how conditions are joined
        <div className="switch" role="group" aria-label={t('whenJoin')}>
          {(['and', 'or'] as const).map((join) => (
            <button
              key={join}
              type="button"
              aria-pressed={step.when.join === join}
              onClick={() =>
                changeStep(step.id, (s) => {
                  s.when.join = join;
                })
              }
            >
              {t(join === 'and' ? 'whenAnd' : 'whenOr')}
            </button>
          ))}
        </div>
      )}
      {step.when.terms.map((term, i) => {
        const code = codeOf(term);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a condition is known only by its place
          <div key={i} className="chart-row">
            <Choice
              label={t('whenWhat')}
              value={code}
              options={known.has(code) ? terms : [{ value: code, label: '?' }, ...terms]}
              onChange={(value) => setTerm(i, termOf(value))}
            />
            {term.kind === 'time' ? (
              <NumberInput
                label={t('whenSeconds')}
                value={term.seconds}
                max={36000}
                onChange={(seconds) => setTerm(i, { kind: 'time', seconds }, `time${step.id}${i}`)}
              />
            ) : (
              <button
                type="button"
                className="chart-not"
                aria-pressed={term.not === true}
                onClick={() => {
                  const { not, ...rest } = term;
                  setTerm(i, not ? rest : { ...rest, not: true });
                }}
              >
                {t('whenNot')}
              </button>
            )}
            <button
              type="button"
              className="chart-remove"
              aria-label={t('removeOne', t('whenWhat'))}
              title={t('removeOne', t('whenWhat'))}
              onClick={() => changeStep(step.id, (s) => void s.when.terms.splice(i, 1))}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="plain"
        onClick={() =>
          changeStep(step.id, (s) => {
            const used = new Set(step.when.terms.map(codeOf));
            const free = terms.find((o) => !used.has(o.value));
            s.when.terms.push(termOf(free?.value ?? 'time'));
          })
        }
      >
        {t('whenAdd')}
      </button>
    </section>
  );
};

/** Beside the chart: what the chosen step switches and when the next one begins */
export const StepPanel = () => {
  const t = useT();
  const grafcet = useEditor((s) => s.circuit.grafcet);
  const id = useGrafcet((s) => s.step);
  if (!grafcet) return null;
  const at = grafcet.steps.findIndex((s) => s.id === id);
  const step = grafcet.steps[at];
  const back = Math.max(
    0,
    grafcet.steps.findIndex((s) => s.id === grafcet.back),
  );
  const isLast = at === grafcet.steps.length - 1;
  return (
    <aside className="library step-panel" aria-label={t('grafcet')}>
      {step ? (
        <>
          <h2>{t('stepN', at + 1)}</h2>
          <Actions step={step} />
          <When step={step} next={(isLast ? back : at + 1) + 1} />
          {isLast && (
            <section>
              <h3>{t('backTo')}</h3>
              <Choice
                label={t('backTo')}
                value={grafcet.steps[back]?.id ?? ''}
                options={grafcet.steps.map((s, i) => ({ value: s.id, label: t('stepN', i + 1) }))}
                onChange={(value) =>
                  change((s) => {
                    if (s.grafcet) s.grafcet.back = value;
                  })
                }
              />
            </section>
          )}
        </>
      ) : (
        <p className="what">{t('grafcetPick')}</p>
      )}
    </aside>
  );
};
