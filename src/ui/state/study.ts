import { create } from 'zustand';
import { emptyCircuit, sheetOf } from '../../circuit/sheet.ts';
import type { Example } from '../../study/examples.ts';
import type { Task } from '../../study/tasks.ts';
import { openCircuit, openToLook, useEditor } from './editor.ts';
import { setPrefs, usePrefs } from './prefs.ts';

/* The task that is being solved */

interface TaskMode {
  readonly fileId: string;
  readonly task: Task;
  readonly results?: readonly boolean[];
}

interface StudyState {
  readonly mode: TaskMode | null;
  /** The program tries the circuit out */
  readonly busy: boolean;
}

export const useStudy = create<StudyState>()(() => ({ mode: null, busy: false }));
const set = useStudy.setState;
const get = useStudy.getState;

export const openTask = (task: Task): void => {
  const { lang, project } = usePrefs.getState();
  const empty = emptyCircuit(task.domain, task.title[lang], lang);
  openCircuit({
    ...empty,
    sheet: sheetOf('A4', true),
    settings: { ...empty.settings, voltageV: project.voltageV },
  });
  useEditor.setState({ editing: true });
  set({ mode: { fileId: useEditor.getState().fileId, task } });
};

export const checkTask = (): void => {
  const { mode } = get();
  if (!mode) return;
  set({ busy: true });
  // the screen shows that something is being counted before the counting begins
  setTimeout(() => {
    try {
      const results = mode.task.check(useEditor.getState().circuit);
      set({ mode: { ...mode, results } });
      const { tasksDone } = usePrefs.getState();
      if (results.every(Boolean) && !tasksDone.includes(mode.task.id))
        setPrefs({ tasksDone: [...tasksDone, mode.task.id] });
    } finally {
      set({ busy: false });
    }
  }, 40);
};

export const openExample = (example: Example): void => {
  const { lang } = usePrefs.getState();
  openToLook({ ...example.circuit, name: example.name[lang] });
};

export const leaveStudy = (): void => set({ mode: null });

// another circuit was opened: the task is over
useEditor.subscribe((now, before) => {
  const { mode } = get();
  if (now.fileId !== before.fileId && mode && mode.fileId !== now.fileId) leaveStudy();
});
