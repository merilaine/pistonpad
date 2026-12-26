import { partBox } from '../../circuit/parts.ts';
import { sheetAt, sheetsOf } from '../../circuit/sheet.ts';
import type { Circuit, PlacedPart } from '../../circuit/types.ts';
import { currentSheet, flash, select, showSheet, useEditor } from '../state/editor.ts';
import { isRunning } from '../state/run.ts';
import type { T } from '../state/text.ts';
import { bringIntoView } from './view.ts';

/** Goes to a part, on another sheet too, and lights it up */
export const goToPart = (part: PlacedPart): void => {
  const { circuit, editing } = useEditor.getState();
  const sheet = sheetAt(circuit, part.x);
  // another sheet is shown as a whole
  if (sheet === currentSheet().id) bringIntoView(partBox(part));
  else showSheet(sheet);
  if (editing && !isRunning()) select([part.id]);
  flash(part.id);
};

/** Name of the sheet a part stands on */
export const sheetName = (circuit: Circuit, part: PlacedPart, t: T): string => {
  const id = sheetAt(circuit, part.x);
  const sheet = sheetsOf(circuit).find((s) => s.id === id);
  return sheet ? sheet.name || t('sheetNumber', sheet.number) : '';
};
