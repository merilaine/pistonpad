import type { Medium } from '../catalog/types.ts';
import type { Box, Point } from '../geometry.ts';
import { namePlace } from '../scheme/draw.ts';
import { linePoints, nearestOnPath } from '../scheme/ops.ts';
import { type PlacedPort, partBox, portsOf } from '../scheme/parts.ts';
import type { Figure, Line, Node, PlacedPart, Scheme } from '../scheme/types.ts';

const inside = (p: Point, b: Box, pad = 0): boolean =>
  p.x >= b.x0 - pad && p.x <= b.x1 + pad && p.y >= b.y0 - pad && p.y <= b.y1 + pad;

export const hitPort = (
  scheme: Scheme,
  p: Point,
  radius: number,
  medium?: readonly Medium[],
): PlacedPort | undefined => {
  let best: PlacedPort | undefined;
  let distance = radius;
  for (const part of scheme.parts) {
    if (!inside(p, partBox(part), radius)) continue;
    for (const port of portsOf(part)) {
      if (medium && !medium.includes(port.medium)) continue;
      const d = Math.hypot(port.x - p.x, port.y - p.y);
      if (d <= distance) {
        best = port;
        distance = d;
      }
    }
  }
  return best;
};

export const hitNode = (scheme: Scheme, p: Point, radius: number): Node | undefined =>
  scheme.nodes.find((n) => Math.hypot(n.x - p.x, n.y - p.y) <= radius);

export const hitLine = (
  scheme: Scheme,
  p: Point,
  radius: number,
): { readonly line: Line; readonly at: Point; readonly index: number } | undefined => {
  let best: { line: Line; at: Point; index: number } | undefined;
  let distance = radius;
  for (const line of scheme.lines) {
    const near = nearestOnPath(linePoints(scheme, line), p);
    if (near && near.distance <= distance) {
      best = { line, at: near.at, index: near.index };
      distance = near.distance;
    }
  }
  return best;
};

export const hitPart = (scheme: Scheme, p: Point, pad = 0): PlacedPart | undefined => {
  const under = scheme.parts.filter((part) => inside(p, partBox(part), pad));
  // of several parts take the smallest: a big frame must not hide what lies inside it
  return under.toSorted((a, b) => area(partBox(a)) - area(partBox(b)))[0];
};

const area = (b: Box): number => (b.x1 - b.x0) * (b.y1 - b.y0);

export const hitName = (scheme: Scheme, p: Point): PlacedPart | undefined =>
  scheme.parts.findLast((part) => {
    if (!part.name) return false;
    const at = namePlace(scheme, part);
    const width = part.name.length * 2.2 + 0.6;
    const x0 = at.anchor === 'end' ? at.x - width : at.x - 0.3;
    return inside(p, { x0, x1: x0 + width, y0: at.y - 3, y1: at.y + 0.8 });
  });

export const figureBox = (f: Figure): Box => {
  if (f.kind !== 'text') return { x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.h };
  const rows = f.text.split('\n');
  const width = Math.max(4, ...rows.map((r) => r.length * f.sizeMm * 0.58));
  return { x0: f.x, y0: f.y, x1: f.x + width, y1: f.y + rows.length * f.sizeMm * 1.3 };
};

export const hitFigure = (scheme: Scheme, p: Point, pad: number): Figure | undefined =>
  scheme.figures.findLast((f) => {
    const b = figureBox(f);
    if (!inside(p, b, pad)) return false;
    if (f.kind === 'text' || f.kind === 'image' || f.fill) return true;
    if (f.kind === 'rect') return !inside(p, b, -Math.max(pad, 1));
    // an empty ellipse is taken by its line, not by the middle
    const [rx, ry] = [(b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2];
    const r = Math.hypot((p.x - (b.x0 + b.x1) / 2) / rx, (p.y - (b.y0 + b.y1) / 2) / ry);
    return Math.abs(r - 1) * Math.min(rx, ry) <= Math.max(pad, 1);
  });

export const overlaps = (a: Box, b: Box): boolean => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
