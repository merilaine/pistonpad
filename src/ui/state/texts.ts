import { restyled } from '../../circuit/textFigure.ts';
import type { Figure, TextStyle } from '../../circuit/types.ts';
import { change, rotateSelection, useEditor } from './editor.ts';
import { setPrefs, usePrefs } from './prefs.ts';

/* Look of the texts on the sheet. The last one is kept for the next text */

const ORDINARY: TextStyle = { font: 'onest', align: 'left', spacing: 1.3, angle: 0 };

/** Only what differs from an ordinary text is stored */
const tidy = (style: TextStyle): TextStyle | undefined => {
  const left = Object.entries(style).filter(
    ([k, v]) => v !== undefined && v !== false && v !== ORDINARY[k as keyof TextStyle],
  );
  return left.length > 0 ? (Object.fromEntries(left) as TextStyle) : undefined;
};

export type TextChange = Partial<Pick<Figure, 'sizeMm' | 'stroke' | 'fill' | 'style'>>;

export const restyle = (id: string, { style, ...values }: TextChange, tag = ''): void => {
  change(
    (s) => {
      const i = s.figures.findIndex((f) => f.id === id);
      const old = s.figures[i] as Figure | undefined;
      if (!old) return;
      const next = restyled(old, { ...values, ...(style ? { style: tidy({ ...old.style, ...style }) } : {}) });
      const { style: look, ...rest } = next;
      s.figures[i] = look ? { ...rest, style: look } : rest;
    },
    tag && tag + id,
  );
  const now = useEditor.getState().circuit.figures.find((f) => f.id === id);
  // the next text is not turned, but has the same letters
  if (now?.kind !== 'text') return;
  const { angle: _, ...look } = now.style ?? {};
  setPrefs({ text: { sizeMm: now.sizeMm, stroke: now.stroke, fill: now.fill, style: look } });
};

/** A new empty text looks like the last one */
export const newText = (id: string, x: number, y: number): Figure => {
  const { sizeMm, stroke, fill, style } = usePrefs.getState().text;
  const look = tidy(style);
  return {
    id,
    kind: 'text',
    x,
    y,
    w: 0,
    h: 0,
    stroke,
    lineMm: 0.35,
    fill,
    below: false,
    text: '',
    sizeMm,
    src: '',
    ...(look ? { style: look } : {}),
  };
};

const chosenTexts = (): readonly Figure[] => {
  const { circuit, selection } = useEditor.getState();
  return circuit.figures.filter((f) => f.kind === 'text' && selection.includes(f.id));
};

/** Ctrl+B, Ctrl+I, Ctrl+U: false when no text is chosen */
export const flipStyle = (key: 'bold' | 'italic' | 'underline'): boolean => {
  const all = chosenTexts();
  const on = !all.every((f) => f.style?.[key]);
  for (const f of all) restyle(f.id, { style: { [key]: on } });
  return all.length > 0;
};

/** "Rotate" turns parts and texts */
export const turnSelection = (): void => {
  rotateSelection();
  for (const f of chosenTexts()) restyle(f.id, { style: { angle: ((f.style?.angle ?? 0) + 90) % 360 } });
};
