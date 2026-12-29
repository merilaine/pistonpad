import type { Point } from '../geometry.ts';
import { type JavaObject, type JavaValue, setNumbers } from './javaStream.ts';
import { at, listOf, numberOf, objectOf } from './javaValues.ts';
import type { Area } from './logoWay.ts';

/* The pictures in a file of LOGO!Soft Comfort: where they stand, how much room they need, and how they move */

/** Place of the output and the size of a block, seen from its upper left corner */
export const OUT = { x: 31, y: 15 };

export const BODY = { w: 24, h: 38 };

export const ROW_DOTS = 14;

export const LETTER_DOTS = 6;

export const words = (figure: JavaObject | undefined, text: string): void => {
  figure?.set('fWholeText', text);
  figure?.set('fLineText', text.split('\n').at(-1) ?? '');
};

export const figuresOf = (f: JavaObject | undefined, name?: string): JavaObject[] =>
  listOf(f?.get('fFigures')).filter((x) => !name || x.name === name);

export const cornerOf = (figure: JavaObject | undefined): Point => {
  const box = objectOf(figure?.get('fDisplayBox'));
  return { x: numberOf(box?.get('x')) ?? 0, y: numberOf(box?.get('y')) ?? 0 };
};

export const pointsOf = (figure: JavaObject | undefined): Point[] =>
  listOf(figure?.get('fPoints')).map((p) => ({ x: numberOf(p.get('x')) ?? 0, y: numberOf(p.get('y')) ?? 0 }));

/** Moves the picture of a block with everything that belongs to it */
export const move = (figure: JavaObject, dx: number, dy: number): void => {
  const seen = new Set<object>();
  const block = figure.get('fBlock');
  const visit = (v: JavaValue): void => {
    if (typeof v !== 'object' || v === null || v instanceof Uint8Array || v === block || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const i of v) visit(i);
      return;
    }
    const o = v as JavaObject;
    if (/Connector$/.test(o.name)) return;
    const shift = (field: string, by: number): void => {
      const now = numberOf(o.get(field));
      if (now !== undefined) o.set(field, now + by);
    };
    if (/^(Point|Rectangle)$/.test(o.name)) {
      shift('x', dx);
      shift('y', dy);
      return;
    }
    // the little sign for the settings has no text and stays at 0 0
    if (o.get('fOriginX') !== 0 || o.get('fOriginY') !== 0)
      for (const more of ['', '100']) {
        shift(`fOriginX${more}`, dx);
        shift(`fOriginY${more}`, dy);
      }
    for (const f of o.fields.values()) visit(f);
    for (const e of o.extra) visit(e);
  };
  visit(figure);
};

export const moveText = (f: JavaObject, dx: number, dy: number): void => {
  for (const [field, by] of [
    ['fOriginX', dx],
    ['fOriginX100', dx],
    ['fOriginY', dy],
    ['fOriginY100', dy],
  ] as const)
    f.set(field, (numberOf(f.get(field)) ?? 0) + by);
};

export const linesUnder = (figure: JavaObject | undefined): number => {
  const text = figuresOf(figure, 'ParameterTextFigure')[0]?.get('fWholeText');
  return typeof text === 'string' && text.trim() ? text.split('\n').length : 0;
};

/** Room of the words of a text, or of an arrow with its name */
export const roomOf = (figure: JavaObject): Area | undefined => {
  const poly = objectOf(at(figure, 'fPoly', 'bounds'));
  const [x, y] = [numberOf(poly?.get('x')), numberOf(poly?.get('y'))];
  if (x !== undefined && y !== undefined) return { x0: x, x1: x + 50, y0: y - 13, y1: y + 12 };
  const text = figure.get('fWholeText');
  const [left, top] = [numberOf(figure.get('fOriginX')), numberOf(figure.get('fOriginY'))];
  if (typeof text !== 'string' || !text.trim() || left === undefined || top === undefined) return undefined;
  const lines = text.trimEnd().split('\n');
  const width = Math.max(...lines.map((l) => l.length)) * LETTER_DOTS;
  return { x0: left, x1: left + width, y0: top, y1: top + ROW_DOTS * lines.length };
};

/** Room of a block that stands at this place, with its name above and its settings below or on the left */
export const areaOf = (p: Point, figure: JavaObject): Area => {
  const lines = linesUnder(figure);
  const body = { x0: p.x - 10, x1: p.x + 40, y0: p.y - 16, y1: p.y + BODY.h + 8 };
  if (lines === 0) return body;
  const [text] = figuresOf(figure, 'ParameterTextFigure');
  const corner = cornerOf(figure);
  const x = p.x + (numberOf(text?.get('fOriginX')) ?? corner.x) - corner.x;
  const y = p.y + (numberOf(text?.get('fOriginY')) ?? corner.y) - corner.y;
  return {
    x0: Math.min(body.x0, x),
    x1: Math.max(body.x1, x + 80),
    y0: body.y0,
    y1: Math.max(body.y1, y + 4 + ROW_DOTS * lines),
  };
};

export const isCut = (line: JavaObject): boolean =>
  ['fStart', 'fEnd'].some((end) => /CutConnect/.test(objectOf(at(line, end, 'fOwner'))?.name ?? ''));

/** The output whose signal a line carries, also behind an arrow */
export const outputOf = (line: JavaObject): JavaObject | undefined => {
  const output = objectOf(at(line, 'fStart', 'fOwner', 'fBlockConnector'));
  return output ?? objectOf(at(line, 'fEnd', 'fOwner', 'fBlockConnector', 'fPreviousConnector'));
};

/** The outline of an arrow. The first corner closes it */
export const shape = (arrow: JavaObject, xs: readonly number[], ys: readonly number[]): void => {
  const poly = objectOf(arrow.get('fPoly'));
  for (const [field, values] of [
    ['xpoints', xs],
    ['ypoints', ys],
  ] as const) {
    const list = poly?.get(field) ?? null;
    const size = Array.isArray(list) ? list.length : 0;
    const all = [...values, values[0] ?? 0];
    setNumbers(
      list,
      Array.from({ length: size }, (_, i) => Math.round(all[i] ?? 0)),
    );
  }
  poly?.set('npoints', xs.length + 1);
  const bounds = objectOf(poly?.get('bounds'));
  bounds?.set('x', Math.round(Math.min(...xs)));
  bounds?.set('y', Math.round(Math.min(...ys)));
};
