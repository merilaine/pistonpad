import { describe, expect, it } from 'vitest';
import { elementBox, powered } from '../../src/circuit/ladder.ts';
import { inColumns, isStrip, pageFor, pageSize, wholePage } from '../../src/circuit/ladderColumns.ts';
import type { Ladder, LadderElement, LadderWire } from '../../src/circuit/types.ts';

/** Many rungs below each other: two contacts, the second one also bridged from below, and a coil */
const long = (rungs: number): Ladder => {
  const elements: LadderElement[] = [];
  const wires: LadderWire[] = [];
  for (let i = 0; i < rungs; i++) {
    const y = 25 + i * 60;
    const put = (id: string, kind: LadderElement['kind'], x: number, down = 0): void => {
      elements.push({
        id: `${id}${i}`,
        kind,
        block: `${id}${i}`,
        name: id,
        x,
        y: y + down,
        height: 9,
        outY: y + down + 4,
      });
    };
    const join = (from: string, to: string, points: LadderWire['points']): void => {
      wires.push({ from: from && `${from}${i}`, to: `${to}${i}`, pin: '1', points });
    };
    put('a', 'contact', 30);
    put('b', 'contact', 30, 25);
    put('q', 'coil', 80 + (i % 3) * 20);
    join('', 'a', [
      { x: 12, y: y + 4 },
      { x: 30, y: y + 4 },
    ]);
    join('', 'b', [
      { x: 12, y: y + 29 },
      { x: 30, y: y + 29 },
    ]);
    join('a', 'q', [
      { x: 39, y: y + 4 },
      { x: 80, y: y + 4 },
    ]);
    join('b', 'q', [
      { x: 39, y: y + 29 },
      { x: 60, y: y + 29 },
      { x: 60, y: y + 4 },
      { x: 80, y: y + 4 },
    ]);
  }
  return { of: 'x', elements, wires };
};

describe('a long ladder diagram in columns', () => {
  const strip = long(40);
  const page = wholePage(strip);
  const size = pageSize(page);

  it('has the shape of a monitor instead of a strip', () => {
    expect(isStrip(strip)).toBe(true);
    expect(isStrip(long(3))).toBe(false);
    expect(page.rails.length).toBeGreaterThan(2);
    expect(size.widthMm / size.heightMm).toBeGreaterThan(1);
    expect(size.widthMm / size.heightMm).toBeLessThan(2.5);
  });

  it('keeps every symbol and every line, and no line is torn off', () => {
    const before = new Map(strip.elements.map((e) => [e.id, e]));
    const moved = new Map(
      page.elements.map((e) => {
        const old = before.get(e.id);
        return [e.id, { x: e.x - (old?.x ?? 0), y: e.y - (old?.y ?? 0) }];
      }),
    );
    expect(moved.size).toBe(strip.elements.length);
    expect(page.wires).toHaveLength(strip.wires.length);
    const key = (w: LadderWire): string => `${w.from}>${w.to}`;
    const lines = new Map(strip.wires.map((w) => [key(w), w]));
    for (const w of page.wires) {
      const by = moved.get(w.to);
      if (w.from) expect(moved.get(w.from)).toEqual(by);
      const old = lines.get(key(w))?.points ?? [];
      expect(w.points).toEqual(old.map((p) => ({ x: p.x + (by?.x ?? 0), y: p.y + (by?.y ?? 0) })));
      if (!w.from) expect(page.rails.map((r) => r.x)).toContain(w.points[0]?.x);
    }
  });

  it('puts nothing on something else, and the current flows the same way', () => {
    const boxes = page.elements.map(elementBox);
    for (const [i, a] of boxes.entries()) {
      expect(a.x1).toBeLessThan(size.widthMm);
      expect(a.y1).toBeLessThan(size.heightMm);
      for (const b of boxes.slice(i + 1)) expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false);
    }
    const isOn = (id: string): boolean => /[ab]\d*[37]$/.test(id);
    const sorted = (s: ReadonlySet<string>): string[] => [...s].toSorted();
    expect(sorted(powered(page, isOn, true).into)).toEqual(sorted(powered(strip, isOn, true).into));
  });

  it('takes as many columns as have room', () => {
    expect(inColumns(strip, 1).rails).toHaveLength(1);
    expect(pageFor(strip, 100).rails).toHaveLength(1);
    const wide = pageFor(strip, 420);
    expect(wide.rails.length).toBeGreaterThan(1);
    expect(pageSize(wide).widthMm).toBeLessThanOrEqual(420);
  });
});
