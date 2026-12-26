import type { TextFont } from './types.ts';

export const INK = '#17242B';
export const LINE_MM = 0.35;
export const FAINT = '#45555E';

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
      readonly font?: TextFont;
      readonly italic?: boolean;
      readonly underline?: boolean;
      readonly strike?: boolean;
      /** Degrees clockwise around x, y */
      readonly angle?: number;
    }
  | {
      readonly kind: 'image';
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly src: string;
    };

const channels = (hex: string): readonly [number, number, number] => {
  const full = hex.length === 4 ? hex.replace(/[\da-f]/gi, '$&$&') : hex;
  return [1, 3, 5].map((i) => Number.parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
};

/** Coloured lines and letters become black, coloured areas the same shade of grey. Pictures stay as they are */
export const blackAndWhite = (item: DrawItem): DrawItem => {
  const isGrey = (hex: string): boolean => {
    const c = channels(hex);
    return Math.max(...c) - Math.min(...c) < 40;
  };
  const line = (hex: string): string => (!hex.startsWith('#') || isGrey(hex) ? hex : INK);
  if (item.kind === 'image') return item;
  if (item.kind === 'text') return { ...item, fill: line(item.fill) };
  const [r, g, b] = item.fill.startsWith('#') ? channels(item.fill) : [0, 0, 0];
  const grey = Math.round(0.3 * r + 0.59 * g + 0.11 * b)
    .toString(16)
    .padStart(2, '0');
  return {
    ...item,
    stroke: line(item.stroke),
    fill: item.fill.startsWith('#') && !isGrey(item.fill) ? `#${grey}${grey}${grey}` : item.fill,
  };
};

/** The same shape at another place */
export const moveItem = (item: DrawItem, dx: number, dy: number): DrawItem => {
  if (item.kind !== 'path') return { ...item, x: item.x + dx, y: item.y + dy };
  const [a, b, c, d, e, f] = item.matrix ?? [1, 0, 0, 1, 0, 0];
  return { ...item, matrix: [a, b, c, d, e + dx, f + dy] };
};

export type TextItem = Extract<DrawItem, { kind: 'text' }>;

/** A text on the sheet */
export const text = (
  x: number,
  y: number,
  value: string,
  size: number,
  bold: boolean,
  anchor: TextItem['anchor'] = 'start',
  fill = INK,
): TextItem => ({ kind: 'text', x, y, text: value, size, bold, anchor, fill });

/** A thin line without fill */
export const thin = (d: string): DrawItem => ({ kind: 'path', d, stroke: INK, width: 0.25, fill: '' });
