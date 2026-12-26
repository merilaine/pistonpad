import { portsOf } from '../../circuit/parts.ts';
import { partTitle } from '../../circuit/title.ts';
import { Icon } from '../common/Icon.tsx';
import { useEditor } from '../state/editor.ts';
import { stopRun, useRun } from '../state/run.ts';
import { checkTask, guess, leaveStudy, openBroken, showFault, useStudy } from '../state/study.ts';
import { useLang, useT } from '../state/text.ts';

const Close = () => {
  const t = useT();
  return (
    <button type="button" className="close" aria-label={t('close')} title={t('close')} onClick={leaveStudy}>
      <Icon name="close" size={18} />
    </button>
  );
};

/** What has to be done, above the sheet: the text of a task with its check, or the search for a fault */
export const StudyBar = () => {
  const t = useT();
  const lang = useLang();
  const mode = useStudy((s) => s.mode);
  const busy = useStudy((s) => s.busy);
  const fileId = useEditor((s) => s.fileId);
  const circuit = useEditor((s) => s.circuit);
  const [chosen] = useEditor((s) => s.selection);
  const running = useRun((s) => s.simulation !== null);
  if (!mode || mode.fileId !== fileId) return null;
  if (mode.kind === 'task') {
    const { task, results } = mode;
    const passed = results?.every(Boolean);
    return (
      <section className="study-bar" aria-label={task.title[lang]}>
        <div>
          <h2>{task.title[lang]}</h2>
          <p>{task.text[lang]}</p>
          <ul className="goals" aria-live="polite">
            {task.goals.map((goal, i) => {
              const state = results?.[i];
              return (
                <li key={goal.en} className={state === undefined ? '' : state ? 'yes' : 'no'}>
                  <span className="mark" aria-hidden="true">
                    {state === undefined ? '' : <Icon name={state ? 'check' : 'close'} size={14} />}
                  </span>
                  {goal[lang]}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="actions">
          {passed && <b className="passed">{t('taskPassed')}</b>}
          <button
            type="button"
            className="main"
            disabled={busy}
            onClick={() => {
              stopRun();
              checkTask();
            }}
          >
            {t(busy ? 'checking' : 'checkTask')}
          </button>
        </div>
        <Close />
      </section>
    );
  }
  const { answer, tries, example, fault } = mode;
  const nameOf = (id: string | undefined): string => {
    const part = circuit.parts.find((p) => p.id === id);
    if (part) return part.name || partTitle(part, lang);
    const line = circuit.lines.find((l) => l.id === id);
    if (!line) return '';
    // "Wire L1 – FI1:1": which one it is
    const ends = [line.a, line.b].flatMap((e) => {
      const at = 'part' in e ? circuit.parts.find((p) => p.id === e.part) : undefined;
      const port = at && 'part' in e ? portsOf(at).find((q) => q.id === e.port)?.label : '';
      return at ? [(at.name || partTitle(at, lang)) + (port ? `:${port}` : '')] : [];
    });
    const what = t(line.medium === 'electric' ? 'lineWire' : line.medium === 'air' ? 'lineAir' : 'lineOil');
    return ends.length > 0 ? `${what} ${ends.join(' – ')}` : what;
  };
  const over = answer === 'right' || answer === 'shown';
  return (
    <section className="study-bar" aria-label={t('faults')}>
      <div>
        <h2>{t('findFault')}</h2>
        <p>{t('findFaultNote')}</p>
        <p aria-live="polite" className={answer === 'right' ? 'passed' : answer === 'wrong' ? 'missed' : ''}>
          {answer === 'wrong' && t('faultWrong', tries)}
          {over && `${t(answer === 'right' ? 'faultRight' : 'faultShown')} ${nameOf(fault.id)}. `}
          {over && t(fault.kind === 'line' ? 'faultLine' : fault.kind === 'stuck' ? 'faultStuck' : 'faultTerminal')}
        </p>
      </div>
      <div className="actions">
        {over ? (
          <button
            type="button"
            className="main"
            disabled={busy}
            onClick={() => {
              stopRun();
              openBroken(example);
            }}
          >
            {t(busy ? 'breaking' : 'nextFault')}
          </button>
        ) : (
          <>
            <button type="button" className="main" disabled={!chosen || running} onClick={guess}>
              {chosen && !running ? t('itIsHere', nameOf(chosen)) : t('chooseFault')}
            </button>
            <button
              type="button"
              className="plain"
              onClick={() => {
                stopRun();
                showFault();
              }}
            >
              {t('showFault')}
            </button>
          </>
        )}
      </div>
      <Close />
    </section>
  );
};
