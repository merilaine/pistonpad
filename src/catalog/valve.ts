import { type Box, type Point, UNITS_PER_GRID } from '../geometry.ts';
import type { Actuator, Flow, Medium, PortDef, Shape, ValveKind, ValveSpec, VentKind } from './types.ts';

const n = (v: number): string => String(Math.round(v * 100) / 100);
const line = (...points: readonly Point[]): string => `M${points.map((p) => `${n(p.x)} ${n(p.y)}`).join('L')}`;
const circle = (x: number, y: number, r: number): string =>
  `M${n(x + r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1-${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0`;

const arrow = (from: Point, to: Point, size: number): string => {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  const wing = (k: number): Point => ({ x: to.x - size * Math.cos(a + k), y: to.y - size * Math.sin(a + k) });
  return line(from, to) + line(wing(0.42), to, wing(-0.42));
};

/** Width that each way of operating the valve takes beside the body */
export const ACTUATOR_WIDTH: Readonly<Record<Actuator, number>> = {
  spr: 11,
  sprs: 0,
  sol: 15,
  prop: 13,
  pil: 13,
  int: 8,
  air: 12,
  amp: 15,
  thr: 9,
  push: 11,
  sel: 13,
  dome: 12,
  domeD: 14,
  lev: 15,
  levD: 15,
  ped: 14,
  pedD: 14,
  rol: 14,
  idl: 16,
  idr: 16,
  mag: 11,
  plu: 9,
};

/** The two ports of an arrow "1>2" or "1<>2", which points both ways */
export const arrowEnds = (token: string): readonly [string, string] | undefined => {
  const [, a, b] = /^(\w)<?>(\w)$/.exec(token) ?? [];
  return a && b ? [a, b] : undefined;
};

/** The same arrow turned: there, back, both ways, there again */
export const turnArrow = (token: string): string => {
  const [a, b] = arrowEnds(token) ?? [];
  if (!a || !b) return token;
  // the smaller name stands first in an arrow with two heads, so three clicks bring the first arrow back
  if (token.includes('<')) return `${a}>${b}`;
  return a < b ? `${b}>${a}` : `${b}<>${a}`;
};

/** What a position joins, without the way its arrows point */
export const joinsOf = (cell: string): string =>
  cell
    .split(' ')
    .map((token) => arrowEnds(token)?.toSorted().join('>') ?? token)
    .toSorted()
    .join(' ');

/** Port places: symbol units on the sheet, where every port is on the grid, and parts of the width in the library */
interface Layout {
  readonly cell: number;
  readonly top: Readonly<Record<string, number>>;
  readonly bottom: Readonly<Record<string, number>>;
}
const SHEET: Readonly<Record<ValveKind, Layout>> = {
  '2': { cell: 24, top: { 2: 12 }, bottom: { 1: 12 } },
  '3': { cell: 24, top: { 2: 6 }, bottom: { 1: 6, 3: 18 } },
  '4': { cell: 24, top: { 4: 6, 2: 18 }, bottom: { 1: 6, 3: 18 } },
  // every position is a square, as in ISO 1219. Only the one with four ports on a side needs a grid step more
  '5': { cell: 24, top: { 4: 6, 2: 18 }, bottom: { 5: 6, 1: 12, 3: 18 } },
  '6': { cell: 24, top: { 4: 6, 2: 12, 6: 18 }, bottom: { 3: 6, 1: 12, 5: 18 } },
  '8': { cell: 30, top: { a: 6, b: 12, c: 18, d: 24 }, bottom: { e: 6, f: 12, g: 18, h: 24 } },
};
const THUMB: Readonly<Record<ValveKind, Omit<Layout, 'cell'>>> = {
  '2': { top: { 2: 0.5 }, bottom: { 1: 0.5 } },
  '3': { top: { 2: 0.36 }, bottom: { 1: 0.36, 3: 0.74 } },
  '4': { top: { 4: 0.3, 2: 0.7 }, bottom: { 1: 0.3, 3: 0.7 } },
  '5': { top: { 4: 0.2, 2: 0.8 }, bottom: { 5: 0.2, 1: 0.5, 3: 0.8 } },
  '6': { top: { 4: 0.2, 2: 0.5, 6: 0.8 }, bottom: { 3: 0.2, 1: 0.5, 5: 0.8 } },
  '8': { top: { a: 0.14, b: 0.38, c: 0.62, d: 0.86 }, bottom: { e: 0.14, f: 0.38, g: 0.62, h: 0.86 } },
};
const OIL_LABEL: Readonly<Record<string, string>> = { 1: 'P', 2: 'B', 3: 'T', 4: 'A', 5: 'R' };

const HALF = 12; // half of the body height, 2 grid steps
const STUB = 6;

/** Left and right edge of the body on the sheet, symbol units. The left one is always on the grid */
export const bodyEdges = (spec: Pick<ValveSpec, 'ports' | 'cells'>): readonly [number, number] => {
  const width = spec.cells.length * SHEET[spec.ports].cell;
  const left = -Math.ceil(width / 2 / UNITS_PER_GRID) * UNITS_PER_GRID;
  return [left, left + width];
};

/** Way of operating a valve, drawn outwards from the edge of the body. "k" makes it smaller when several share a side */
export const drawActuator = (
  kind: Actuator,
  edge: number,
  side: -1 | 1,
  yc: number,
  k = 1,
): { d: string; solid: string } => {
  const p = (u: number, v: number): Point => ({ x: edge + side * u * k, y: yc + v * k });
  const ring = (u: number, v: number, r: number): string => circle(p(u, v).x, p(u, v).y, r * k);
  /** Upper bar with a notch: it stays where it was put */
  const notch = (end: number): string =>
    l([0, -2.5], [3, -2.5], [4.5, 0.3], [6, -2.5], [7.5, 0.3], [9, -2.5], [end, -2.5]);
  const l = (...uv: readonly (readonly [number, number])[]): string => line(...uv.map(([u, v]) => p(u, v)));
  const box = (w: number, h = 6.5): string => l([0, -h], [w, -h], [w, h], [0, h], [0, -h]);
  const q = (a: readonly [number, number], c: readonly [number, number], b: readonly [number, number]): string => {
    const [s, m, e] = [p(...a), p(...c), p(...b)];
    return `M${n(s.x)} ${n(s.y)}Q${n(m.x)} ${n(m.y)} ${n(e.x)} ${n(e.y)}`;
  };
  switch (kind) {
    case 'spr':
      return { d: l([0, 0], [1.3, -5], [3.7, 5], [6, -5], [8.4, 5], [10.4, -3]), solid: '' };
    case 'sprs':
      return { d: l([0, -13], [1, -16], [3, -10], [5, -16], [7, -10], [9, -16], [10, -13]), solid: '' };
    case 'sol':
      return { d: box(15, 5) + (side < 0 ? l([15, 5], [0, -5]) : l([0, 5], [15, -5])), solid: '' };
    case 'prop':
      return {
        d: box(13) + l([13, 6.5], [0, -6.5]) + arrow(p(side > 0 ? 2 : 11, 9), p(side > 0 ? 11 : 2, -10), 4 * k),
        solid: '',
      };
    case 'pil':
      return { d: l([0, 0], [6.5, -4], [6.5, 4], [0, 0]) + l([6.5, 0], [13, 0]), solid: '' };
    case 'int':
      return { d: box(8, 5) + l([1.5, 0], [6.5, -3.5], [6.5, 3.5], [1.5, 0]), solid: '' };
    case 'air':
      return { d: box(12) + l([2, 0], [9, -4], [9, 4], [2, 0]), solid: '' };
    case 'amp':
      return {
        d:
          box(15) +
          l([7.5, -6.5], [7.5, 6.5]) +
          l([1.5, 0], [5.5, -3], [5.5, 3], [1.5, 0]) +
          l([9, 0], [13, -3], [13, 3], [9, 0]),
        solid: '',
      };
    case 'thr':
      return { d: box(9) + q([1.5, -4], [4.5, -1], [7.5, -4]) + q([1.5, 4], [4.5, 1], [7.5, 4]), solid: '' };
    case 'push':
      return { d: l([0, -2.5], [10, -2.5]) + l([0, 2.5], [10, 2.5]) + l([10, -6.5], [10, 6.5]), solid: '' };
    case 'sel':
      return {
        d: l([0, 2.5], [12, 2.5]) + notch(12) + l([12, -6], [12, 6]),
        solid: '',
      };
    case 'dome':
    case 'domeD': {
      const u = kind === 'dome' ? 8 : 10.5;
      return {
        d:
          (kind === 'dome' ? l([0, -2.5], [u, -2.5]) : notch(u)) +
          l([0, 2.5], [u, 2.5]) +
          l([u, -6], [u, 6]) +
          q([u, -6], [u + 6.5, 0], [u, 6]),
        solid: '',
      };
    }
    case 'levD':
      return { d: notch(10.4) + l([0, 2.5], [10, 2.5]) + l([9, 4.5], [13, -9]) + ring(13.5, -10.6, 1.7), solid: '' };
    case 'ped':
    case 'pedD':
      return {
        d: (kind === 'ped' ? l([0, -2.5], [10.4, -2.5]) : notch(10.4)) + l([0, 2.5], [9, 2.5]) + l([8, 6], [13, -8.5]),
        solid: '',
      };
    case 'lev':
      return {
        d: l([0, -2.5], [8.2, -2.5]) + l([0, 2.5], [10, 2.5]) + l([9, 4.5], [13, -9]) + ring(13.5, -10.6, 1.7),
        solid: '',
      };
    case 'rol':
      return {
        d: l([0, -2.5], [8.5, -2.5]) + l([0, 2.5], [8.5, 2.5]) + ring(10.6, 0, 3.3),
        solid: '',
      };
    case 'idl':
    case 'idr':
      return {
        d:
          l([0, -2.5], [5.5, -2.5], [11, -9]) +
          l([0, 2.5], [7, 2.5], [13.5, -5.3]) +
          l([6.3, -6], [6.3, 6]) +
          ring(13.4, -9, 2.8) +
          // the arrow shows in which direction of the rod it works
          (kind === 'idl' ? arrow(p(5, -12.5), p(10, -12.5), 2.6 * k) : arrow(p(10, -12.5), p(5, -12.5), 2.6 * k)),
        solid: '',
      };
    case 'mag':
      return { d: box(11), solid: `${l([5, -6.5], [11, -6.5], [11, 6.5], [5, 6.5])}z` };
    case 'plu': {
      const [a, b, c, e, f] = [p(0, -3), p(5.5, -3), p(9, 0), p(5.5, 3), p(0, 3)];
      return {
        d: `M${n(a.x)} ${n(a.y)}L${n(b.x)} ${n(b.y)}Q${n(c.x)} ${n(c.y)} ${n(e.x)} ${n(e.y)}L${n(f.x)} ${n(f.y)}`,
        solid: '',
      };
    }
  }
};

/** Fitting of an exhaust port, drawn down from the point (x, y) */
export const drawVent = (kind: VentKind, x: number, y: number): string => {
  const triangle = (top: number, w: number, h: number): string =>
    `${line({ x: x - w / 2, y: top }, { x: x + w / 2, y: top }, { x, y: top + h })}z`;
  const stem = (length: number): string => line({ x, y }, { x, y: y + length });
  switch (kind) {
    case 'air':
      return triangle(y, 6.4, 5.5);
    case 'thread':
      return stem(3) + triangle(y + 3, 6.4, 5.5);
    case 'plug':
      return (
        stem(8) +
        line({ x: x - 2.4, y: y + 5.6 }, { x: x + 2.4, y: y + 10.4 }) +
        line({ x: x + 2.4, y: y + 5.6 }, { x: x - 2.4, y: y + 10.4 })
      );
    case 'pipe':
      return stem(STUB);
    default: {
      const box = `${line({ x: x - 3.4, y: y + 2.5 }, { x: x + 3.4, y: y + 2.5 }, { x: x + 3.4, y: y + 10.5 }, { x: x - 3.4, y: y + 10.5 })}z`;
      const inside =
        line({ x: x - 3.4, y: y + 5 }, { x: x - 0.4, y: y + 5 }) +
        line({ x: x + 3.4, y: y + 8 }, { x: x + 0.4, y: y + 8 });
      const needle = kind === 'throttled' ? arrow({ x: x - 5, y: y + 11 }, { x: x + 5.4, y: y + 1.6 }, 3) : '';
      return stem(2.5) + box + inside + triangle(y + 10.5, 5.2, 4.5) + needle;
    }
  }
};

/** Fitting of a port: the one chosen by the user or the one from the catalog */
export const ventOf = (spec: ValveSpec, port: string): VentKind | undefined =>
  spec.vents?.[port] ?? (spec.exhaust?.includes(port) ? 'thread' : undefined);

/** A piece beside the body: it is pressed or squeezed against the edge while the valve works */
export interface ActuatorPiece {
  readonly kind: Actuator;
  readonly d: string;
  readonly solid: string;
  /** Edge the piece leans on and the side it grows to */
  readonly edge: number;
  readonly sign: -1 | 1;
  /** Height of its middle line */
  readonly y: number;
  /** 1 is full size, less when several pieces share the side */
  readonly k: number;
}

/** The symbol taken apart for the simulation: ports stay, the body with its positions slides */
export interface ValvePieces {
  /** Number of positions and the width of one */
  readonly count: number;
  readonly cell: number;
  readonly rest: number;
  readonly still: Shape;
  readonly body: Shape;
  readonly left: readonly ActuatorPiece[];
  readonly right: readonly ActuatorPiece[];
  /** Tips of the exhaust fittings: the air comes out there */
  readonly vents: readonly { readonly port: string; readonly x: number; readonly y: number }[];
}

export interface BuiltValve {
  readonly shape: Shape;
  readonly pieces: ValvePieces;
  /** Symbol units */
  readonly box: Box;
  /** Symbol units */
  readonly ports: readonly PortDef[];
  readonly flows: readonly Flow[];
}

/** Which position the valve stands in when nothing operates it */
export const restPosition = (spec: ValveSpec): number =>
  spec.rest ?? (spec.cells.length === 2 ? 1 : Math.floor(spec.cells.length / 2));

const IN_A_ROW: readonly Actuator[] = ['int', 'amp', 'thr'];

/** Pieces of a side one above another. A pilot stage stands in one row with what comes after it */
const rowsOf = (side: readonly Actuator[]): Actuator[][] => {
  const rows: Actuator[][] = [[]];
  for (const kind of side) {
    if (kind === 'sprs') continue;
    rows.at(-1)?.push(kind);
    if (!IN_A_ROW.includes(kind)) rows.push([]);
  }
  return rows.filter((r) => r.length > 0);
};

/** Room for one row at full size, symbol units */
const ROW_HEIGHT = 13.5;

export const buildValve = (spec: ValveSpec, medium: Medium, compact = false): BuiltValve => {
  const count = spec.cells.length;
  /** How high the room for the rows is, and how much smaller everything is drawn in it */
  const room = (side: readonly Actuator[]): { rows: Actuator[][]; top: number; step: number; k: number } => {
    const rows = rowsOf(side);
    const top = side.includes('sprs') ? -HALF + 7 : -HALF;
    const step = (HALF - top) / Math.max(1, rows.length);
    return { rows, top, step, k: rows.length > 1 ? Math.min(1, step / ROW_HEIGHT) : 1 };
  };
  const width = (side: readonly Actuator[]): number => {
    const { rows, k } = room(side);
    return Math.max(0, ...rows.map((r) => k * r.reduce((sum, a) => sum + ACTUATOR_WIDTH[a], 0)));
  };
  const lw = width(spec.left);
  const rw = width(spec.right);
  const sheet = SHEET[spec.ports];
  const cell = compact ? Math.min(spec.proportional ? 21 : 24, (92 - lw - rw) / count) : sheet.cell;
  const scale = (r: Readonly<Record<string, number>>): [string, number][] =>
    Object.entries(r).map(([k, v]) => [k, compact ? v * cell : v]);
  const layout = compact ? THUMB[spec.ports] : sheet;
  const top = scale(layout.top);
  const bottom = scale(layout.bottom);
  const [x0, x1] = compact ? [(-count * cell) / 2, (count * cell) / 2] : bodyEdges(spec);
  const rest = restPosition(spec);
  const head = Math.min(5, cell * 0.2);
  const bar = Math.min(2.2, cell * 0.085);

  let d = line({ x: x0, y: -HALF }, { x: x1, y: -HALF }, { x: x1, y: HALF }, { x: x0, y: HALF });
  d += 'z';
  let still = '';
  let dashed = '';
  const pieces: Record<'left' | 'right', ActuatorPiece[]> = { left: [], right: [] };
  const flows: Flow[] = [];
  for (let i = 1; i < count; i++) d += line({ x: x0 + i * cell, y: -HALF }, { x: x0 + i * cell, y: HALF });

  spec.cells.forEach((text, i) => {
    const at = new Map<string, Point>();
    for (const [k, v] of top) at.set(k, { x: x0 + i * cell + v, y: -HALF });
    for (const [k, v] of bottom) at.set(k, { x: x0 + i * cell + v, y: HALF });
    const get = (k: string): Point => at.get(k) ?? { x: 0, y: 0 };
    for (const token of text.split(' ').filter(Boolean)) {
      let part = '';
      let ports: string[] = [];
      const ends = arrowEnds(token);
      if (ends) {
        ports = [...ends];
        const [a, b] = [get(ends[0]), get(ends[1])];
        part = arrow(a, b, head) + (token.includes('<') ? arrow(b, a, head) : '');
      } else if (token.includes('~')) {
        ports = token.split('~');
        const points = ports.map(get);
        const xs = points.map((p) => p.x);
        part =
          line({ x: Math.min(...xs), y: 0 }, { x: Math.max(...xs), y: 0 }) +
          points.map((p) => line(p, { x: p.x, y: 0 })).join('');
      } else if (token.includes('=')) {
        ports = token.split('=');
        const [a, b] = [get(ports[0] ?? ''), get(ports[1] ?? '')];
        part = line(a, { x: a.x, y: a.y - 8 }, { x: b.x, y: b.y - 8 }, b);
      } else {
        const p = get(token[0] ?? '');
        const k = p.y < 0 ? 5 : -5;
        part = line(p, { x: p.x, y: p.y + k }) + line({ x: p.x - bar, y: p.y + k }, { x: p.x + bar, y: p.y + k });
      }
      d += part;
      if (i === rest && ports.length > 1) flows.push({ ports, d: part });
    }
  });

  const ports: PortDef[] = [];
  const addPort = (id: string, x: number, y: number, dir: PortDef['dir'], label = id): void => {
    ports.push({
      id,
      label: medium === 'oil' ? (label === '2' && Number(spec.ports) < 4 ? 'A' : (OIL_LABEL[label] ?? label)) : label,
      x,
      y,
      dir,
      medium,
    });
  };
  const stub = compact ? 9 : STUB;
  let ventDepth = 0;
  const vents: { port: string; x: number; y: number }[] = [];
  for (const [k, v] of top) {
    const x = x0 + rest * cell + v;
    still += line({ x, y: -HALF }, { x, y: -HALF - stub });
    addPort(k, x, -HALF - stub, 'u');
  }
  for (const [k, v] of bottom) {
    const x = x0 + rest * cell + v;
    const vent = ventOf(spec, k);
    if (vent && vent !== 'pipe') {
      still += drawVent(vent, x, HALF);
      const depth = vent === 'silencer' || vent === 'throttled' ? 15 : vent === 'plug' ? 10.4 : 8.5;
      ventDepth = Math.max(ventDepth, depth);
      vents.push({ port: k, x, y: HALF + (vent === 'air' ? 5.5 : depth) });
      continue;
    }
    still += line({ x, y: HALF }, { x, y: HALF + stub });
    addPort(k, x, HALF + stub, 'd');
    if (spec.restrictor && k === '3') {
      still += `M${n(x - 3.7)} ${n(HALF + 2)}q3 2.5 0 5M${n(x + 3.7)} ${n(HALF + 2)}q-3 2.5 0 5`;
    }
  }

  const drop = spec.left.includes('sprs') || spec.right.includes('sprs') ? (compact ? 5 : 6) : 0;
  const box = { x0: x0 - lw, y0: -HALF - stub, x1: x1 + rw, y1: HALF + Math.max(stub, ventDepth) };
  for (const [name, edge, sign] of [
    ['left', x0, -1],
    ['right', x1, 1],
  ] as const) {
    const side = spec[name];
    const { rows, top, step, k } = room(side);
    if (side.includes('sprs')) {
      const y = rows.length > 1 ? 1 : drop;
      pieces[name].push({ kind: 'sprs', ...drawActuator('sprs', edge, sign, y), edge, sign, y, k: 1 });
      if (sign < 0) box.x0 = Math.min(box.x0, edge - 10);
      else box.x1 = Math.max(box.x1, edge + 10);
    }
    rows.forEach((row, i) => {
      const yc = rows.length > 1 ? top + step * (i + 0.5) : side.includes('sprs') ? drop : 0;
      let e = edge;
      for (const kind of row) {
        pieces[name].push({ kind, ...drawActuator(kind, e, sign, yc, k), edge: e, sign, y: yc, k });
        e += sign * ACTUATOR_WIDTH[kind] * k;
        if (kind === 'pil' && !compact) {
          const outer = Math.ceil((Math.abs(e) - 0.01) / UNITS_PER_GRID) * UNITS_PER_GRID * sign;
          // the port stands on the grid also when its row does not
          const y = Math.round(yc / UNITS_PER_GRID) * UNITS_PER_GRID;
          still +=
            line({ x: e, y: yc }, { x: outer, y: yc }) + (y === yc ? '' : line({ x: outer, y: yc }, { x: outer, y }));
          const five = Number(spec.ports) >= 4;
          addPort(
            sign < 0 ? 'L' : 'R',
            outer,
            y,
            sign < 0 ? 'l' : 'r',
            sign < 0 ? (five ? '14' : '12') : five ? '12' : '10',
          );
          if (sign < 0) box.x0 = Math.min(box.x0, outer);
          else box.x1 = Math.max(box.x1, outer);
        }
        if (['lev', 'levD', 'idl', 'idr'].includes(kind)) box.y0 = Math.min(box.y0, yc - 13 * k);
      }
    });
    if (spec.externalPilot) {
      const x = edge + sign * (compact ? 4 : 6);
      dashed += line({ x, y: 5 }, { x, y: HALF + stub });
      if (!compact) addPort(sign < 0 ? 'XL' : 'XR', x, HALF + stub, 'd', sign < 0 ? '14' : '12');
    }
  }
  if (spec.proportional) {
    d += line({ x: x0, y: -HALF - 3 }, { x: x1, y: -HALF - 3 }) + line({ x: x0, y: HALF + 3 }, { x: x1, y: HALF + 3 });
  }
  const body = `${line({ x: x0, y: -HALF }, { x: x1, y: -HALF }, { x: x1, y: HALF }, { x: x0, y: HALF })}z`;
  const all = [...pieces.left, ...pieces.right];
  return {
    shape: {
      d: d + still + all.map((p) => p.d).join(''),
      dashed,
      solid: all.map((p) => p.solid).join(''),
      body,
    },
    pieces: {
      count,
      cell,
      rest,
      still: { d: still, dashed, solid: '', body: '' },
      body: { d, dashed: '', solid: '', body },
      ...pieces,
      vents,
    },
    box,
    ports,
    flows,
  };
};
