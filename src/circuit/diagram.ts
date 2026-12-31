import type { Lang } from '../i18n/lang.ts';
import { formatNumber } from './labels.ts';
import { type DrawItem, FAINT, INK, text, thin } from './shapes.ts';

/** What a part did: a line through points, straight between two of them */
export type TrackKind = 'path' | 'valve' | 'speed' | 'switch';

export interface Track {
  readonly id: string;
  readonly name: string;
  readonly kind: TrackKind;
  readonly times: readonly number[];
  /** Path: 0…1 of the stroke. Valve: 1 is the left position, 0 the right one. Speed: −1…1 of the synchronous speed. Switch: 0 or 1 */
  readonly values: readonly number[];
}

export interface Recording {
  readonly tracks: readonly Track[];
  readonly startS: number;
  readonly endS: number;
}

export interface Step {
  readonly fromS: number;
  readonly toS: number;
}

/** Displacement-step diagram, or the same over time. Everything in millimetres, the upper left corner is 0, 0 */

export type DiagramMode = 'time' | 'step';

export interface DiagramOptions {
  readonly mode: DiagramMode;
  readonly steps: readonly Step[];
  readonly lang: Lang;
  /** Length of the time axis. In steps every step gets the same length */
  readonly width: number;
}

export interface DiagramDrawing {
  /** Names of the rows: they stay in sight when the rest is scrolled */
  readonly names: readonly DrawItem[];
  readonly items: readonly DrawItem[];
  readonly width: number;
  readonly height: number;
}

/** Place for the names on the left */
export const NAMES_MM = 22;
const HEAD_MM = 7;
const HEIGHTS: Readonly<Record<TrackKind, number>> = { path: 11, speed: 11, valve: 6.5, switch: 4.5 };
const GAP_MM = 4.5;
const GRID = '#B9C3C8';

const n = (v: number): string => String(Math.round(v * 100) / 100);

/** 1, 2 or 5 of a power of ten, so that the numbers have room */
const niceStep = (seconds: number, width: number): number => {
  const least = (seconds / width) * 13;
  const ten = 10 ** Math.floor(Math.log10(least || 1));
  return [1, 2, 5, 10].map((k) => k * ten).find((s) => s >= least) ?? least;
};

/** Number of the last step that has begun at this moment, −1 before the first one. The steps stand in order of time */
const lastBegun = (steps: readonly Step[], timeS: number): number => {
  let from = 0;
  let to = steps.length;
  while (from < to) {
    const middle = (from + to) >> 1;
    if ((steps[middle]?.fromS ?? Infinity) <= timeS) from = middle + 1;
    else to = middle;
  }
  return from - 1;
};

/** Place of a moment on the axis. Between the steps of a displacement-step diagram time stands still */
const axis = (r: Recording, { mode, steps, width }: DiagramOptions): ((timeS: number) => number) => {
  if (mode === 'time') return (t) => ((t - r.startS) / Math.max(0.01, r.endS - r.startS)) * width;
  const one = width / Math.max(1, steps.length);
  return (t) => {
    const at = lastBegun(steps, t);
    const step = steps[at];
    if (!step) return 0;
    return one * (at + Math.min(1, (t - step.fromS) / (step.toS - step.fromS)));
  };
};

export const drawDiagram = (r: Recording, o: DiagramOptions): DiagramDrawing => {
  const at = axis(r, o);
  const items: DrawItem[] = [];
  const names: DrawItem[] = [];
  const height = HEAD_MM + r.tracks.reduce((sum, t) => sum + HEIGHTS[t.kind] + GAP_MM, 0);
  const grid = (x: number, label: string): void => {
    items.push({ kind: 'path', d: `M${n(x)} ${HEAD_MM - 1.5}V${n(height)}`, stroke: GRID, width: 0.2, fill: '' });
    items.push(text(x, HEAD_MM - 2.6, label, 2.6, false, 'middle', FAINT));
  };
  if (o.mode === 'step') {
    const one = o.width / Math.max(1, o.steps.length);
    for (let i = 0; i <= o.steps.length; i++) grid(NAMES_MM + i * one, String(i + 1));
  } else {
    const step = niceStep(r.endS - r.startS, o.width);
    for (let t = Math.ceil(r.startS / step - 1e-6) * step; t <= r.endS + 1e-6; t += step) {
      const seconds = Math.round(t * 1000) / 1000;
      grid(NAMES_MM + at(t), `${formatNumber(seconds, o.lang)} ${o.lang === 'ru' ? 'с' : 's'}`);
    }
  }
  let y = HEAD_MM;
  for (const track of r.tracks) {
    const h = HEIGHTS[track.kind];
    const base = y + h;
    // a motor can turn backwards: its line then goes below, so 0 is in the middle
    const isBoth = track.kind === 'speed' && track.values.some((v) => v < 0);
    const zero = isBoth ? base - h / 2 : base;
    const size = isBoth ? h / 2 : h;
    names.push(text(0, base - h / 2 + 1.2, track.name, 3.2, true));
    items.push(thin(`M${NAMES_MM} ${n(y)}H${n(NAMES_MM + o.width)}M${NAMES_MM} ${n(base)}H${n(NAMES_MM + o.width)}`));
    if (track.kind !== 'switch') {
      names.push(text(NAMES_MM - 1.4, y + 1.6, '1', 2.4, false, 'end', FAINT));
      names.push(text(NAMES_MM - 1.4, base + 0.2, '0', 2.4, false, 'end', FAINT));
    }
    let d = '';
    let last = '';
    track.times.forEach((t, i) => {
      const point = `${n(NAMES_MM + at(t))} ${n(zero - (track.values[i] ?? 0) * size)}`;
      if (point !== last) d += `${d ? 'L' : 'M'}${point}`;
      last = point;
    });
    if (d.includes('L')) items.push({ kind: 'path', d, stroke: INK, width: 0.6, fill: '' });
    y = base + GAP_MM;
  }
  return { names, items, width: NAMES_MM + o.width + 4, height };
};
