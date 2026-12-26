import { examples } from '../../study/examples.ts';
import { TASKS } from '../../study/tasks.ts';
import { Icon } from '../common/Icon.tsx';
import { Top } from '../help/Top.tsx';
import { Preview } from '../start/Preview.tsx';
import { usePrefs } from '../state/prefs.ts';
import { openBroken, openExample, openTask, useStudy } from '../state/study.ts';
import { DOMAIN_NAMES, useLang, useT } from '../state/text.ts';

/** Ready circuits, tasks the program checks by itself, and circuits with something broken inside */
export const Study = () => {
  const t = useT();
  const lang = useLang();
  const done = usePrefs((s) => s.tasksDone);
  const busy = useStudy((s) => s.busy);
  return (
    <div className="page study">
      <Top title={t('study')} />
      <main>
        <h1>{t('examples')}</h1>
        <p className="lead">{t('examplesNote')}</p>
        <ul className="saved">
          {examples().map((e) => (
            <li key={e.id} className={e.circuit.domain}>
              <button type="button" className="study-card" onClick={() => openExample(e)}>
                <span className="picture">
                  <Preview circuit={e.circuit} />
                </span>
                {e.name[lang]}
              </button>
            </li>
          ))}
        </ul>
        <h1>{t('tasks')}</h1>
        <p className="lead">{t('tasksNote')}</p>
        <ol className="tasks">
          {TASKS.map((task, i) => (
            <li key={task.id}>
              <button type="button" onClick={() => openTask(task)}>
                <span
                  className={done.includes(task.id) ? 'number done' : 'number'}
                  title={done.includes(task.id) ? t('taskDone') : undefined}
                >
                  {done.includes(task.id) ? <Icon name="check" size={18} /> : i + 1}
                </span>
                <span>
                  <b>{task.title[lang]}</b>
                  <small>{t(DOMAIN_NAMES[task.domain])}</small>
                  <span className="about">{task.text[lang]}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <h1>{t('faults')}</h1>
        <p className="lead">{t('faultsNote')}</p>
        <div className="broken" aria-busy={busy}>
          {examples().map((e) => (
            <button key={e.id} type="button" className="plain" disabled={busy} onClick={() => openBroken(e)}>
              {e.name[lang]}
            </button>
          ))}
        </div>
        {busy && <p role="status">{t('breaking')}</p>}
      </main>
    </div>
  );
};
