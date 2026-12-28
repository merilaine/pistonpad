import { examples } from '../../study/examples.ts';
import { type Task, TOPICS } from '../../study/tasks.ts';
import { Icon } from '../common/Icon.tsx';
import { Top } from '../help/Top.tsx';
import { Preview } from '../start/Preview.tsx';
import { usePrefs } from '../state/prefs.ts';
import { openExample, openTask } from '../state/study.ts';
import { useLang, useT } from '../state/text.ts';

const TaskCard = ({ task, number }: { readonly task: Task; readonly number: number }) => {
  const t = useT();
  const lang = useLang();
  const isDone = usePrefs((s) => s.tasksDone.includes(task.id));
  return (
    <li>
      <button type="button" onClick={() => openTask(task)}>
        <span className={isDone ? 'number done' : 'number'} title={isDone ? t('taskDone') : undefined}>
          {isDone ? <Icon name="check" size={18} /> : number}
        </span>
        <span>
          <b>{task.title[lang]}</b>
          <span className="about">{task.text[lang]}</span>
        </span>
      </button>
    </li>
  );
};

/** Ready circuits, and tasks that the program checks by itself */
export const Study = () => {
  const t = useT();
  const lang = useLang();
  const done = usePrefs((s) => s.tasksDone);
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
                <span className="example-name">{e.name[lang]}</span>
              </button>
            </li>
          ))}
        </ul>
        <h1>{t('tasks')}</h1>
        <p className="lead">{t('tasksNote')}</p>
        {TOPICS.map((topic) => {
          const all = topic.parts.flatMap((p) => p.tasks);
          return (
            <section key={topic.id} className="topic" aria-label={topic.name[lang]}>
              <h2>
                {topic.name[lang]}
                <small>{t('tasksDoneOf', all.filter((x) => done.includes(x.id)).length, all.length)}</small>
              </h2>
              {topic.parts.map((part) => (
                <div key={part.tasks[0]?.id}>
                  {part.name && <h3>{part.name[lang]}</h3>}
                  <ol className="tasks">
                    {part.tasks.map((task) => (
                      <TaskCard key={task.id} task={task} number={all.indexOf(task) + 1} />
                    ))}
                  </ol>
                </div>
              ))}
            </section>
          );
        })}
      </main>
    </div>
  );
};
