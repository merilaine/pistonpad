import { findPart } from '../catalog/index.ts';
import type { FieldId } from '../catalog/types.ts';
import { type Point, transformBox, UNIT_MM } from '../geometry.ts';
import type { Lang } from '../i18n/lang.ts';
import { contactPrefix } from './names.ts';
import { linePoints } from './ops.ts';
import { bodyOf, partBox, portsOf, valveOf } from './parts.ts';
import { MARGIN_MM, STAMP_ROW_MM, stampBox, stampText } from './scheme.ts';
import type { Figure, PlacedPart, Scheme } from './types.ts';

export const INK = '#17242B';
export const LINE_MM = 0.35;
const FAINT = '#45555E';

export type Matrix = readonly [number, number, number, number, number, number];

/** Everything on the sheet as simple shapes in millimetres. The screen, SVG, PNG and PDF all use this list */
export type DrawItem =
  | {
      readonly kind: 'path';
      readonly d: string;
      readonly matrix?: Matrix;
      readonly stroke: string;
      /** Line width in the units of the path */
      readonly width: number;
      readonly fill: string;
      readonly dash?: readonly number[];
    }
  | {
      readonly kind: 'text';
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly size: number;
      readonly bold: boolean;
      readonly anchor: 'start' | 'middle' | 'end';
      readonly fill: string;
    }
  | {
      readonly kind: 'image';
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly src: string;
    };

export type TextItem = Extract<DrawItem, { kind: 'text' }>;

export const partMatrix = (part: Pick<PlacedPart, 'x' | 'y' | 'rotation' | 'mirrored'>): Matrix => {
  const k = UNIT_MM;
  const m = part.mirrored ? -1 : 1;
  const [cos, sin] = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[part.rotation] as [number, number];
  return [m * k * cos, m * k * sin, -k * sin, k * cos, part.x, part.y];
};

const DECIMAL: Readonly<Record<Lang, string>> = { en: '.', ru: ',', et: ',' };
export const formatNumber = (value: number, lang: Lang): string => String(value).replace('.', DECIMAL[lang]);

const UNITS: Readonly<Record<FieldId, Readonly<Record<Lang, string>>>> = {
  pressureBar: { en: 'bar', ru: 'бар', et: 'bar' },
  strokeMm: { en: 'mm', ru: 'мм', et: 'mm' },
  pistonMm: { en: 'mm', ru: 'мм', et: 'mm' },
  rodMm: { en: 'mm', ru: 'мм', et: 'mm' },
  loadKg: { en: 'kg', ru: 'кг', et: 'kg' },
  delayS: { en: 's', ru: 'с', et: 's' },
  count: { en: '', ru: '', et: '' },
  openingPct: { en: '%', ru: '%', et: '%' },
  positionPct: { en: '%', ru: '%', et: '%' },
  flowLpm: { en: 'l/min', ru: 'л/мин', et: 'l/min' },
  volumeL: { en: 'l', ru: 'л', et: 'l' },
};
export const unitOf = (field: FieldId, lang: Lang): string => UNITS[field][lang];

/** Values worth seeing on paper: pressure, time, count. The rest is in the list of settings */
const SHOWN: readonly FieldId[] = ['pressureBar', 'delayS', 'count'];

export const valueText = (part: PlacedPart, lang: Lang): string =>
  SHOWN.filter((f) => part.fields[f] !== undefined)
    .map((f) => `${formatNumber(part.fields[f] ?? 0, lang)} ${unitOf(f, lang)}`.trim())
    .join(', ');

const NAME_MM = 3.4;
const PORT_MM = 2.3;

/** Where the name of a part stands */
export const namePlace = (
  scheme: Pick<Scheme, 'parts'>,
  part: PlacedPart,
): Point & { readonly anchor: 'start' | 'end' | 'middle' } => {
  if (part.labelAt) return { x: part.x + part.labelAt.x, y: part.y + part.labelAt.y, anchor: 'start' };
  const box = partBox(part);
  const valve = valveOf(part);
  if (valve && part.rotation % 180 === 0) {
    const body = bodyOf(part);
    const cell = Number(valve.ports) >= 8 ? 20 : Number(valve.ports) >= 5 ? 15 : 10;
    const half = (valve.cells.length * cell) / 2;
    const tall = valve.left.includes('sprs') || valve.right.includes('sprs');
    return { x: part.x + half + (tall ? -1 : 1), y: part.y - 5 - 1.2, anchor: body && tall ? 'end' : 'start' };
  }
  const ports = portsOf(part);
  const vertical =
    ports.some((p) => p.dir === 'u') || (part.type.startsWith('el.') && ports.some((p) => p.dir === 'd'));
  if (vertical) {
    // beside the symbol, on the side that has no ports
    const right = ports.some((p) => p.dir === 'r');
    const left = { x: box.x0 - 1, y: part.y + 1.2, anchor: 'end' } as const;
    if (right && !ports.some((p) => p.dir === 'l')) return left;
    // a neighbour on the right pushes the name to the left, if there is room
    const width = part.name.length * NAME_MM * 0.66;
    const taken = (x0: number): boolean =>
      scheme.parts.some((p) => {
        const b = partBox(p);
        return p.id !== part.id && b.x0 < x0 + width && b.x1 > x0 && b.y0 < part.y + 1.2 && b.y1 > part.y - 2;
      });
    if (taken(box.x1 + 1.2) && !taken(box.x0 - 1 - width)) return left;
    return { x: box.x1 + 1.2, y: part.y + 1.2, anchor: 'start' };
  }
  return { x: box.x0, y: box.y0 - 1.4, anchor: 'start' };
};

export interface DrawOptions {
  readonly lang: Lang;
  readonly names: boolean;
  readonly portLabels: boolean;
  readonly frame: boolean;
  readonly today: Date;
}

const text = (
  x: number,
  y: number,
  value: string,
  size: number,
  bold: boolean,
  anchor: TextItem['anchor'] = 'start',
  fill = INK,
): TextItem => ({ kind: 'text', x, y, text: value, size, bold, anchor, fill });

export const portTexts = (scheme: Scheme, part: PlacedPart): TextItem[] => {
  const prefix = contactPrefix(scheme, part);
  return portsOf(part)
    .filter((p) => p.label)
    .map((p) => {
      const value = prefix + p.label;
      if (p.dir === 'u') return text(p.x + 0.7, p.y + PORT_MM, value, PORT_MM, false);
      if (p.dir === 'd') return text(p.x + 0.7, p.y - 0.4, value, PORT_MM, false);
      return text(
        p.x + (p.dir === 'l' ? 0.2 : -0.2),
        p.y - 0.7,
        value,
        PORT_MM,
        false,
        p.dir === 'l' ? 'start' : 'end',
      );
    });
};

export const partTexts = (
  scheme: Scheme,
  part: PlacedPart,
  o: Pick<DrawOptions, 'lang' | 'names' | 'portLabels'>,
): TextItem[] => {
  const out: TextItem[] = o.portLabels ? portTexts(scheme, part) : [];
  if (!o.names) return out;
  const at = namePlace(scheme, part);
  const value = valueText(part, o.lang);
  if (part.name) out.push(text(at.x, at.y, part.name, NAME_MM, true, at.anchor));
  if (value && part.name) {
    // the value stands after the name, or under it when the name is beside the symbol
    const above = at.y < partBox(part).y0 && at.anchor === 'start';
    const x = above ? at.x + part.name.length * NAME_MM * 0.66 + 1.4 : at.x;
    out.push(text(x, above ? at.y : at.y + NAME_MM + 0.2, value, 2.9, false, at.anchor, FAINT));
  }
  return out;
};

export const partPaths = (part: PlacedPart): DrawItem[] => {
  const body = bodyOf(part);
  if (!body) return [];
  const matrix = partMatrix(part);
  const width = LINE_MM / UNIT_MM;
  const { shape } = body;
  const out: DrawItem[] = [];
  if (shape.body) out.push({ kind: 'path', d: shape.body, matrix, stroke: '', width: 0, fill: '#ffffff' });
  if (shape.d) out.push({ kind: 'path', d: shape.d, matrix, stroke: INK, width, fill: '' });
  if (shape.dashed) out.push({ kind: 'path', d: shape.dashed, matrix, stroke: INK, width, fill: '', dash: [3, 2] });
  if (shape.solid) out.push({ kind: 'path', d: shape.solid, matrix, stroke: INK, width, fill: INK });
  return out;
};

export const pathOf = (points: readonly Point[]): string =>
  points.length > 1 ? `M${points.map((p) => `${p.x} ${p.y}`).join('L')}` : '';

export const figureItems = (f: Figure): DrawItem[] => {
  if (f.kind === 'image') return [{ kind: 'image', x: f.x, y: f.y, w: f.w, h: f.h, src: f.src }];
  if (f.kind === 'text') {
    return f.text
      .split('\n')
      .map((row, i) => text(f.x, f.y + f.sizeMm * (0.8 + i * 1.3), row, f.sizeMm, false, 'start', f.stroke));
  }
  const d =
    f.kind === 'rect'
      ? `M${f.x} ${f.y}h${f.w}v${f.h}h${-f.w}z`
      : `M${f.x} ${f.y + f.h / 2}a${f.w / 2} ${f.h / 2} 0 1 0 ${f.w} 0a${f.w / 2} ${f.h / 2} 0 1 0 ${-f.w} 0z`;
  return [{ kind: 'path', d, stroke: f.stroke, width: f.lineMm, fill: f.fill }];
};

export const frameItems = (scheme: Scheme, today: Date): DrawItem[] => {
  const { widthMm: w, heightMm: h } = scheme.sheet;
  const m = MARGIN_MM;
  const out: DrawItem[] = [
    { kind: 'path', d: `M${m} ${m}H${w - m}V${h - m}H${m}z`, stroke: INK, width: 0.5, fill: '' },
  ];
  const box = stampBox(scheme);
  if (scheme.stamp.rows.length === 0) return out;
  out.push({
    kind: 'path',
    d: `M${box.x0} ${box.y0}H${box.x1}V${box.y1}H${box.x0}z`,
    stroke: INK,
    width: 0.5,
    fill: '#ffffff',
  });
  scheme.stamp.rows.forEach((row, i) => {
    const y = box.y0 + i * STAMP_ROW_MM;
    if (i > 0) out.push({ kind: 'path', d: `M${box.x0} ${y}H${box.x1}`, stroke: INK, width: 0.25, fill: '' });
    const cw = (box.x1 - box.x0) / row.cells.length;
    row.cells.forEach((cell, j) => {
      const x = box.x0 + j * cw;
      if (j > 0) out.push({ kind: 'path', d: `M${x} ${y}v${STAMP_ROW_MM}`, stroke: INK, width: 0.25, fill: '' });
      if (cell.label) out.push(text(x + 1.5, y + 3.3, cell.label, 2.2, false, 'start', FAINT));
      const value = stampText(cell, scheme, today);
      // long texts get smaller instead of leaving their cell
      const size = Math.min(3.4, (cw - 3) / Math.max(1, value.length * 0.6));
      if (value) out.push(text(x + 1.5, y + 7.9, value, size, true));
    });
  });
  return out;
};

export const lineItem = (scheme: Scheme, id: string, stroke = INK): DrawItem | undefined => {
  const line = scheme.lines.find((l) => l.id === id);
  if (!line) return undefined;
  const d = pathOf(linePoints(scheme, line));
  return d ? { kind: 'path', d, stroke, width: 0.4, fill: '', ...(line.pilot ? { dash: [1.6, 1.1] } : {}) } : undefined;
};

export const drawScheme = (scheme: Scheme, o: DrawOptions): DrawItem[] => {
  const out: DrawItem[] = scheme.figures.filter((f) => f.below).flatMap(figureItems);
  for (const line of scheme.lines) {
    const item = lineItem(scheme, line.id);
    if (item) out.push(item);
  }
  for (const part of scheme.parts) out.push(...partPaths(part));
  for (const n of scheme.nodes) {
    out.push({
      kind: 'path',
      d: `M${n.x - 0.8} ${n.y}a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0z`,
      stroke: '',
      width: 0,
      fill: INK,
    });
  }
  for (const part of scheme.parts) out.push(...partTexts(scheme, part, o));
  if (o.frame) out.push(...frameItems(scheme, o.today));
  out.push(...scheme.figures.filter((f) => !f.below).flatMap(figureItems));
  return out;
};

/** Size of a symbol for the ghost that follows the mouse */
export const typeBox = (type: string): ReturnType<typeof transformBox> | undefined => {
  const def = findPart(type);
  return def && transformBox(def.box, 0, false);
};
