import { type Continued, continueOn, type Start } from '../../circuit/continue.ts';
import { newId } from '../../circuit/edit.ts';
import { addSheet } from '../../circuit/sheet.ts';
import { change, currentSheet, select, useEditor } from '../state/editor.ts';
import { goToPart } from './jump.ts';

/** Continues a line at another sheet, or at a new one, and asks for the name of the new arrow at once */
export const continueLine = (from: Start, sheet?: string): void => {
  let done: Continued | undefined;
  const before = useEditor.getState().circuit.parts;
  change((s) => {
    const id = sheet ?? newId('s');
    if (!sheet) addSheet(s, id, currentSheet());
    done = continueOn(s, from, id);
    return done?.isNew === true;
  });
  useEditor.setState({ tool: 'select', notice: null });
  if (!done) return;
  const { here, there } = done;
  // the line had an arrow here before: only the other end is new, so it is shown
  if (before.some((p) => p.id === here)) {
    const other = useEditor.getState().circuit.parts.find((p) => p.id === there);
    if (other) goToPart(other);
    return;
  }
  select([here]);
  useEditor.setState({ renaming: here });
};
