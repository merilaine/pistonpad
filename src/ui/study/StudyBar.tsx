import { Icon } from '../common/Icon.tsx';
import { useEditor } from '../state/editor.ts';
import { stopRun } from '../state/run.ts';
import { checkTask, leaveStudy, useStudy } from '../state/study.ts';
import { useLang, useT } from '../state/text.ts';

const Close = () => {
  const t = useT();
  return (
    <button type="button" className="close" aria-label={t('close')} title={t('close')} onClick={leaveStudy}>
      <Icon name="close" size={18} />
    </button>
  );
};

/** What has to be done, above the sheet: the text of a task with its check */
export const StudyBar = () => {
  const t = useT();
  const lang = useLang();
  const mode = useStudy((s) => s.mode);
  const busy = useStudy((s) => s.busy);
  const fileId = useEditor((s) => s.fileId);
  if (!mode || mode.fileId !== fileId) return null;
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
};
