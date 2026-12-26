import type { Draft } from 'immer';
import type { Point } from '../geometry.ts';
import type { Lang, Translated } from '../i18n/lang.ts';
import { linePoints, nearestOnPath } from './edit.ts';
import { endKey, netsOf } from './nets.ts';
import { type DrawItem, INK } from './shapes.ts';
import type { Circuit, Line, PlacedPart } from './types.ts';

/** Colours of wires: letters of IEC 60757. The value is saved in the file, so it does not change */
export interface WireColour {
  readonly value: string;
  readonly code: string;
  readonly names: Translated;
}

/** Protective earth is green with yellow: one colour is not enough for it */
export const EARTH_COLOUR = '#2E9E4F';
const YELLOW = '#F2C200';

export const WIRE_COLOURS: readonly WireColour[] = [
  { value: INK, code: 'BK', names: { en: 'Black', ru: 'Чёрный', et: 'Must' } },
  { value: '#8A5A2B', code: 'BN', names: { en: 'Brown', ru: 'Коричневый', et: 'Pruun' } },
  { value: '#8C979D', code: 'GY', names: { en: 'Grey', ru: 'Серый', et: 'Hall' } },
  { value: '#1E7FE0', code: 'BU', names: { en: 'Blue', ru: 'Синий', et: 'Sinine' } },
  { value: EARTH_COLOUR, code: 'GNYE', names: { en: 'Green and yellow', ru: 'Жёлто-зелёный', et: 'Kollaroheline' } },
  { value: '#D0342C', code: 'RD', names: { en: 'Red', ru: 'Красный', et: 'Punane' } },
  { value: '#123A8C', code: 'DBU', names: { en: 'Dark blue', ru: 'Тёмно-синий', et: 'Tumesinine' } },
  { value: '#EE7F1A', code: 'OG', names: { en: 'Orange', ru: 'Оранжевый', et: 'Oranž' } },
  { value: '#7A4CB0', code: 'VT', names: { en: 'Violet', ru: 'Фиолетовый', et: 'Violetne' } },
];

/**
 * Copper wires with PVC insulation and the current they carry for ever at 30 °C: IEC 60364-5-52,
 * method B1 with three loaded wires. The table begins at 1,5 mm² (1 mm² is from BS 7671), the two thinnest are careful guesses.
 */
export const WIRE_AMPS: ReadonlyMap<number, number> = new Map([
  [0.5, 6],
  [0.75, 9],
  [1, 12],
  [1.5, 15.5],
  [2.5, 21],
  [4, 28],
  [6, 36],
  [10, 50],
  [16, 68],
  [25, 89],
  [35, 110],
]);

/** Length of a wire until the user writes another one, metres */
export const USUAL_M = 10;

/** The line itself, and yellow dashes on protective earth */
export const wireItems = (d: string, colour: string | undefined, width: number): DrawItem[] => {
  const line: DrawItem = { kind: 'path', d, stroke: colour ?? INK, width, fill: '' };
  return colour === EARTH_COLOUR ? [line, { ...line, stroke: YELLOW, dash: [2, 2] }] : [line];
};

/** All lines that make one wire together: they are joined without a part between them */
export const wireOf = (circuit: Circuit, line: string): readonly Line[] =>
  netsOf(circuit).find((n) => n.lines.some((l) => l.id === line))?.lines ?? [];

/** The wire under a mark, and whether it goes down or across there */
export const wireUnder = (
  circuit: Pick<Circuit, 'parts' | 'nodes' | 'lines'>,
  at: Point,
  reach = 1.3,
): { readonly line: Line; readonly at: Point; readonly isUpright: boolean } | undefined => {
  let best: { line: Line; at: Point; isUpright: boolean } | undefined;
  let nearest = reach;
  for (const line of circuit.lines) {
    if (line.medium !== 'electric') continue;
    const points = linePoints(circuit, line);
    const found = nearestOnPath(points, at);
    if (!found || found.distance > nearest) continue;
    const [a, b] = [points[found.index], points[found.index + 1]];
    nearest = found.distance;
    best = { line, at: found.at, isUpright: !!a && !!b && Math.abs(a.x - b.x) < 0.01 };
  }
  return best;
};

/** DBU and 0,75 beside a mark. What the wire does not have is left out */
export const wireMarkTexts = (
  circuit: Pick<Circuit, 'parts' | 'nodes' | 'lines'>,
  part: PlacedPart,
  lang: Lang,
): string[] => {
  const line = wireUnder(circuit, part)?.line;
  if (!line) return [];
  const code = WIRE_COLOURS.find((c) => c.value === (line.colour ?? INK))?.code ?? '';
  return [code, line.areaMm2 ? String(line.areaMm2).replace('.', lang === 'en' ? '.' : ',') : ''].filter(Boolean);
};

type Look = Partial<Pick<Line, 'colour' | 'areaMm2' | 'lengthM'>>;

/** undefined takes a value away */
export const setWires = (
  d: Draft<Circuit>,
  ids: ReadonlySet<string>,
  look: { [K in keyof Look]: Look[K] | undefined },
) => {
  for (const line of d.lines) {
    if (!ids.has(line.id) || line.medium !== 'electric') continue;
    for (const [key, value] of Object.entries(look) as [keyof Look, never][]) {
      if (value === undefined) delete line[key];
      else line[key] = value;
    }
  }
};

/** Breakers that let through more than the wire behind them can carry */
export const thinWires = (
  circuit: Circuit,
): { readonly part: string; readonly breakerA: number; readonly areaMm2: number }[] => {
  const nets = netsOf(circuit).filter((n) => n.lines.some((l) => l.areaMm2));
  return circuit.parts.flatMap((p) => {
    const { breakerA } = p.fields;
    if (!breakerA || !/^el\.(breaker|rcbo|fuse)/.test(p.type)) return [];
    const areas = nets
      .filter((n) => ['2', '4', '6'].some((port) => n.ends.includes(endKey({ part: p.id, port }))))
      .flatMap((n) => n.lines.flatMap((l) => l.areaMm2 ?? []));
    const areaMm2 = Math.min(...areas);
    return (WIRE_AMPS.get(areaMm2) ?? Infinity) < breakerA ? [{ part: p.id, breakerA, areaMm2 }] : [];
  });
};
