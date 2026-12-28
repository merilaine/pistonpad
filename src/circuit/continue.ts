import type { Draft } from 'immer';
import { isContinuation } from '../catalog/links.ts';
import type { Medium } from '../catalog/types.ts';
import { type Box, boxesTouch, boxOf, type Dir, type Point } from '../geometry.ts';
import { freeShift, roomFor } from './arrange.ts';
import { addPart, connect, linePoints, nearestOnPath, splitLine } from './edit.ts';
import { endKey, netsOf } from './nets.ts';
import { isPortEnd, partBox, portsOf } from './parts.ts';
import { emptyCircuit, onSheet, type PlacedSheet, sheetAt, sheetsOf } from './sheet.ts';
import type { Circuit, LineEnd, PlacedPart } from './types.ts';

/*
 * A line that goes on at another sheet: an arrow on this sheet and one on the other, both with the same name.
 */

/** Where a line is continued from: a port, a joint, or any place of a line */
export type Start = LineEnd | { readonly line: string; readonly at: Point };

const TYPES: Readonly<Record<Medium, string>> = {
  air: 'air.line-continuation',
  oil: 'oil.line-continuation',
  electric: 'el.line-continuation',
};

/** From the port of an arrow to its middle */
const TAIL_MM = 7.5;
/** Lengths of the line between the place it starts at and the arrow, the best one first */
const LEADS_MM = [7.5, 5, 10, 15, 20, 30, 2.5];

const STEP: Readonly<Record<Dir, readonly [number, number]>> = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] };
/** The name of an arrow that points left goes back over its line, which has to be longer for that */
const NAME_LEFT_MM = 5;
/** How an arrow is turned that points there */
const TURN: Readonly<Record<Dir, Pick<PlacedPart, 'rotation' | 'mirrored'>>> = {
  r: { rotation: 0, mirrored: false },
  d: { rotation: 90, mirrored: false },
  l: { rotation: 0, mirrored: true },
  u: { rotation: 270, mirrored: false },
};

const arrow = (type: string, x: number, y: number, dir: Dir, name = 'L1'): PlacedPart => ({
  id: 'arrow',
  type,
  x,
  y,
  ...TURN[dir],
  name,
  fields: {},
});

interface Origin {
  readonly medium: Medium;
  readonly at: Point;
  readonly dirs: readonly Dir[];
  /** What the arrow may touch: the thing it belongs to */
  readonly own: ReadonlySet<string>;
  readonly key: string;
}

const originOf = (circuit: Circuit, from: Start): Origin | undefined => {
  if ('line' in from) {
    const line = circuit.lines.find((l) => l.id === from.line);
    if (!line) return undefined;
    const points = linePoints(circuit, line);
    const near = nearestOnPath(points, from.at);
    const [a, b] = near ? [points[near.index], points[near.index + 1]] : [];
    if (!near || !a || !b) return undefined;
    const isUpright = Math.abs(a.x - b.x) < Math.abs(a.y - b.y);
    return {
      medium: line.medium,
      at: near.at,
      dirs: isUpright ? ['r', 'l'] : ['d', 'u'],
      own: new Set([line.id]),
      key: endKey(line.a),
    };
  }
  const touching = circuit.lines.filter((l) => endKey(l.a) === endKey(from) || endKey(l.b) === endKey(from));
  const own = new Set(touching.map((l) => l.id));
  if (isPortEnd(from)) {
    const part = circuit.parts.find((p) => p.id === from.part);
    const port = part && portsOf(part).find((p) => p.id === from.port);
    if (!part || !port) return undefined;
    const beside: readonly Dir[] = port.dir === 'l' || port.dir === 'r' ? ['d', 'u'] : ['r', 'l'];
    own.add(part.id);
    // where a line leaves the port already, the arrow stands beside it
    const dirs = touching.length > 0 ? beside : [port.dir, ...beside];
    return { medium: port.medium, at: port, dirs, own, key: endKey(from) };
  }
  const node = circuit.nodes.find((n) => n.id === from.node);
  return node && { medium: node.medium, at: node, dirs: ['r', 'd', 'l', 'u'], own, key: endKey(from) };
};

/** Boxes of all that is on the sheet but the thing the arrow belongs to */
const inTheWay = (circuit: Circuit, own: ReadonlySet<string>): Box[] => [
  ...circuit.parts.filter((p) => !own.has(p.id)).map(partBox),
  ...circuit.lines.flatMap((l) => {
    const points = linePoints(circuit, l);
    return own.has(l.id) ? [] : points.slice(1).map((p, i) => boxOf([points[i] ?? p, p]));
  }),
];

/** Place for the arrow near the line it continues: where it covers nothing, else the first one */
const placeHere = (circuit: Circuit, type: string, o: Origin): PlacedPart => {
  const sheet = sheetAt(circuit, o.at.x);
  const others = inTheWay(onSheet(circuit, sheet), o.own);
  const all = LEADS_MM.flatMap((lead) =>
    o.dirs.map((dir) => {
      const [x, y] = STEP[dir];
      const far = lead + TAIL_MM + (dir === 'l' ? NAME_LEFT_MM : 0);
      return arrow(type, o.at.x + x * far, o.at.y + y * far, dir);
    }),
  );
  const free = all.find((a) => {
    const [x, y] = [a.x - o.at.x, a.y - o.at.y];
    const lead = boxOf([
      { x: o.at.x + Math.sign(x) * 0.5, y: o.at.y + Math.sign(y) * 0.5 },
      { x: a.x, y: a.y },
    ]);
    return !others.some((b) => boxesTouch(b, partBox(a)) || boxesTouch(b, lead));
  });
  return free ?? all[0] ?? arrow(type, o.at.x, o.at.y, 'r');
};

/** Place for the other arrow: at the left edge, as high as the first one if there is room, below or above it if not */
const placeThere = (circuit: Circuit, type: string, sheet: PlacedSheet, y: number): PlacedPart => {
  const sample = arrow(type, 30, Math.min(Math.max(y, 30), sheet.heightMm - 30), 'l');
  const piece: Circuit = { ...emptyCircuit(circuit.domain, '', 'en'), parts: [sample] };
  const isFree = roomFor(circuit, sheet, piece);
  const steps = Array.from({ length: Math.ceil(sheet.heightMm / 5) }, (_, i) => i * 5);
  const down = [...steps, ...steps.map((s) => -s)].find((s) => isFree({ x: sheet.x, y: s }));
  const by = down === undefined ? (freeShift(circuit, sheet, piece) ?? { x: sheet.x, y: 0 }) : { x: sheet.x, y: down };
  return { ...sample, x: sample.x + by.x, y: sample.y + by.y };
};

const freeName = (parts: readonly PlacedPart[]): string => {
  const used = new Set(parts.map((p) => p.name));
  for (let i = 1; ; i++) if (!used.has(`L${i}`)) return `L${i}`;
};

const put = (d: Draft<Circuit>, a: PlacedPart, name: string): string => {
  const id = addPart(d, a.type, a, a.rotation, a.mirrored);
  const made = d.parts.find((p) => p.id === id);
  if (made) made.name = name;
  return id;
};

/** Arrows a line has already, on all sheets */
const arrowsOf = (circuit: Circuit, key: string): PlacedPart[] => {
  const ends = new Set(netsOf(circuit).find((n) => n.ends.includes(key))?.ends);
  return circuit.parts.filter((p) => isContinuation(p.type) && p.name && ends.has(`${p.id}/1`));
};

export interface Continued {
  /** The arrow on the sheet the line comes from */
  readonly here: string;
  readonly there: string;
  readonly isNew: boolean;
}

/**
 * Continues a line at another sheet. A line that has an arrow already keeps it, and when it goes to
 * that sheet already nothing is added.
 */
export const continueOn = (d: Draft<Circuit>, from: Start, sheetId: string): Continued | undefined => {
  const circuit = d as Circuit;
  const origin = originOf(circuit, from);
  const target = sheetsOf(circuit).find((s) => s.id === sheetId);
  if (!origin || !target) return undefined;
  const sheet = sheetAt(circuit, origin.at.x);
  const all = arrowsOf(circuit, origin.key);
  const clicked = 'part' in from ? all.find((p) => p.id === from.part) : undefined;
  const mine = clicked ?? all.find((p) => sheetAt(circuit, p.x) === sheet);
  const twin = all.find((p) => sheetAt(circuit, p.x) === sheetId && (!mine || p.name === mine.name));
  if (mine && twin) return { here: mine.id, there: twin.id, isNew: false };
  const type = TYPES[origin.medium];
  const name = mine?.name ?? freeName(circuit.parts);
  let here = mine?.id;
  if (!here) {
    const place = placeHere(circuit, type, origin);
    const end: LineEnd = 'line' in from ? { node: splitLine(d, from.line, origin.at) } : from;
    here = put(d, place, name);
    connect(d, end, { part: here, port: '1' });
  }
  const y = circuit.parts.find((p) => p.id === here)?.y ?? origin.at.y;
  return { here, there: put(d, placeThere(circuit, type, target, y), name), isNew: true };
};

/**
 * Gives an arrow another name. A new name goes to all its partners too, so that the line stays whole;
 * with a name that other arrows have, only this one joins them.
 */
export const renameArrow = (d: Draft<Circuit>, id: string, name: string): void => {
  const part = d.parts.find((p) => p.id === id);
  if (!part) return;
  const same = d.parts.filter((p) => p.type === part.type);
  const isTaken = !name || !part.name || same.some((p) => p.id !== id && p.name === name);
  for (const p of isTaken ? [part] : same.filter((q) => q.name === part.name)) p.name = name;
};

/**
 * An arrow on an empty place, without a line yet. What goes through it follows the nearest port: air beside the valves,
 * a current beside the contacts
 */
export const addArrow = (s: Draft<Circuit>, at: Point): string => {
  const here = onSheet(s as Circuit, sheetAt(s as Circuit, at.x)).parts.flatMap((p) => portsOf(p));
  const distance = (p: Point): number => Math.hypot(p.x - at.x, p.y - at.y);
  const near = here.toSorted((a, b) => distance(a) - distance(b))[0];
  const usual = { pneumatic: 'air', hydraulic: 'oil', electric: 'electric' } as const;
  return addPart(s, TYPES[near?.medium ?? usual[s.domain]], at);
};
