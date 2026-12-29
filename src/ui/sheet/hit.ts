import { isWireMark } from '../../catalog/links.ts';
import type { Medium } from '../../catalog/types.ts';
import { type Commented, commentBox } from '../../circuit/comments.ts';
import { linePoints, nearestOnPath } from '../../circuit/edit.ts';
import { type Mark, marksOf, namePlace, partTexts, textScale } from '../../circuit/labels.ts';
import { isCylinder } from '../../circuit/links.ts';
import { type PlacedPort, partBox, portsOf } from '../../circuit/parts.ts';
import { textBox } from '../../circuit/textFigure.ts';
import type { Circuit, Figure, Line, Node, PlacedPart } from '../../circuit/types.ts';
import { type Box, boxOf, type Point } from '../../geometry.ts';
import type { Lang } from '../../i18n/lang.ts';

const inside = (p: Point, b: Box, pad = 0): boolean =>
  p.x >= b.x0 - pad && p.x <= b.x1 + pad && p.y >= b.y0 - pad && p.y <= b.y1 + pad;

export const hitPort = (
  circuit: Circuit,
  p: Point,
  radius: number,
  medium?: readonly Medium[],
): PlacedPort | undefined => {
  let best: PlacedPort | undefined;
  let distance = radius;
  for (const part of circuit.parts) {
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

export const hitNode = (circuit: Circuit, p: Point, radius: number): Node | undefined =>
  circuit.nodes.find((n) => Math.hypot(n.x - p.x, n.y - p.y) <= radius);

export const hitLine = (
  circuit: Circuit,
  p: Point,
  radius: number,
): { readonly line: Line; readonly at: Point; readonly index: number } | undefined => {
  let best: { line: Line; at: Point; index: number } | undefined;
  let distance = radius;
  for (const line of circuit.lines) {
    const near = nearestOnPath(linePoints(circuit, line), p);
    if (near && near.distance <= distance) {
      best = { line, at: near.at, index: near.index };
      distance = near.distance;
    }
  }
  return best;
};

export const hitPart = (circuit: Circuit, p: Point, pad = 0): PlacedPart | undefined => {
  const under = circuit.parts.filter((part) => inside(p, partBox(part), pad));
  // of several parts take the smallest: a big frame must not hide what lies inside it
  return under.toSorted((a, b) => area(partBox(a)) - area(partBox(b)))[0];
};

const area = (b: Box): number => (b.x1 - b.x0) * (b.y1 - b.y0);

export const hitName = (circuit: Circuit, p: Point): PlacedPart | undefined =>
  circuit.parts.findLast((part) => {
    if (!part.name) return false;
    const at = namePlace(circuit, part);
    const k = textScale(circuit, part);
    const width = part.name.length * 2.2 * k + 0.6;
    const x0 = at.anchor === 'end' ? at.x - width : at.x - 0.3;
    return inside(p, { x0, x1: x0 + width, y0: at.y - 3 * k, y1: at.y + 0.8 });
  });

export const figureBox = (f: Figure): Box => {
  if (f.kind !== 'text') return { x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.h };
  return textBox(f);
};

export const hitFigure = (circuit: Circuit, p: Point, pad: number): Figure | undefined =>
  circuit.figures.findLast((f) => {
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

/** Mark of a limit switch above a cylinder */
export const hitMark = (
  circuit: Circuit,
  p: Point,
  pad: number,
): { readonly cylinder: PlacedPart; readonly mark: Mark } | undefined => {
  for (const cylinder of circuit.parts.filter(isCylinder)) {
    const mark = marksOf(circuit, cylinder).find((m) => {
      const half = Math.max(2, (m.names.join(', ').length * 1.6) / 2);
      const box = boxOf([m.from, m.to, { x: m.text.x - half, y: m.text.y - 2 }, { x: m.text.x + half, y: m.text.y }]);
      return inside(p, box, pad);
    });
    if (mark) return { cylinder, mark };
  }
  return undefined;
};

/** Place of "DBU 0,75" beside the stroke of a mark, undefined when nothing is written there */
const wireMarkText = (circuit: Circuit, mark: PlacedPart, lang: Lang): Box | undefined => {
  const rows = partTexts(circuit, mark, { lang, names: true, portLabels: false });
  if (rows.length === 0) return undefined;
  return boxOf(
    rows.flatMap((r) => [
      { x: r.x, y: r.y - r.size * 0.8 },
      { x: r.x + r.text.length * r.size * 0.62, y: r.y + r.size * 0.1 },
    ]),
  );
};

/** Stroke and text of a mark together */
export const wireMarkBox = (circuit: Circuit, mark: PlacedPart, lang: Lang | undefined): Box => {
  const stroke = partBox(mark);
  const written = lang && wireMarkText(circuit, mark, lang);
  if (!written) return stroke;
  return boxOf(
    [stroke, written].flatMap((b) => [
      { x: b.x0, y: b.y0 },
      { x: b.x1, y: b.y1 },
    ]),
  );
};

/** Mark of a wire: taken by its stroke or by its text. Without a language only the stroke is on the sheet */
export const hitWireMark = (
  circuit: Circuit,
  p: Point,
  pad: number,
  lang: Lang | undefined,
): PlacedPart | undefined => {
  const under = circuit.parts.filter((part) => {
    if (!isWireMark(part.type)) return false;
    const written = lang && wireMarkText(circuit, part, lang);
    return inside(p, partBox(part), pad) || (!!written && inside(p, written, Math.min(pad, 0.6)));
  });
  // marks of wires side by side can touch: the nearest one is meant
  return under.toSorted((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
};

/** A comment that is written on the sheet: the part or the block it belongs to */
export const hitComment = <T extends Commented>(
  list: readonly T[],
  p: Point,
  scale: (of: T) => number,
): T | undefined =>
  list.findLast((of) => {
    const box = commentBox(of, scale(of));
    return box !== undefined && inside(p, box, 0.6);
  });
