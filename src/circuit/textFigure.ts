import { type Box, boxOf, type Point, round } from '../geometry.ts';
import { type DrawItem, INK, type TextItem } from './shapes.ts';
import type { Figure, TextFont } from './types.ts';

/* Text written on the sheet by the user: its rows, its size and the box behind it */

const SPACING = 1.3;
/** Space between the letters and the frame or the background, millimetres */
const PAD_MM = 1.2;

/** Names of the fonts in the browser, see styles/fonts.css */
export const FONT_FAMILIES: Readonly<Record<TextFont, string>> = {
  onest: "Onest, 'Onest Variable', Arial, sans-serif",
  condensed: "'PistonPad Condensed', 'Arial Narrow', sans-serif",
  serif: "'PistonPad Serif', Georgia, serif",
  mono: "'PistonPad Mono', 'Courier New', monospace",
  hand: "'PistonPad Hand', cursive",
};

/** Thickness of an ordinary and of a bold letter */
export const weightOf = (font: TextFont | undefined, bold: boolean): number =>
  bold ? (!font || font === 'onest' ? 600 : 700) : 400;

let pen: CanvasRenderingContext2D | null | undefined;

/** Width in millimetres. Exact in a browser, near enough without one */
const widthOf = (row: string, f: Figure): number => {
  if (pen === undefined)
    pen = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!pen) return row.length * f.sizeMm * 0.58;
  const font = f.style?.font ?? 'onest';
  pen.font = `${weightOf(font, f.style?.bold ?? false)} 100px ${FONT_FAMILIES[font]}`;
  return (pen.measureText(row).width * f.sizeMm) / 100;
};

/** Box of the text before it is turned, counted from the point x, y */
const ownBox = (f: Figure): Box => {
  const rows = f.text.split('\n');
  const width = Math.max(2, ...rows.map((r) => widthOf(r, f)));
  const height = f.sizeMm * (1.15 + (rows.length - 1) * (f.style?.spacing ?? SPACING));
  const x0 = { left: 0, center: -width / 2, right: -width }[f.style?.align ?? 'left'];
  return { x0, y0: 0, x1: x0 + width, y1: height };
};

const turned = (f: Figure, p: Point): Point => {
  const a = ((f.style?.angle ?? 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  return { x: f.x + p.x * cos - p.y * sin, y: f.y + p.x * sin + p.y * cos };
};

const cornersOf = (f: Figure, pad: number): Point[] => {
  const b = ownBox(f);
  return [
    { x: b.x0 - pad, y: b.y0 - pad },
    { x: b.x1 + pad, y: b.y0 - pad },
    { x: b.x1 + pad, y: b.y1 + pad },
    { x: b.x0 - pad, y: b.y1 + pad },
  ].map((p) => turned(f, p));
};

export const textBox = (f: Figure): Box => boxOf(cornersOf(f, 0));

export const textItems = (f: Figure): DrawItem[] => {
  const s = f.style ?? {};
  const out: DrawItem[] = [];
  if (f.fill || s.framed) {
    const d = `M${cornersOf(f, PAD_MM)
      .map((p) => `${round(p.x)} ${round(p.y)}`)
      .join('L')}z`;
    out.push({
      kind: 'path',
      d,
      stroke: s.framed ? f.stroke : '',
      width: s.framed ? f.lineMm || 0.35 : 0,
      fill: f.fill,
    });
  }
  const anchor = ({ left: 'start', center: 'middle', right: 'end' } as const)[s.align ?? 'left'];
  f.text.split('\n').forEach((row, i) => {
    const at = turned(f, { x: 0, y: f.sizeMm * (0.8 + i * (s.spacing ?? SPACING)) });
    const item: TextItem = {
      kind: 'text',
      x: at.x,
      y: at.y,
      text: row,
      size: f.sizeMm,
      bold: s.bold ?? false,
      anchor,
      fill: f.stroke || INK,
      ...(s.font && s.font !== 'onest' ? { font: s.font } : {}),
      ...(s.italic ? { italic: true } : {}),
      ...(s.underline ? { underline: true } : {}),
      ...(s.strike ? { strike: true } : {}),
      ...(s.angle ? { angle: s.angle } : {}),
    };
    out.push(item);
  });
  return out;
};

/** The same text with another look: its middle stays where it was */
export const restyled = (
  f: Figure,
  values: Partial<Pick<Figure, 'sizeMm' | 'stroke' | 'fill' | 'text' | 'style'>>,
): Figure => {
  const next = { ...f, ...values };
  const [a, b] = [textBox(f), textBox(next)];
  const isTurned = (f.style?.angle ?? 0) !== (next.style?.angle ?? 0);
  // a new size or font grows from the edge the text leans on, a turn goes around the middle
  const align = next.style?.align ?? 'left';
  const [from, to] =
    isTurned || (f.style?.align ?? 'left') !== align || (next.style?.angle ?? 0) !== 0
      ? [
          { x: (a.x0 + a.x1) / 2, y: (a.y0 + a.y1) / 2 },
          { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 },
        ]
      : [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ];
  return { ...next, x: round(next.x + from.x - to.x), y: round(next.y + from.y - to.y) };
};
