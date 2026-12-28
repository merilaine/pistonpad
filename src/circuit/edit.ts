import { type Draft, produce } from 'immer';
import { findPart } from '../catalog/index.ts';
import { isModule } from '../catalog/module.ts';
import type { FieldId, Medium, ValveSpec } from '../catalog/types.ts';
import {
  type Box,
  dirVector,
  GRID_MM,
  type Point,
  type Rotation,
  round,
  samePoint,
  snap,
  transformPoint,
} from '../geometry.ts';
import { nameBox } from './labels.ts';
import { cylinderOf, fillLinks, isCylinder, isSensor, nextPosition, watchesRod } from './links.ts';
import { nextName, pairNames, sensorName } from './names.ts';
import { endPlace, isPortEnd, partBox, portsOf, sameEnd } from './parts.ts';
import { crossesBox, followEnds, route, type Segment, segmentsOf, simplify } from './route.ts';
import type { Circuit, Figure, Line, LineEnd, Node, PlacedPart } from './types.ts';

type D = Draft<Circuit>;

let counter = 0;
/** Short id, unique inside one circuit and between circuits that are merged by copy and paste */
export const newId = (prefix: string): string => {
  counter = (counter + 1) % 46656;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
};

/** All points of a line, with both ends */
export const linePoints = (circuit: Pick<Circuit, 'parts' | 'nodes'>, line: Line): Point[] => {
  const a = endPlace(circuit, line.a);
  const b = endPlace(circuit, line.b);
  return a && b ? [a.at, ...line.points, b.at] : [];
};

const routeFor = (circuit: Circuit, a: LineEnd, b: LineEnd, skip?: string): Point[] => {
  const from = endPlace(circuit, a);
  const to = endPlace(circuit, b);
  if (!from || !to) return [];
  const boxes: Box[] = circuit.parts.map(partBox);
  // a wire does not run through the name beside a symbol
  if (from.medium === 'electric')
    for (const p of circuit.parts) if (p.type.startsWith('el.') && p.name) boxes.push(nameBox(circuit, p));
  const segments: Segment[] = circuit.lines
    .filter((l) => l.id !== skip && !sameEnd(l.a, a) && !sameEnd(l.b, a) && !sameEnd(l.a, b) && !sameEnd(l.b, b))
    .flatMap((l) => segmentsOf(linePoints(circuit, l)));
  return route(from, to, boxes, segments);
};

/** Way of a line that is being drawn. Over a port or a point it is the same line that will stay there */
export const previewRoute = (circuit: Circuit, a: LineEnd, to: Point, target?: LineEnd): Point[] => {
  const from = endPlace(circuit, a);
  if (!from) return [];
  if (!target) return [from.at, ...route(from, { at: to }, [], []), to];
  if (canConnect(circuit, a, target) !== 'ok') return [from.at, ...routeFor(circuit, a, target), to];
  let points: Point[] = [];
  produce(circuit, (d) => {
    const id = join(d, a, target, []);
    const line = d.lines.find((l) => l.id === id);
    if (line) points = linePoints(d as Circuit, line as Line).map((p) => ({ x: p.x, y: p.y }));
  });
  return points;
};

const isSource = (type: string): boolean => /^(air\.(compress|variable-compressor|air-service)|oil\..*pump)/.test(type);

export const addPart = (s: D, type: string, at: Point, rotation: Rotation = 0, mirrored = false): string => {
  const def = findPart(type);
  if (!def) return '';
  const id = newId('p');
  s.parts.push({
    id,
    type,
    x: round(at.x),
    y: round(at.y),
    rotation,
    mirrored,
    name: nextName(s.parts as PlacedPart[], type),
    // a source starts with the pressure of the whole circuit
    fields: isSource(type) ? { ...def.fields, pressureBar: s.settings.pressureBar } : { ...def.fields },
  });
  const part = s.parts[s.parts.length - 1];
  if (part) {
    if (isSensor(part as PlacedPart))
      part.fields.positionPct = nextPosition(s.parts as PlacedPart[], part as PlacedPart);
    fillLinks(s.parts, part);
  }
  return id;
};

/** What two pieces of one wire have in common */
const lookOf = ({ colour, areaMm2, lengthM }: Pick<Line, 'colour' | 'areaMm2' | 'lengthM'>) => ({
  ...(colour ? { colour } : {}),
  ...(areaMm2 ? { areaMm2 } : {}),
  ...(lengthM ? { lengthM } : {}),
});

/** Splits a line at a point and returns the node put there */
export const splitLine = (s: D, lineId: string, at: Point): string => {
  const line = s.lines.find((l) => l.id === lineId);
  if (!line) return '';
  const points = linePoints(s as Circuit, line as Line);
  const cut = nearestOnPath(points, at);
  if (!cut) return '';
  const node: Node = { id: newId('n'), medium: line.medium, x: round(cut.at.x), y: round(cut.at.y) };
  s.nodes.push(node);
  const before = simplify([...points.slice(0, cut.index + 1), node]);
  const after = simplify([node, ...points.slice(cut.index + 1)]);
  const b = line.b;
  line.b = { node: node.id };
  line.points = before.slice(1, -1);
  s.lines.push({
    id: newId('l'),
    medium: line.medium,
    a: { node: node.id },
    b,
    points: after.slice(1, -1),
    auto: line.auto,
    pilot: line.pilot,
    ...lookOf(line),
  });
  return node.id;
};

export const nearestOnPath = (
  points: readonly Point[],
  p: Point,
): { readonly at: Point; readonly index: number; readonly distance: number } | undefined => {
  let best: { at: Point; index: number; distance: number } | undefined;
  segmentsOf(points).forEach(([a, b], index) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length));
    const at = { x: a.x + t * dx, y: a.y + t * dy };
    const distance = Math.hypot(at.x - p.x, at.y - p.y);
    if (!best || distance < best.distance) best = { at, index, distance };
  });
  return best;
};

export type ConnectResult = 'ok' | 'same' | 'medium' | 'exists';

export const canConnect = (circuit: Circuit, a: LineEnd, b: LineEnd): ConnectResult => {
  if (sameEnd(a, b)) return 'same';
  const from = endPlace(circuit, a);
  const to = endPlace(circuit, b);
  if (!from || !to) return 'same';
  if (from.medium !== to.medium) return 'medium';
  const exists = circuit.lines.some(
    (l) => (sameEnd(l.a, a) && sameEnd(l.b, b)) || (sameEnd(l.a, b) && sameEnd(l.b, a)),
  );
  return exists ? 'exists' : 'ok';
};

/** Lines that come to an end */
const linesAt = (s: D, end: LineEnd): Draft<Line>[] =>
  s.lines.filter((l) => sameEnd(l.a as LineEnd, end) || sameEnd(l.b as LineEnd, end));

/** Points of a line counted from one of its ends */
const pointsFrom = (s: D, line: Draft<Line>, end: LineEnd): Point[] => {
  const points = linePoints(s as Circuit, line as Line);
  return sameEnd(line.a as LineEnd, end) ? points : points.toReversed();
};

/**
 * A port keeps a single line: the second one joins the first line right in front of the port.
 * A point that already stands there is taken, so that two points never stand side by side.
 */
const freeEnd = (s: D, end: LineEnd): LineEnd => {
  if (!isPortEnd(end)) return end;
  const [taken] = linesAt(s, end);
  if (!taken) return end;
  const points = pointsFrom(s, taken, end);
  const [first, second] = points;
  if (!first || !second) return end;
  const length = Math.hypot(second.x - first.x, second.y - first.y);
  const other = sameEnd(taken.a as LineEnd, end) ? taken.b : taken.a;
  if (points.length === 2 && 'node' in other && length < 2 * GRID_MM + 0.01) return { node: other.node };
  // a bend right in front of the port is the corner of a common line: the new line goes on from there without a step
  const isCorner = points.length > 2 && length < GRID_MM + 0.01;
  const step = isCorner ? length : Math.min(GRID_MM, length / 2);
  const cut = {
    x: first.x + ((second.x - first.x) / length) * step,
    y: first.y + ((second.y - first.y) / length) * step,
  };
  // two bends can lie at one place: the point that is there already is taken
  const own = new Set(netAt(s, end).flatMap((l) => [l.a, l.b].flatMap((e) => ('node' in e ? [e.node] : []))));
  const near = s.nodes.find((q) => own.has(q.id) && Math.hypot(q.x - cut.x, q.y - cut.y) < 0.9);
  return { node: near?.id ?? splitLine(s, taken.id, cut) };
};

/** All lines that are joined with an end */
const netAt = (s: D, start: LineEnd): Draft<Line>[] => {
  const found = new Set<Draft<Line>>();
  const ends: LineEnd[] = [start];
  for (let end = ends.pop(); end; end = ends.pop()) {
    for (const line of linesAt(s, end)) {
      if (found.has(line)) continue;
      found.add(line);
      for (const next of [line.a, line.b] as LineEnd[]) if (!isPortEnd(next)) ends.push(next);
    }
  }
  return [...found];
};

/**
 * A line goes to a port that has a line already. If the other port looks straight at that line,
 * the new one joins it there: nobody would draw it round to the port itself.
 */
const straightJoin = (s: D, free: LineEnd, busy: LineEnd): LineEnd | undefined => {
  if (!isPortEnd(free) || linesAt(s, free).length > 0) return undefined;
  const from = endPlace(s as Circuit, free);
  const goal = endPlace(s as Circuit, busy);
  if (!from?.dir || !goal) return undefined;
  const v = dirVector(from.dir);
  const boxes = s.parts.filter((p) => p.id !== free.part).map((p) => partBox(p as PlacedPart));
  let best: { line: string; at: Point; length: number } | undefined;
  for (const line of netAt(s, busy)) {
    for (const [p, q] of segmentsOf(linePoints(s as Circuit, line as Line))) {
      const flat = Math.abs(p.y - q.y) < 0.01;
      if (flat === (v.y === 0)) continue;
      const at = flat ? { x: from.at.x, y: p.y } : { x: p.x, y: from.at.y };
      const [low, high] = flat ? [Math.min(p.x, q.x), Math.max(p.x, q.x)] : [Math.min(p.y, q.y), Math.max(p.y, q.y)];
      const along = flat ? at.x : at.y;
      const length = (at.x - from.at.x) * v.x + (at.y - from.at.y) * v.y;
      // not at the very corner of the line, and not in the port itself
      if (along < low + 1 || along > high - 1 || length < GRID_MM - 0.01) continue;
      if (length > Math.abs(goal.at.x - from.at.x) + Math.abs(goal.at.y - from.at.y)) continue;
      if (best && best.length <= length) continue;
      if (boxes.some((b) => crossesBox([from.at, at], b))) continue;
      best = { line: line.id, at, length };
    }
  }
  return best && { node: splitLine(s, best.line, best.at) };
};

/** Puts a new line between two ends and returns its id */
const join = (s: D, a: LineEnd, b: LineEnd, bends: readonly Point[]): string => {
  const medium = endPlace(s as Circuit, a)?.medium as Medium;
  const isBusy = (end: LineEnd): boolean => !isPortEnd(end) || linesAt(s, end).length > 0;
  let [from, to] = [a, b];
  if (bends.length === 0 && isBusy(b)) to = straightJoin(s, a, b) ?? b;
  if (bends.length === 0 && to === b && isBusy(a)) from = straightJoin(s, b, a) ?? a;
  from = freeEnd(s, from);
  to = freeEnd(s, to);
  const [start, end] = [endPlace(s as Circuit, from)?.at, endPlace(s as Circuit, to)?.at];
  const points =
    bends.length > 0 ? (start && end ? squareBends(start, bends, end) : []) : routeFor(s as Circuit, from, to);
  const id = newId('l');
  // a new piece of a wire looks like the wire it is joined to
  const [like] = [from, to].flatMap((e) => (isPortEnd(e) ? [] : linesAt(s, e)));
  s.lines.push({
    id,
    medium,
    a: from,
    b: to,
    points,
    auto: bends.length === 0,
    pilot: false,
    ...(like ? lookOf(like) : {}),
  });
  for (const side of ['a', 'b'] as const) partFromLines(s, id, side);
  cleanNodes(s);
  return id;
};

export const connect = (s: D, a: LineEnd, b: LineEnd, bends: readonly Point[] = []): ConnectResult => {
  const result = canConnect(s as Circuit, a, b);
  if (result === 'ok') join(s, a, b, bends);
  return result;
};

/**
 * A line may run along another line of the same point. Then it begins where they part,
 * so that two lines never lie on top of each other.
 */
const partFromLines = (s: D, lineId: string, side: 'a' | 'b'): void => {
  for (let i = 0; i < 8; i++) {
    const mine = s.lines.find((l) => l.id === lineId);
    const end = mine?.[side] as LineEnd | undefined;
    if (!mine || !end || isPortEnd(end)) return;
    const way = pointsFrom(s, mine, end);
    const [o, p] = way;
    if (!o || !p) return;
    let longest = 0;
    let along: Draft<Line> | undefined;
    for (const other of linesAt(s, end)) {
      const q = other === mine ? undefined : pointsFrom(s, other, end)[1];
      if (!q) continue;
      const cross = (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
      const dot = (p.x - o.x) * (q.x - o.x) + (p.y - o.y) * (q.y - o.y);
      if (Math.abs(cross) > 0.01 || dot <= 0) continue;
      const shared = Math.min(Math.hypot(p.x - o.x, p.y - o.y), Math.hypot(q.x - o.x, q.y - o.y));
      if (shared > longest) [longest, along] = [shared, other];
    }
    if (!along || longest < 0.01) return;
    const length = Math.hypot(p.x - o.x, p.y - o.y);
    const at = {
      x: round(o.x + ((p.x - o.x) / length) * longest),
      y: round(o.y + ((p.y - o.y) / length) * longest),
    };
    // the whole new line lies on the other one: nothing is left to part
    if (way.length === 2 && longest > length - 0.01) return;
    const others = pointsFrom(s, along, end);
    const far = sameEnd(along.a as LineEnd, end) ? along.b : along.a;
    const isWhole = others.length === 2 && samePoint(others[1] ?? o, at);
    if (isWhole && isPortEnd(far as LineEnd)) return;
    const node = isWhole && 'node' in far ? far.node : splitLine(s, along.id, at);
    const rest = simplify([at, ...way.slice(1)]).slice(1, -1);
    mine[side] = { node };
    mine.points = side === 'a' ? rest : rest.toReversed();
  }
};

/** Adds corners between points clicked by hand so that every piece is horizontal or vertical */
export const squareBends = (from: Point, bends: readonly Point[], to: Point): Point[] => {
  const out: Point[] = [from];
  for (const p of [...bends, to]) {
    const last = out[out.length - 1] ?? from;
    if (Math.abs(last.x - p.x) > 0.01 && Math.abs(last.y - p.y) > 0.01) {
      const before = out[out.length - 2];
      const cameVertically = before ? Math.abs(before.x - last.x) < 0.01 : true;
      out.push(cameVertically ? { x: last.x, y: p.y } : { x: p.x, y: last.y });
      if (out.length >= 2 && cameVertically && before) {
        out.pop();
        out.push({ x: p.x, y: last.y });
      }
    }
    out.push(p);
  }
  return simplify(out).slice(1, -1);
};

/**
 * A port has moved, and a straight line goes from it to a point on another line.
 * The point goes along that line, so that the line from the port stays straight.
 */
const slideNodes = (s: D, before: ReadonlyMap<string, readonly Point[]>): void => {
  for (const node of s.nodes) {
    const end: LineEnd = { node: node.id };
    const here = linesAt(s, end);
    if (here.length !== 3) continue;
    const from = (l: Draft<Line>): readonly Point[] => {
      const old = before.get(l.id) ?? [];
      return sameEnd(l.a as LineEnd, end) ? old : old.toReversed();
    };
    for (const mine of here) {
      const [o, p, ...more] = from(mine);
      const [q, r] = here.filter((l) => l !== mine).map((l) => from(l)[1]);
      if (!o || !p || !q || !r || more.length > 0 || !samePoint(o, node)) continue;
      const far = endPlace(s as Circuit, sameEnd(mine.a as LineEnd, end) ? mine.b : mine.a)?.at;
      if (!far || samePoint(far, p)) continue;
      const vertical = Math.abs(p.x - o.x) < 0.01;
      const [k, across] = vertical ? (['x', 'y'] as const) : (['y', 'x'] as const);
      const isBus = Math.abs(q[across] - o[across]) < 0.01 && Math.abs(r[across] - o[across]) < 0.01;
      const [low, high] = [Math.min(q[k], r[k]), Math.max(q[k], r[k])];
      const sameSide = (far[across] - o[across]) * (p[across] - o[across]) > 0;
      if (isBus && sameSide && far[k] > low + 1 && far[k] < high - 1) node[k] = round(far[k]);
      break;
    }
  }
};

/** Runs a change that moves ends of lines, then lets the lines follow */
const withFollowingLines = (
  s: D,
  change: () => void,
  moved?: ReadonlySet<string>,
  before: ReadonlyMap<string, readonly Point[]> = new Map(
    s.lines.map((l) => [l.id, linePoints(s as Circuit, l as Line)]),
  ),
): void => {
  change();
  slideNodes(s, before);
  for (const line of s.lines) {
    const old = before.get(line.id) ?? [];
    const now = linePoints(s as Circuit, line as Line);
    const [oldA, oldB, a, b] = [old[0], old[old.length - 1], now[0], now[now.length - 1]];
    if (!oldA || !oldB || !a || !b) continue;
    const da = { x: a.x - oldA.x, y: a.y - oldA.y };
    const db = { x: b.x - oldB.x, y: b.y - oldB.y };
    const movedA = Math.abs(da.x) + Math.abs(da.y) > 0.001;
    const movedB = Math.abs(db.x) + Math.abs(db.y) > 0.001;
    if (!movedA && !movedB) {
      if (moved && line.auto && touches(line as Line, moved))
        line.points = routeFor(s as Circuit, line.a, line.b, line.id);
      continue;
    }
    if (movedA && movedB && Math.abs(da.x - db.x) + Math.abs(da.y - db.y) < 0.001) {
      line.points = line.points.map((p) => ({ x: round(p.x + da.x), y: round(p.y + da.y) }));
      continue;
    }
    const kept = line.auto ? null : followEnds(a, line.points, b, oldA, oldB);
    line.points = kept ? simplify([a, ...kept, b]).slice(1, -1) : routeFor(s as Circuit, line.a, line.b, line.id);
  }
};

/** Lines of an older drawing come after the ports that stand somewhere else now */
export const followPorts = (s: D, was: (end: LineEnd) => Point | undefined): void => {
  const place = (end: LineEnd): Point | undefined => was(end) ?? endPlace(s as Circuit, end)?.at;
  const before = new Map(
    s.lines.map((l) => {
      const [a, b] = [place(l.a as LineEnd), place(l.b as LineEnd)];
      return [l.id, a && b ? [a, ...l.points, b] : []] as const;
    }),
  );
  withFollowingLines(s, () => undefined, undefined, before);
};

const touches = (line: Line, parts: ReadonlySet<string>): boolean =>
  [line.a, line.b].some((e) => isPortEnd(e) && parts.has(e.part));

/** Nodes whose every line ends at something that moves have to move too */
const nodesBetween = (s: Circuit, ids: ReadonlySet<string>): Set<string> => {
  // begins with all points and drops those that hang on something that stays: a row of points goes as a whole
  const moving = new Set(s.nodes.map((n) => n.id));
  for (let dropped = true; dropped; ) {
    dropped = false;
    for (const l of s.lines) {
      for (const [end, other] of [
        [l.a, l.b],
        [l.b, l.a],
      ] as const) {
        if (isPortEnd(end) || !moving.has(end.node) || ids.has(end.node)) continue;
        if (isPortEnd(other) ? ids.has(other.part) : moving.has(other.node)) continue;
        moving.delete(end.node);
        dropped = true;
      }
    }
  }
  return moving;
};

/** Moves everything selected; attached lines follow */
export const moveItems = (s: D, ids: ReadonlySet<string>, dx: number, dy: number): void => {
  if (dx === 0 && dy === 0) return;
  const nodes = nodesBetween(s as Circuit, ids);
  withFollowingLines(s, () => {
    for (const item of [...s.parts, ...s.figures]) {
      if (!ids.has(item.id)) continue;
      item.x = round(item.x + dx);
      item.y = round(item.y + dy);
    }
    for (const node of s.nodes) {
      if (!nodes.has(node.id)) continue;
      node.x = round(node.x + dx);
      node.y = round(node.y + dy);
    }
  });
};

const centreOf = (s: Circuit, ids: ReadonlySet<string>): Point => {
  const chosen = s.parts.filter((p) => ids.has(p.id));
  const [only] = chosen;
  if (chosen.length === 1 && only) return { x: only.x, y: only.y };
  const xs = chosen.map((p) => p.x);
  const ys = chosen.map((p) => p.y);
  return {
    x: snap((Math.min(...xs) + Math.max(...xs)) / 2, GRID_MM),
    y: snap((Math.min(...ys) + Math.max(...ys)) / 2, GRID_MM),
  };
};

const turnItems = (s: D, ids: ReadonlySet<string>, rotation: Rotation, mirror: boolean): void => {
  if (!s.parts.some((p) => ids.has(p.id))) return;
  const centre = centreOf(s as Circuit, ids);
  withFollowingLines(
    s,
    () => {
      for (const part of s.parts) {
        if (!ids.has(part.id)) continue;
        const p = transformPoint({ x: part.x - centre.x, y: part.y - centre.y }, rotation, mirror);
        part.x = round(centre.x + p.x);
        part.y = round(centre.y + p.y);
        // the terminals of a module are printed on it: it is not turned over
        if (mirror && !isModule(part.type)) {
          part.mirrored = !part.mirrored;
          part.rotation = ((360 - part.rotation) % 360) as Rotation;
        }
        part.rotation = ((part.rotation + rotation) % 360) as Rotation;
      }
    },
    ids,
  );
};

export const rotateItems = (s: D, ids: ReadonlySet<string>): void => turnItems(s, ids, 90, false);
export const mirrorItems = (s: D, ids: ReadonlySet<string>): void => turnItems(s, ids, 0, true);

export const changeValve = (s: D, id: string, valve: ValveSpec): void => {
  const part = s.parts.find((p) => p.id === id);
  if (!part) return;
  withFollowingLines(
    s,
    () => {
      part.valve = valve as Draft<ValveSpec>;
      fillLinks(s.parts, part);
    },
    new Set([id]),
  );
  const ports = new Set(portsOf(part as PlacedPart).map((p) => p.id));
  const lost = s.lines.filter((l) =>
    [l.a, l.b].some((e) => isPortEnd(e as LineEnd) && 'part' in e && e.part === id && !ports.has(e.port)),
  );
  if (lost.length > 0) deleteItems(s, new Set(lost.map((l) => l.id)));
};

/** Changes one value of a part. The lines go with the ports when N moves to the other side */
export const changeField = (s: D, id: string, field: FieldId, value: number): void => {
  const part = s.parts.find((p) => p.id === id);
  if (!part) return;
  const write = (): void => {
    part.fields[field] = value;
  };
  if (field === 'neutralSide') withFollowingLines(s, write, new Set([id]));
  else write();
};

/**
 * Makes another part of the same kind out of one: a break contact out of a make contact. Lines stay at ports that are at
 * the same place. A sensor with a supply of its own is wired in another way: it begins without lines
 */
export const changeType = (s: D, id: string, type: string): void => {
  const part = s.parts.find((p) => p.id === id);
  if (!part || part.type === type || !findPart(type)) return;
  const old = portsOf(part as PlacedPart);
  part.type = type;
  delete part.labels;
  const now = portsOf(part as PlacedPart);
  const hasSupply = (ports: readonly { readonly id: string }[]): boolean => ports.some((p) => p.id === '+');
  const isAlike = hasSupply(old) === hasSupply(now);
  const lost = new Set<string>();
  for (const line of s.lines)
    for (const end of [line.a, line.b]) {
      if (!('part' in end) || end.part !== id) continue;
      const was = old.find((p) => p.id === end.port);
      const same = now.find((p) => was && Math.hypot(p.x - was.x, p.y - was.y) < 0.01);
      if (same && isAlike) end.port = same.id;
      else lost.add(line.id);
    }
  if (lost.size > 0) deleteItems(s, lost);
};

/** Removes items, the lines that lose an end, and points that no longer join three lines */
export const deleteItems = (s: D, ids: ReadonlySet<string>): void => {
  s.parts = s.parts.filter((p) => !ids.has(p.id));
  s.figures = s.figures.filter((f) => !ids.has(f.id));
  s.nodes = s.nodes.filter((n) => !ids.has(n.id));
  const alive = new Set([...s.parts.map((p) => p.id), ...s.nodes.map((n) => n.id)]);
  s.lines = s.lines.filter((l) => !ids.has(l.id) && [l.a, l.b].every((e) => alive.has('part' in e ? e.part : e.node)));
  cleanNodes(s);
};

export const cleanNodes = (s: D): void => {
  for (let again = true; again; ) {
    again = false;
    for (const node of [...s.nodes]) {
      const end: LineEnd = { node: node.id };
      const lines = s.lines.filter((l) => sameEnd(l.a as LineEnd, end) || sameEnd(l.b as LineEnd, end));
      if (lines.length > 2) continue;
      const [one, two] = lines;
      if (one && two && one !== two) {
        const first = linePoints(s as Circuit, one as Line);
        const second = linePoints(s as Circuit, two as Line);
        const head = sameEnd(one.b as LineEnd, end) ? first : first.toReversed();
        const tail = sameEnd(two.a as LineEnd, end) ? second : second.toReversed();
        const a = sameEnd(one.b as LineEnd, end) ? one.a : one.b;
        const b = sameEnd(two.a as LineEnd, end) ? two.b : two.a;
        one.a = a;
        one.b = b;
        one.points = simplify([...head, ...tail.slice(1)]).slice(1, -1);
        s.lines = s.lines.filter((l) => l.id !== two.id);
        if (sameEnd(a as LineEnd, b as LineEnd)) s.lines = s.lines.filter((l) => l.id !== one.id);
      } else {
        const gone = new Set(lines.map((l) => l.id));
        s.lines = s.lines.filter((l) => !gone.has(l.id));
      }
      s.nodes = s.nodes.filter((n) => n.id !== node.id);
      again = true;
      break;
    }
  }
};

/** Moves one piece of a line sideways, as when it is dragged with the mouse */
export const dragSegment = (
  s: D,
  lineId: string,
  original: readonly Point[],
  index: number,
  to: Point,
  step: number,
): void => {
  const line = s.lines.find((l) => l.id === lineId);
  if (!line || original.length < 2) return;
  const points = original.map((p) => ({ ...p }));
  let i = index;
  const last = points.length - 1;
  // the ends stay at their ports: put a corner in front of them
  if (i + 1 === last) {
    const end = points[last];
    if (end) points.push({ ...end });
  }
  if (i === 0) {
    const start = points[0];
    if (start) points.unshift({ ...start });
    i = 1;
  }
  const p = points[i];
  const q = points[i + 1];
  if (!p || !q) return;
  if (Math.abs(p.x - q.x) < 0.01) {
    const x = snap(to.x, step);
    p.x = x;
    q.x = x;
  } else {
    const y = snap(to.y, step);
    p.y = y;
    q.y = y;
  }
  line.points = simplify(points).slice(1, -1);
  line.auto = false;
};

export interface Clip {
  readonly parts: readonly PlacedPart[];
  readonly nodes: readonly Node[];
  readonly lines: readonly Line[];
  readonly figures: readonly Figure[];
}

/** Copies the selected items together with the lines between them */
export const copyItems = (s: Circuit, ids: ReadonlySet<string>): Clip => {
  // a limit switch remembers its cylinder, even when that is the first one on the sheet and was never chosen
  const parts = s.parts
    .filter((p) => ids.has(p.id))
    .map((p) => {
      const cylinder = watchesRod(p) && !p.target ? cylinderOf(s.parts, p) : undefined;
      return cylinder ? { ...p, target: cylinder.id } : p;
    });
  // all lines between the chosen parts, also through points; pieces that lead to nothing are left out
  let lines = s.lines.filter((l) => [l.a, l.b].every((e) => !isPortEnd(e) || ids.has(e.part)));
  let nodes = new Set<string>();
  for (let before = -1; before !== lines.length; ) {
    before = lines.length;
    const count = new Map<string, number>();
    for (const l of lines)
      for (const e of [l.a, l.b]) if (!isPortEnd(e)) count.set(e.node, (count.get(e.node) ?? 0) + 1);
    nodes = new Set([...count].filter(([, n]) => n > 1).map(([id]) => id));
    lines = lines.filter((l) => [l.a, l.b].every((e) => isPortEnd(e) || nodes.has(e.node)));
  }
  return {
    parts,
    nodes: s.nodes.filter((n) => nodes.has(n.id)),
    lines,
    figures: s.figures.filter((f) => ids.has(f.id)),
  };
};

/** Puts copies on the sheet with new ids and new names. Returns the ids of the copies */
export const pasteItems = (s: D, clip: Clip, dx: number, dy: number): string[] => {
  const ids = new Map<string, string>();
  const names = new Map<string, string>();
  const made: string[] = [];
  const groups = new Map<string, string>();
  const groupOf = (old: string): string => {
    const known = groups.get(old) ?? newId('g');
    groups.set(old, known);
    return known;
  };
  // cylinders come first, their limit switches follow them. Contacts come last: they take the new name of their relay
  const isContact = (p: PlacedPart): boolean => (findPart(p.type)?.code ?? '').startsWith('=');
  const rank = (p: PlacedPart): number => (isCylinder(p) ? 0 : isContact(p) ? 2 : 1);
  const inOrder = clip.parts.toSorted((p, q) => rank(p) - rank(q));
  for (const part of clip.parts) ids.set(part.id, newId('p'));
  for (const [old, name] of pairNames(s.parts as PlacedPart[], clip.parts)) names.set(old, name);
  for (const part of inOrder) {
    const id = ids.get(part.id) ?? newId('p');
    const cylinder = watchesRod(part) ? cylinderOf(clip.parts, part) : undefined;
    const named = cylinder && sensorName(part.name, cylinder.name, names.get(cylinder.name));
    if (named && !names.has(part.name) && !s.parts.some((p) => p.name === named)) names.set(part.name, named);
    const taken = s.parts.some((p) => p.name === part.name);
    const code = findPart(part.type)?.code ?? '';
    const name =
      names.get(part.name) ??
      (taken && part.name && !code.startsWith('=') ? nextName(s.parts as PlacedPart[], part.type) : part.name);
    names.set(part.name, name);
    const copy = { ...(part as Draft<PlacedPart>), id, name, x: round(part.x + dx), y: round(part.y + dy) };
    if (part.group) copy.group = groupOf(part.group);
    const target = part.target ?? cylinder?.id;
    if (target) copy.target = ids.get(target) ?? target;
    if (part.coils) {
      const solenoids = new Set(s.parts.flatMap((p) => Object.values(p.coils ?? {})));
      const coils = Object.fromEntries(Object.entries(part.coils).map(([side, n]) => [side, names.get(n ?? '') ?? n]));
      copy.coils = Object.values(coils).some((n) => solenoids.has(n)) ? undefined : coils;
    }
    s.parts.push(copy);
    const placed = s.parts[s.parts.length - 1];
    if (placed) fillLinks(s.parts, placed);
    made.push(id);
  }
  for (const node of clip.nodes) {
    const id = newId('n');
    ids.set(node.id, id);
    s.nodes.push({ ...node, id, x: round(node.x + dx), y: round(node.y + dy) });
  }
  const move = (e: LineEnd): LineEnd =>
    isPortEnd(e) ? { part: ids.get(e.part) ?? e.part, port: e.port } : { node: ids.get(e.node) ?? e.node };
  for (const line of clip.lines) {
    s.lines.push({
      ...line,
      id: newId('l'),
      a: move(line.a),
      b: move(line.b),
      points: line.points.map((p) => ({ x: round(p.x + dx), y: round(p.y + dy) })),
    });
  }
  cleanNodes(s);
  for (const figure of clip.figures) {
    const id = newId('f');
    s.figures.push({
      ...figure,
      id,
      x: round(figure.x + dx),
      y: round(figure.y + dy),
      ...(figure.group ? { group: groupOf(figure.group) } : {}),
    });
    made.push(id);
  }
  return made;
};
