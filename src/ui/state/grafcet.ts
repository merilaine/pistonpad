import { create } from 'zustand';
import { addGrafcet, addStep, moveStep, removeStep } from '../../circuit/grafcet.ts';
import type { GrafcetStep } from '../../circuit/types.ts';
import { change, GRAFCET_PAGE, say, showSheet, useEditor } from './editor.ts';

/* The GRAFCET on the screen: which step is chosen, and the commands for it */

/** Pixels per millimetre */
const USUAL = 3.4;
const [LEAST, MOST] = [1.2, 9];

interface GrafcetState {
  readonly step: string;
  readonly scale: number;
}
export const useGrafcet = create<GrafcetState>()(() => ({ step: '', scale: USUAL }));

export const chooseStep = (step: string): void => useGrafcet.setState({ step });
export const zoomChart = (factor: number): void =>
  useGrafcet.setState(({ scale }) => ({ scale: Math.min(MOST, Math.max(LEAST, scale * factor)) }));
export const resetChart = (): void => useGrafcet.setState({ scale: USUAL });
export const chartPct = (scale: number): number => Math.round((scale / USUAL) * 100);

const steps = (): readonly GrafcetStep[] => useEditor.getState().circuit.grafcet?.steps ?? [];
const chosen = (): GrafcetStep | undefined => steps().find((s) => s.id === useGrafcet.getState().step);

export const newGrafcet = (): void => {
  change(addGrafcet);
  showSheet(GRAFCET_PAGE);
  chooseStep(steps()[1]?.id ?? '');
};
export const dropGrafcet = (): void => {
  showSheet('first');
  change((s) => {
    delete s.grafcet;
  });
  say('grafcetRemoved');
};

export const insertStep = (after = chosen()?.id): void => {
  let id = '';
  change((s) => {
    id = addStep(s, after);
  });
  chooseStep(id);
};

export const dropStep = (): void => {
  const step = chosen();
  if (!step || steps().length < 2) return;
  const at = steps().indexOf(step);
  change((s) => removeStep(s, step.id));
  chooseStep(steps()[Math.min(at, steps().length - 1)]?.id ?? '');
};
export const shiftStep = (by: 1 | -1): void => {
  const step = chosen();
  if (step) change((s) => moveStep(s, step.id, by));
};

/** The step above or below becomes the chosen one */
export const nextStep = (by: 1 | -1): void => {
  const step = chosen();
  const at = step ? steps().indexOf(step) + by : 0;
  const next = steps()[Math.max(0, Math.min(steps().length - 1, at))];
  if (next) chooseStep(next.id);
};
