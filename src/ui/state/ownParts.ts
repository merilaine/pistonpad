import { boundsOf, freeShift } from '../../circuit/arrange.ts';
import { type Clip, copyItems, newId, pasteItems } from '../../circuit/edit.ts';
import { fitsDomain } from '../../circuit/parts.ts';
import { addSheet, emptyCircuit, onSheet, sheetsOf } from '../../circuit/sheet.ts';
import type { Circuit } from '../../circuit/types.ts';
import { readText, writeCircuit } from '../../files/pstn.ts';
import { GRID_MM, type Point, snap } from '../../geometry.ts';
import { change, currentSheet, PASTED, say, showSheet, useEditor } from './editor.ts';
import { type Prefs, setPrefs, usePrefs } from './prefs.ts';

/* "My parts": a valve that was set up, or a whole piece of a circuit, kept in this browser to be used again */

export type OwnPart = Prefs['ownParts'][number];

const PREFIX = 'own:';
export const placingOf = (part: OwnPart): string => PREFIX + part.id;

const read = new Map<string, Circuit>();

/** The piece of a circuit behind one of "My parts" */
export const circuitOfOwn = (part: OwnPart): Circuit | undefined => {
  const known = read.get(part.id);
  if (known) return known;
  const result = readText(part.text);
  const circuit = result.ok ? result.circuits[0] : undefined;
  if (circuit) read.set(part.id, circuit);
  return circuit;
};

const pieces = new WeakMap<Clip, Circuit>();
const circuitOfClip = (clip: Clip): Circuit => {
  const known = pieces.get(clip) ?? { ...emptyCircuit('pneumatic', '', 'en'), ...clip };
  pieces.set(clip, known);
  return known;
};

/** The piece of a circuit that follows the mouse now: copied things or one of the user's own parts */
export const ownPlacing = (placing: string | null): Circuit | undefined => {
  const { clip } = useEditor.getState();
  if (placing === PASTED) return clip ? circuitOfClip(clip) : undefined;
  if (!placing?.startsWith(PREFIX)) return undefined;
  const part = usePrefs.getState().ownParts.find((p) => PREFIX + p.id === placing);
  return part && circuitOfOwn(part);
};

/** Shift from the place where the piece was drawn to a place on the sheet. One part keeps its own middle */
export const shiftTo = (own: Circuit, at: Point): Point => {
  const [only] = own.parts;
  if (only && own.parts.length === 1 && own.figures.length === 0) return { x: at.x - only.x, y: at.y - only.y };
  const b = boundsOf(own);
  return { x: at.x - snap((b.x0 + b.x1) / 2, GRID_MM), y: at.y - snap((b.y0 + b.y1) / 2, GRID_MM) };
};

const clipOf = (c: Circuit) => ({ parts: c.parts, nodes: c.nodes, lines: c.lines, figures: c.figures });

export const placeOwn = (own: Circuit, at: Point): void => {
  const { circuit } = useEditor.getState();
  if (!own.parts.every((p) => fitsDomain(p.type, circuit.domain))) return say('cannotMix');
  const shift = shiftTo(own, at);
  let ids: string[] = [];
  change((s) => {
    ids = pasteItems(s, clipOf(own), shift.x, shift.y);
  });
  useEditor.setState({ selection: ids });
};

export const saveOwn = (name: string): void => {
  const { circuit, selection } = useEditor.getState();
  const clip = copyItems(circuit, new Set(selection));
  const piece: Circuit = { ...emptyCircuit(circuit.domain, name, 'en'), ...clip };
  const { ownParts } = usePrefs.getState();
  setPrefs({
    library: true,
    ownParts: [...ownParts, { id: newId('o'), name, domain: circuit.domain, text: writeCircuit(piece) }],
  });
  say('ownSaved', name);
};

export const removeOwn = (id: string): void =>
  setPrefs({ ownParts: usePrefs.getState().ownParts.filter((p) => p.id !== id) });

/**
 * Puts a whole circuit from a file into the open one. Its first sheet comes to a free place of the sheet on the screen,
 * without room there and for the other sheets new ones are made. Names that are taken get new numbers.
 */
export const insertCircuit = (from: Circuit): void => {
  const { circuit } = useEditor.getState();
  if (!from.parts.every((p) => fitsDomain(p.type, circuit.domain))) return say('cannotMix');
  const here = currentSheet();
  const [first] = sheetsOf(from);
  const shift = first && freeShift(circuit, here, onSheet(from, first.id));
  let ids: string[] = [];
  let page: string | undefined;
  change((s) => {
    for (const sheet of sheetsOf(from)) {
      const clip = clipOf(onSheet(from, sheet.id));
      if (sheet.number === 1 && shift) {
        ids = pasteItems(s, clip, shift.x, shift.y);
        continue;
      }
      const id = newId('s');
      addSheet(s, id, sheet);
      const added = s.moreSheets?.at(-1);
      if (!added) continue;
      added.name = sheet.name || (sheet.number === 1 ? from.name.slice(0, 40) : '');
      const pasted = pasteItems(s, clip, added.x - sheet.x, 0);
      if (sheet.number === 1) [ids, page] = [pasted, id];
    }
  });
  if (page) showSheet(page);
  useEditor.setState({ selection: ids, tool: 'select' });
  say(page ? 'insertedSheet' : 'inserted', from.parts.length);
};
