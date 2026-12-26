import type { Domain } from '../catalog/types.ts';
import type { Box } from '../geometry.ts';
import type { Lang, Translated } from '../i18n/lang.ts';
import { partBox } from './parts.ts';
import type { Scheme, Sheet, SheetFormat, Stamp, StampCell } from './types.ts';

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

const STAMP_LABELS = {
  title: { en: 'Title', ru: 'Название схемы', et: 'Skeemi nimi' },
  designer: { en: 'Designed by', ru: 'Проектировщик', et: 'Koostaja' },
  group: { en: 'Group', ru: 'Группа', et: 'Rühm' },
  teacher: { en: 'Teacher', ru: 'Преподаватель', et: 'Õpetaja' },
  school: { en: 'School', ru: 'Школа', et: 'Kool' },
  date: { en: 'Date', ru: 'Дата', et: 'Kuupäev' },
  scale: { en: 'Scale', ru: 'Масштаб', et: 'Mõõtkava' },
  sheet: { en: 'Sheet', ru: 'Лист', et: 'Leht' },
} as const satisfies Record<string, Translated>;

export const schoolStamp = (lang: Lang): Stamp => {
  const cell = (id: keyof typeof STAMP_LABELS, auto?: StampCell['auto']): StampCell => ({
    id,
    label: STAMP_LABELS[id][lang],
    value: '',
    ...(auto ? { auto } : {}),
  });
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

export const emptyScheme = (domain: Domain, name: string, lang: Lang): Scheme => ({
  format: 'pistonpad',
  version: 1,
  name,
  domain,
  sheet: sheetOf('A4', true),
  settings: { pressureBar: domain === 'pneumatic' ? 6 : 50, voltageV: 24 },
  parts: [],
  nodes: [],
  lines: [],
  figures: [],
  stamp: schoolStamp(lang),
});

export const formatDate = (date: Date): string =>
  [date.getDate(), date.getMonth() + 1, date.getFullYear()].map((v) => String(v).padStart(2, '0')).join('.');

/** What the stamp shows in a cell: the written text or the value the program knows */
export const stampText = (cell: StampCell, scheme: Scheme, today: Date): string => {
  if (!cell.auto || cell.value) return cell.value;
  switch (cell.auto) {
    case 'title':
      return scheme.name;
    case 'date':
      return formatDate(today);
    case 'scale':
      return '1:1';
    case 'sheet':
      return '1 / 1';
  }
};

export const stampBox = (scheme: Scheme): Box => {
  const x1 = scheme.sheet.widthMm - MARGIN_MM;
  const y1 = scheme.sheet.heightMm - MARGIN_MM;
  const width = Math.min(STAMP_WIDTH_MM, scheme.sheet.widthMm - 2 * MARGIN_MM);
  return { x0: x1 - width, x1, y0: y1 - scheme.stamp.rows.length * STAMP_ROW_MM, y1 };
};

/** Parts that stick out of the paper */
export const partsOutside = (scheme: Scheme): ReadonlySet<string> =>
  new Set(
    scheme.parts
      .filter((p) => {
        const b = partBox(p);
        return b.x0 < 0 || b.y0 < 0 || b.x1 > scheme.sheet.widthMm || b.y1 > scheme.sheet.heightMm;
      })
      .map((p) => p.id),
  );
