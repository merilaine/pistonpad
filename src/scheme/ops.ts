import type { Draft } from 'immer';
import { findPart } from '../catalog/index.ts';
import type { Medium, ValveSpec } from '../catalog/types.ts';
import { type Box, GRID_MM, type Point, type Rotation, round, snap, transformPoint } from '../geometry.ts';
import { nextName } from './names.ts';
import { endPlace, isPortEnd, partBox, portsOf, sameEnd } from './parts.ts';
import { followEnds, route, type Segment, segmentsOf, simplify } from './route.ts';
import type { Figure, Line, LineEnd, Node, NodeEnd, PlacedPart, Scheme } from './types.ts';

type D = Draft<Scheme>;

let counter = 0;
/** Short id, unique inside one scheme and between schemes that are merged by copy and paste */
export const newId = (prefix: string): string => {
  counter = (counter + 1) % 46656;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
};

/** All points of a line, with both ends */
export const linePoints = (scheme: Pick<Scheme, 'parts' | 'nodes'>, line: Line): Point[] => {
  const a = endPlace(scheme, line.a);
  const b = endPlace(scheme, line.b);
  return a && b ? [a.at, ...line.points, b.at] : [];
};

const routeFor = (scheme: Scheme, a: LineEnd, b: LineEnd, skip?: string): Point[] => {
  const from = endPlace(scheme, a);
  const to = endPlace(scheme, b);
  if (!from || !to) return [];
  const boxes: Box[] = scheme.parts.map(partBox);
  const segments: Segment[] = scheme.lines
    .filter((l) => l.id !== skip && !sameEnd(l.a, a) && !sameEnd(l.b, a) && !sameEnd(l.a, b) && !sameEnd(l.b, b))
    .flatMap((l) => segmentsOf(linePoints(scheme, l)));
  return route(from, to, boxes, segments);
};

export const previewRoute = (scheme: Scheme, a: LineEnd, to: Point, target?: LineEnd): Point[] => {
  const from = endPlace(scheme, a);
  if (!from) return [];
  if (target) return routeFor(scheme, a, target);
  return route(from, { at: to }, [], []);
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
    // a source starts with the pressure of the whole scheme
    fields: isSource(type) ? { ...def.fields, pressureBar: s.settings.pressureBar } : { ...def.fields },
  });
  return id;
};

/** Splits a line at a point and returns the node put there */
export const splitLine = (s: D, lineId: string, at: Point): string => {
  const line = s.lines.find((l) => l.id === lineId);
  if (!line) return '';
  const points = linePoints(s as Scheme, line as Line);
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

export const canConnect = (scheme: Scheme, a: LineEnd, b: LineEnd): ConnectResult => {
  if (sameEnd(a, b)) return 'same';
  const from = endPlace(scheme, a);
  const to = endPlace(scheme, b);
  if (!from || !to) return 'same';
  if (from.medium !== to.medium) return 'medium';
  const exists = scheme.lines.some((l) => (sameEnd(l.a, a) && sameEnd(l.b, b)) || (sameEnd(l.a, b) && sameEnd(l.b, a)));
  return exists ? 'exists' : 'ok';
};

/**
 * A second line from one port starts at the port itself: the node is put there,
 * so that the lines share one place and the port keeps a single line.
 */
const freeEnd = (s: D, end: LineEnd, at: Point | undefined): LineEnd => {
  if (!isPortEnd(end) || !at) return end;
  const taken = s.lines.find((l) => sameEnd(l.a as LineEnd, end) || sameEnd(l.b as LineEnd, end));
  if (!taken) return end;
  const points = linePoints(s as Scheme, taken as Line);
  const ordered = sameEnd(taken.a as LineEnd, end) ? points : points.toReversed();
  const [first, second] = ordered;
  if (!first || !second) return end;
  const length = Math.hypot(second.x - first.x, second.y - first.y);
  const step = Math.min(GRID_MM, length / 2);
  const cut = {
    x: first.x + ((second.x - first.x) / length) * step,
    y: first.y + ((second.y - first.y) / length) * step,
  };
  return { node: splitLine(s, taken.id, cut) };
};

export const connect = (s: D, a: LineEnd, b: LineEnd, bends: readonly Point[] = []): ConnectResult => {
  const result = canConnect(s as Scheme, a, b);
  if (result !== 'ok') return result;
  const medium = endPlace(s as Scheme, a)?.medium as Medium;
  const from = freeEnd(s, a, endPlace(s as Scheme, a)?.at);
  const to = freeEnd(s, b, endPlace(s as Scheme, b)?.at);
  let points: Point[];
  if (bends.length > 0) {
    const start = endPlace(s as Scheme, from)?.at;
    const end = endPlace(s as Scheme, to)?.at;
    points = start && end ? squareBends(start, bends, end) : [];
  } else {
    points = routeFor(s as Scheme, from, to);
  }
  const id = newId('l');
  s.lines.push({ id, medium, a: from, b: to, points, auto: bends.length === 0, pilot: false });
  for (const end of [from, to]) if (!isPortEnd(end)) slideNode(s, end, id);
  return 'ok';
};

/**
 * A new line may run along the line it was joined to. Then the point moves to the place where they part,
 * so that two lines never lie on top of each other.
 */
const slideNode = (s: D, end: NodeEnd, lineId: string): void => {
  for (let i = 0; i < 6; i++) {
    const node = s.nodes.find((n) => n.id === end.node);
    if (!node) return;
    const old = { x: node.x, y: node.y };
    const from = (l: Line): Point[] => {
      const points = linePoints(s as Scheme, l);
      return sameEnd(l.a, end) ? points : points.toReversed();
    };
    const here = s.lines.filter((l) => sameEnd(l.a as LineEnd, end) || sameEnd(l.b as LineEnd, end));
    const mine = here.find((l) => l.id === lineId);
    const [, p] = mine ? from(mine as Line) : [];
    if (!mine || !p) return;
    const shared = here
      .filter((l) => l !== mine)
      .map((l) => from(l as Line)[1])
      .map((q) => {
        if (!q) return 0;
        const cross = (p.x - old.x) * (q.y - old.y) - (p.y - old.y) * (q.x - old.x);
        const dot = (p.x - old.x) * (q.x - old.x) + (p.y - old.y) * (q.y - old.y);
        if (Math.abs(cross) > 0.01 || dot <= 0) return 0;
        return Math.min(Math.hypot(p.x - old.x, p.y - old.y), Math.hypot(q.x - old.x, q.y - old.y));
      });
    const step = Math.max(0, ...shared);
    if (step < 0.01) return;
    const length = Math.hypot(p.x - old.x, p.y - old.y);
    const paths = here.map((l) => from(l as Line));
    node.x = round(old.x + ((p.x - old.x) / length) * step);
    node.y = round(old.y + ((p.y - old.y) / length) * step);
    here.forEach((l, j) => {
      const inner = simplify([node, ...(paths[j] ?? [])]).slice(1, -1);
      l.points = sameEnd(l.a as LineEnd, end) ? inner : inner.toReversed();
    });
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

/** Runs a change that moves ends of lines, then lets the lines follow */
const withFollowingLines = (s: D, change: () => void, moved?: ReadonlySet<string>): void => {
  const before = new Map(s.lines.map((l) => [l.id, linePoints(s as Scheme, l as Line)]));
  change();
  for (const line of s.lines) {
    const old = before.get(line.id) ?? [];
    const now = linePoints(s as Scheme, line as Line);
    const [oldA, oldB, a, b] = [old[0], old[old.length - 1], now[0], now[now.length - 1]];
    if (!oldA || !oldB || !a || !b) continue;
    const da = { x: a.x - oldA.x, y: a.y - oldA.y };
    const db = { x: b.x - oldB.x, y: b.y - oldB.y };
    const movedA = Math.abs(da.x) + Math.abs(da.y) > 0.001;
    const movedB = Math.abs(db.x) + Math.abs(db.y) > 0.001;
    if (!movedA && !movedB) {
      if (moved && line.auto && touches(line as Line, moved))
        line.points = routeFor(s as Scheme, line.a, line.b, line.id);
      continue;
    }
    if (movedA && movedB && Math.abs(da.x - db.x) + Math.abs(da.y - db.y) < 0.001) {
      line.points = line.points.map((p) => ({ x: round(p.x + da.x), y: round(p.y + da.y) }));
      continue;
    }
    const kept = line.auto ? null : followEnds(a, line.points, b, oldA, oldB);
    line.points = kept ? simplify([a, ...kept, b]).slice(1, -1) : routeFor(s as Scheme, line.a, line.b, line.id);
  }
};

const touches = (line: Line, parts: ReadonlySet<string>): boolean =>
  [line.a, line.b].some((e) => isPortEnd(e) && parts.has(e.part));

/** Nodes whose every line ends at something that moves have to move too */
const nodesBetween = (s: Scheme, ids: ReadonlySet<string>): Set<string> => {
  const moving = new Set(s.nodes.filter((n) => ids.has(n.id)).map((n) => n.id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const node of s.nodes) {
      if (moving.has(node.id)) continue;
      const others = s.lines
        .filter((l) => sameEnd(l.a, { node: node.id }) || sameEnd(l.b, { node: node.id }))
        .map((l) => (sameEnd(l.a, { node: node.id }) ? l.b : l.a));
      const fixed = others.filter((e) => (isPortEnd(e) ? !ids.has(e.part) : !moving.has(e.node) && e.node !== node.id));
      if (others.length > 0 && fixed.length === 0) {
        moving.add(node.id);
        grew = true;
      }
    }
  }
  return moving;
};

/** Moves everything selected; attached lines follow */
export const moveItems = (s: D, ids: ReadonlySet<string>, dx: number, dy: number): void => {
  if (dx === 0 && dy === 0) return;
  const nodes = nodesBetween(s as Scheme, ids);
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

const centreOf = (s: Scheme, ids: ReadonlySet<string>): Point => {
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
  const centre = centreOf(s as Scheme, ids);
  withFollowingLines(
    s,
    () => {
      for (const part of s.parts) {
        if (!ids.has(part.id)) continue;
        const p = transformPoint({ x: part.x - centre.x, y: part.y - centre.y }, rotation, mirror);
        part.x = round(centre.x + p.x);
        part.y = round(centre.y + p.y);
        if (mirror) {
          part.mirrored = !part.mirrored;
          part.rotation = ((360 - part.rotation) % 360) as Rotation;
        }
        part.rotation = ((part.rotation + rotation) % 360) as Rotation;
        part.labelAt = undefined;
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
    },
    new Set([id]),
  );
  const ports = new Set(portsOf(part as PlacedPart).map((p) => p.id));
  const lost = s.lines.filter((l) =>
    [l.a, l.b].some((e) => isPortEnd(e as LineEnd) && 'part' in e && e.part === id && !ports.has(e.port)),
  );
  if (lost.length > 0) deleteItems(s, new Set(lost.map((l) => l.id)));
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
        const first = linePoints(s as Scheme, one as Line);
        const second = linePoints(s as Scheme, two as Line);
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
export const copyItems = (s: Scheme, ids: ReadonlySet<string>): Clip => {
  const nodes = nodesBetween(s, ids);
  const parts = s.parts.filter((p) => ids.has(p.id));
  const has = (e: LineEnd): boolean => (isPortEnd(e) ? ids.has(e.part) : nodes.has(e.node));
  const lines = s.lines.filter((l) => has(l.a) && has(l.b));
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
  for (const part of clip.parts) {
    const id = newId('p');
    ids.set(part.id, id);
    const taken = s.parts.some((p) => p.name === part.name);
    const code = findPart(part.type)?.code ?? '';
    const name =
      names.get(part.name) ??
      (taken && part.name && !code.startsWith('=') ? nextName(s.parts as PlacedPart[], part.type) : part.name);
    names.set(part.name, name);
    s.parts.push({ ...(part as Draft<PlacedPart>), id, name, x: round(part.x + dx), y: round(part.y + dy) });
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
  for (const figure of clip.figures) {
    const id = newId('f');
    s.figures.push({ ...figure, id, x: round(figure.x + dx), y: round(figure.y + dy) });
    made.push(id);
  }
  return made;
};
