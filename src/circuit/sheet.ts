import type { Draft } from 'immer';
import { isModule } from '../catalog/module.ts';
import type { Domain } from '../catalog/types.ts';
import type { Box } from '../geometry.ts';
import type { Lang } from '../i18n/lang.ts';
import { STAMP_LABELS, type StampLabelId, titleOf } from './defaults.ts';
import { partBox } from './parts.ts';
import type { Circuit, MoreSheet, Sheet, SheetFormat, Stamp, StampCell } from './types.ts';

/** Portrait sizes in millimetres */
export const PAPER: Readonly<Record<Exclude<SheetFormat, 'custom'>, readonly [number, number]>> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
  A0: [841, 1189],
  Letter: [216, 279],
};

/** Distance from the edge of the paper to the frame */
export const MARGIN_MM = 7.5;
export const STAMP_ROW_MM = 10;
export const STAMP_WIDTH_MM = 120;

export const sheetOf = (format: SheetFormat, landscape: boolean, widthMm = 297, heightMm = 210): Sheet => {
  if (format === 'custom') return { format, widthMm, heightMm };
  const [w, h] = PAPER[format];
  return landscape ? { format, widthMm: h, heightMm: w } : { format, widthMm: w, heightMm: h };
};

export const isLandscape = (sheet: Sheet): boolean => sheet.widthMm >= sheet.heightMm;

const stampCell =
  (lang: Lang) =>
  (id: StampLabelId, auto?: StampCell['auto']): StampCell => ({
    id,
    label: STAMP_LABELS[id][lang],
    value: '',
    ...(auto ? { auto } : {}),
  });

/** Two rows: the name of the circuit, who has drawn it and when */
export const shortStamp = (lang: Lang): Stamp => {
  const cell = stampCell(lang);
  return {
    visible: true,
    rows: [
      { id: 'r1', cells: [cell('title', 'title')] },
      { id: 'r2', cells: [cell('designer'), cell('date', 'date')] },
    ],
  };
};

export const schoolStamp = (lang: Lang): Stamp => {
  const cell = stampCell(lang);
  return {
    visible: true,
    rows: [
      { id: 'r1', cells: [cell('title', 'title')] },
      { id: 'r2', cells: [cell('designer'), cell('group')] },
      { id: 'r3', cells: [cell('teacher'), cell('school')] },
      { id: 'r4', cells: [cell('date', 'date'), cell('scale', 'scale'), cell('sheet', 'sheet')] },
    ],
  };
};

export const emptyCircuit = (domain: Domain, name: string, lang: Lang): Circuit => ({
  format: 'pistonpad',
  version: 2,
  name,
  domain,
  sheet: sheetOf('A4', true),
  settings: { pressureBar: domain === 'hydraulic' ? 50 : 6, voltageV: 24 },
  parts: [],
  nodes: [],
  lines: [],
  figures: [],
  stamp: schoolStamp(lang),
});

/*
 * All sheets lie side by side on one large table, STEP_MM apart. So lines, names, limit switches
 * and the simulation work with one circuit and do not have to know that there are several sheets.
 */

/** From the left edge of one sheet to the next one. A sheet is not wider than 5000 mm */
const STEP_MM = 6000;
/** Things that stick out to the left of a sheet still belong to it */
const LEFT_MM = 500;
const FIRST = 'first';

export interface PlacedSheet extends MoreSheet {
  /** 1, 2, 3… */
  readonly number: number;
}

export const firstSheet = (circuit: Pick<Circuit, 'sheet' | 'sheetName'>): PlacedSheet => ({
  ...circuit.sheet,
  id: FIRST,
  name: circuit.sheetName ?? '',
  x: 0,
  number: 1,
});

export const sheetsOf = (circuit: Pick<Circuit, 'sheet' | 'sheetName' | 'moreSheets'>): PlacedSheet[] => [
  firstSheet(circuit),
  ...(circuit.moreSheets ?? []).map((s, i) => ({ ...s, number: i + 2 })),
];

/** Programs of logic modules have sheets of their own. They do not lie on the table with the others */
const PROGRAM = 'program:';
export const programPage = (part: string): string => `${PROGRAM}${part}`;
/** Id of the module whose program this page shows */
export const moduleOfPage = (page: string): string | undefined =>
  page.startsWith(PROGRAM) ? page.slice(PROGRAM.length) : undefined;

const programSheet = (circuit: Circuit, page: string): PlacedSheet | undefined => {
  const part = circuit.parts.find((p) => p.id === moduleOfPage(page));
  if (!part || !isModule(part.type)) return undefined;
  return { ...(part.program?.sheet ?? sheetOf('A4', true)), id: page, name: part.name, x: 0, number: 0 };
};

/** The sheet with this id, or the first one when it has been removed */
export const sheetOfId = (circuit: Circuit, id: string): PlacedSheet =>
  programSheet(circuit, id) ?? sheetsOf(circuit).find((s) => s.id === id) ?? firstSheet(circuit);

/** Id of the sheet something at this place belongs to */
export const sheetAt = (circuit: Pick<Circuit, 'sheet' | 'sheetName' | 'moreSheets'>, x: number): string =>
  sheetsOf(circuit).findLast((s) => x >= s.x - LEFT_MM)?.id ?? FIRST;

/** What lies on one sheet. The circuit itself is returned when it has only one */
export const onSheet = (circuit: Circuit, id: string): Circuit => {
  if (!circuit.moreSheets?.length) return circuit;
  const here = (x: number): boolean => sheetAt(circuit, x) === id;
  const parts = circuit.parts.filter((p) => here(p.x));
  const nodes = circuit.nodes.filter((n) => here(n.x));
  const own = new Set([...parts, ...nodes].map((i) => i.id));
  return {
    ...circuit,
    parts,
    nodes,
    lines: circuit.lines.filter((l) => own.has('part' in l.a ? l.a.part : l.a.node)),
    figures: circuit.figures.filter((f) => here(f.x)),
  };
};

/** Adds an empty sheet of the same size and returns its id */
export const addSheet = (d: Draft<Circuit>, id: string, like: Sheet): void => {
  const more = d.moreSheets ?? [];
  const x = Math.max(0, ...more.map((s) => s.x)) + STEP_MM;
  d.moreSheets = [...more, { id, name: '', x, format: like.format, widthMm: like.widthMm, heightMm: like.heightMm }];
};

export const renameSheet = (d: Draft<Circuit>, id: string, name: string): void => {
  const more = d.moreSheets?.find((s) => s.id === id);
  if (more) more.name = name;
  else if (name) d.sheetName = name;
  else delete d.sheetName;
};

export const resizeSheet = (d: Draft<Circuit>, id: string, size: Sheet): void => {
  const more = d.moreSheets?.find((s) => s.id === id);
  const module = d.parts.find((p) => p.id === moduleOfPage(id));
  if (module?.program) module.program.sheet = size;
  else if (module) module.program = { sheet: size, blocks: [], wires: [] };
  else if (more) Object.assign(more, size);
  else d.sheet = size;
};

/** Removes a sheet with everything on it. When it is the first one, the second takes its place */
export const removeSheet = (d: Draft<Circuit>, id: string): void => {
  const [next, ...rest] = d.moreSheets ?? [];
  if (!next) return;
  const gone = onSheet(d as Circuit, id);
  const ids = new Set([...gone.parts, ...gone.nodes, ...gone.lines, ...gone.figures].map((i) => i.id));
  const stays = <T extends { id: string }>(list: T[]): T[] => list.filter((i) => !ids.has(i.id));
  d.parts = stays(d.parts);
  d.nodes = stays(d.nodes);
  d.lines = stays(d.lines);
  d.figures = stays(d.figures);
  if (id !== FIRST) {
    d.moreSheets = (d.moreSheets ?? []).filter((s) => s.id !== id);
  } else {
    // everything moves so that the second sheet begins at 0
    const dx = next.x;
    for (const i of [...d.parts, ...d.nodes, ...d.figures]) i.x -= dx;
    for (const l of d.lines) for (const p of l.points) p.x -= dx;
    d.sheet = { format: next.format, widthMm: next.widthMm, heightMm: next.heightMm };
    if (next.name) d.sheetName = next.name;
    else delete d.sheetName;
    d.moreSheets = rest.map((s) => ({ ...s, x: s.x - dx }));
  }
  if (d.moreSheets.length === 0) delete d.moreSheets;
};

export const formatDate = (date: Date): string =>
  [date.getDate(), date.getMonth() + 1, date.getFullYear()].map((v) => String(v).padStart(2, '0')).join('.');

/** What the stamp shows in a cell: the written text or the value the program knows */
export const stampText = (
  cell: StampCell,
  circuit: Circuit,
  today: Date,
  lang: Lang,
  sheet: PlacedSheet = firstSheet(circuit),
): string => {
  if (!cell.auto || cell.value) return cell.value;
  switch (cell.auto) {
    case 'title':
      return titleOf(circuit, lang);
    case 'date':
      return formatDate(today);
    case 'scale':
      return '1:1';
    case 'sheet':
      return `${sheet.number} / ${sheetsOf(circuit).length}`;
  }
};

export const stampBox = (circuit: Circuit, sheet: PlacedSheet = firstSheet(circuit)): Box => {
  const x1 = sheet.x + sheet.widthMm - MARGIN_MM;
  const y1 = sheet.heightMm - MARGIN_MM;
  const width = Math.min(STAMP_WIDTH_MM, sheet.widthMm - 2 * MARGIN_MM);
  return { x0: x1 - width, x1, y0: y1 - circuit.stamp.rows.length * STAMP_ROW_MM, y1 };
};

/** Parts that stick out of the paper */
export const partsOutside = (circuit: Circuit, sheet: PlacedSheet = firstSheet(circuit)): ReadonlySet<string> =>
  new Set(
    circuit.parts
      .filter((p) => {
        if (sheetAt(circuit, p.x) !== sheet.id) return false;
        const b = partBox(p);
        return b.x0 < sheet.x || b.y0 < 0 || b.x1 > sheet.x + sheet.widthMm || b.y1 > sheet.heightMm;
      })
      .map((p) => p.id),
  );
