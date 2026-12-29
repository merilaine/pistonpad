import { findPart } from '../catalog/index.ts';
import { isModule } from '../catalog/module.ts';
import { type Point, transformBox, UNIT_MM } from '../geometry.ts';
import type { Lang } from '../i18n/lang.ts';
import { commentItems } from './comments.ts';
import { stampLabel } from './defaults.ts';
import { linePoints } from './edit.ts';
import { coilTexts, type LabelOptions, markItems, partTexts, terminalTexts, textScale } from './labels.ts';
import { bodyOf } from './parts.ts';
import { pathItems } from './paths.ts';
import { type DrawItem, FAINT, INK, LINE_MM, type Matrix, text } from './shapes.ts';
import { firstSheet, MARGIN_MM, onSheet, type PlacedSheet, STAMP_ROW_MM, stampBox, stampText } from './sheet.ts';
import { textItems } from './textFigure.ts';
import type { Circuit, Figure, LineDash, PlacedPart } from './types.ts';
import { wireItems } from './wires.ts';

/* Turns a circuit into a list of simple shapes in millimetres. The screen, SVG, PNG and PDF all use this list */

export const partMatrix = (part: Pick<PlacedPart, 'x' | 'y' | 'rotation' | 'mirrored'>): Matrix => {
  const k = UNIT_MM;
  const m = part.mirrored ? -1 : 1;
  const [cos, sin] = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[part.rotation] as [number, number];
  return [m * k * cos, m * k * sin, -k * sin, k * cos, part.x, part.y];
};

export interface DrawOptions extends LabelOptions {
  /** Numbers of current paths */
  readonly paths: boolean;
  /** Tables of contacts under the relays */
  readonly tables: boolean;
  readonly frame: boolean;
  readonly today: Date;
}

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
  if (isModule(part.type)) out.push(...terminalTexts(part));
  return out;
};

export const pathOf = (points: readonly Point[]): string =>
  points.length > 1 ? `M${points.map((p) => `${p.x} ${p.y}`).join('L')}` : '';

/** Strokes and gaps, millimetres. A thick line gets longer ones, its round ends eat a part of the gap */
export const dashOf = (kind: LineDash, lineMm: number): readonly number[] => {
  const w = Math.max(0.35, lineMm);
  const gap = 1.2 + w;
  const kinds = {
    dashed: [2.4 + w, gap],
    'dash-dot': [4 + w, gap, 0.01, gap],
    dotted: [0.01, 0.5 + 1.6 * w],
  } as const;
  return kinds[kind].map((v) => Math.round(v * 100) / 100);
};

export const figureItems = (f: Figure): DrawItem[] => {
  if (f.kind === 'text') return textItems(f);
  const picture: DrawItem[] = f.kind === 'image' ? [{ kind: 'image', x: f.x, y: f.y, w: f.w, h: f.h, src: f.src }] : [];
  if (f.kind === 'image' && !f.framed) return picture;
  const d =
    f.kind !== 'ellipse'
      ? `M${f.x} ${f.y}h${f.w}v${f.h}h${-f.w}z`
      : `M${f.x} ${f.y + f.h / 2}a${f.w / 2} ${f.h / 2} 0 1 0 ${f.w} 0a${f.w / 2} ${f.h / 2} 0 1 0 ${-f.w} 0z`;
  const dash = f.dash && dashOf(f.dash, f.lineMm);
  const fill = f.kind === 'image' ? '' : f.fill;
  return [...picture, { kind: 'path', d, stroke: f.stroke, width: f.lineMm, fill, ...(dash ? { dash } : {}) }];
};

export const frameItems = (
  circuit: Circuit,
  today: Date,
  lang: Lang,
  sheet: PlacedSheet = firstSheet(circuit),
): DrawItem[] => {
  const { x: left, widthMm: w, heightMm: h } = sheet;
  const m = MARGIN_MM;
  const out: DrawItem[] = [
    { kind: 'path', d: `M${left + m} ${m}H${left + w - m}V${h - m}H${left + m}z`, stroke: INK, width: 0.5, fill: '' },
  ];
  const box = stampBox(circuit, sheet);
  if (circuit.stamp.rows.length === 0) return out;
  out.push({
    kind: 'path',
    d: `M${box.x0} ${box.y0}H${box.x1}V${box.y1}H${box.x0}z`,
    stroke: INK,
    width: 0.5,
    fill: '#ffffff',
  });
  circuit.stamp.rows.forEach((row, i) => {
    const y = box.y0 + i * STAMP_ROW_MM;
    if (i > 0) out.push({ kind: 'path', d: `M${box.x0} ${y}H${box.x1}`, stroke: INK, width: 0.25, fill: '' });
    const cw = (box.x1 - box.x0) / row.cells.length;
    row.cells.forEach((cell, j) => {
      const x = box.x0 + j * cw;
      if (j > 0) out.push({ kind: 'path', d: `M${x} ${y}v${STAMP_ROW_MM}`, stroke: INK, width: 0.25, fill: '' });
      const label = stampLabel(circuit.stamp, cell, lang);
      if (label) out.push(text(x + 1.5, y + 3.3, label, 2.2, false, 'start', FAINT));
      const value = stampText(cell, circuit, today, lang, sheet);
      // long texts get smaller instead of leaving their cell
      const size = Math.min(3.4, (cw - 3) / Math.max(1, value.length * 0.6));
      if (value) out.push(text(x + 1.5, y + 7.9, value, size, true));
    });
  });
  return out;
};

export const lineItems = (circuit: Circuit, id: string, stroke?: string): DrawItem[] => {
  const line = circuit.lines.find((l) => l.id === id);
  const d = line && pathOf(linePoints(circuit, line));
  if (!d) return [];
  if (line.pilot) return [{ kind: 'path', d, stroke: stroke ?? INK, width: 0.4, fill: '', dash: [1.6, 1.1] }];
  return wireItems(d, stroke ?? line.colour, 0.4);
};

/** Everything on one sheet. Its left edge is at sheet.x, see sheet.ts */
export const drawCircuit = (circuit: Circuit, o: DrawOptions, sheet = firstSheet(circuit)): DrawItem[] => {
  const here = onSheet(circuit, sheet.id);
  const out: DrawItem[] = here.figures.filter((f) => f.below).flatMap(figureItems);
  for (const line of here.lines) {
    out.push(...lineItems(circuit, line.id));
  }
  for (const part of here.parts) out.push(...partPaths(part));
  for (const n of here.nodes) {
    out.push({
      kind: 'path',
      d: `M${n.x - 0.8} ${n.y}a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0z`,
      stroke: '',
      width: 0,
      fill: INK,
    });
  }
  for (const part of here.parts)
    out.push(
      ...partTexts(circuit, part, o),
      ...(o.names ? coilTexts(circuit, part) : []),
      ...commentItems(part, textScale(circuit, part)),
    );
  if (o.names) for (const part of here.parts) out.push(...markItems(circuit, part));
  out.push(...pathItems(circuit, sheet.id, o));
  if (o.frame) out.push(...frameItems(circuit, o.today, o.lang, sheet));
  out.push(...here.figures.filter((f) => !f.below).flatMap(figureItems));
  return out;
};

/** Size of a symbol for the ghost that follows the mouse */
export const typeBox = (type: string): ReturnType<typeof transformBox> | undefined => {
  const def = findPart(type);
  return def && transformBox(def.box, 0, false);
};
