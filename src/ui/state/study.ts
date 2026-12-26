import { create } from 'zustand';
import { emptyCircuit, sheetOf } from '../../circuit/sheet.ts';
import type { Fault } from '../../simulation/fault.ts';
import type { Example } from '../../study/examples.ts';
import { breakSomething, isRightGuess } from '../../study/faults.ts';
import type { Task } from '../../study/tasks.ts';
import { openCircuit, openToLook, say, useEditor } from './editor.ts';
import { setPrefs, usePrefs } from './prefs.ts';

/* A task that is being solved, or a broken circuit whose fault is being looked for */

interface TaskMode {
  readonly kind: 'task';
  readonly fileId: string;
  readonly task: Task;
  readonly results?: readonly boolean[];
}
interface FaultMode {
  readonly kind: 'fault';
  readonly fileId: string;
  readonly example: Example;
  readonly fault: Fault;
  readonly answer?: 'right' | 'wrong' | 'shown';
  readonly tries: number;
}

interface StudyState {
  readonly mode: TaskMode | FaultMode | null;
  /** The program tries the circuit out */
  readonly busy: boolean;
}

export const useStudy = create<StudyState>()(() => ({ mode: null, busy: false }));
const set = useStudy.setState;
const get = useStudy.getState;

/** Lets the screen show that something is being counted before the counting begins */
const afterPaint = (work: () => void): void => {
  set({ busy: true });
  setTimeout(() => {
    try {
      work();
    } finally {
      set({ busy: false });
    }
  }, 40);
};

export const openTask = (task: Task): void => {
  const { lang, project } = usePrefs.getState();
  const empty = emptyCircuit(task.domain, task.title[lang], lang);
  openCircuit({
    ...empty,
    sheet: sheetOf('A4', true),
    settings: { ...empty.settings, voltageV: project.voltageV },
  });
  useEditor.setState({ editing: true });
  set({ mode: { kind: 'task', fileId: useEditor.getState().fileId, task } });
};

export const checkTask = (): void => {
  const { mode } = get();
  if (mode?.kind !== 'task') return;
  afterPaint(() => {
    const results = mode.task.check(useEditor.getState().circuit);
    set({ mode: { ...mode, results } });
    const { tasksDone } = usePrefs.getState();
    if (results.every(Boolean) && !tasksDone.includes(mode.task.id))
      setPrefs({ tasksDone: [...tasksDone, mode.task.id] });
  });
};

export const openExample = (example: Example): void => {
  const { lang } = usePrefs.getState();
  openToLook({ ...example.circuit, name: example.name[lang] });
};

/** Opens a circuit in which something is broken. The drawing shows nothing of it */
export const openBroken = (example: Example): void =>
  afterPaint(() => {
    const fault = breakSomething(example.circuit);
    if (!fault) return say('noFault');
    openExample(example);
    useEditor.setState({ editing: false });
    set({ mode: { kind: 'fault', fileId: useEditor.getState().fileId, example, fault, tries: 0 } });
  });

/** The user says that the selected part or line is the broken one */
export const guess = (): void => {
  const { mode } = get();
  const { circuit, selection } = useEditor.getState();
  const [id] = selection;
  if (mode?.kind !== 'fault' || !id) return;
  const answer = isRightGuess(circuit, mode.fault, id) ? 'right' : 'wrong';
  set({ mode: { ...mode, answer, tries: mode.tries + 1 } });
};

export const showFault = (): void => {
  const { mode } = get();
  if (mode?.kind !== 'fault') return;
  useEditor.setState({ selection: [mode.fault.id] });
  set({ mode: { ...mode, answer: 'shown' } });
};

export const leaveStudy = (): void => set({ mode: null });

/** The fault of the circuit that is open now, for the simulation */
export const currentFault = (): Fault | undefined => {
  const { mode } = get();
  return mode?.kind === 'fault' && mode.fileId === useEditor.getState().fileId ? mode.fault : undefined;
};

// another circuit was opened: the task is over
useEditor.subscribe((now, before) => {
  const { mode } = get();
  if (now.fileId !== before.fileId && mode && mode.fileId !== now.fileId) leaveStudy();
});
