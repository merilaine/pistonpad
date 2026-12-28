import { describe, expect, it } from 'vitest';
import { allParts, groups, partsOfGroup } from '../../src/catalog/index.ts';
import { GRID_MM } from '../../src/geometry.ts';
import { LANGS } from '../../src/i18n/lang.ts';

const onGrid = (v: number): boolean => Math.abs(v / GRID_MM - Math.round(v / GRID_MM)) < 0.01;

describe('catalog', () => {
  it('has 111 pneumatic, 91 hydraulic and 84 electrical parts', () => {
    const count = (domain: string): number =>
      groups.filter((g) => g.domain === domain).reduce((n, g) => n + partsOfGroup(g.id).length, 0);
    expect([count('pneumatic'), count('hydraulic'), count('electric')]).toEqual([111, 91, 84]);
    expect(allParts).toHaveLength(286);
    expect(new Set(allParts.map((p) => p.id)).size).toBe(286);
  });

  it('has a name in every language', () => {
    for (const p of [...allParts, ...groups]) for (const l of LANGS) expect(p.names[l].trim(), p.id).not.toBe('');
  });

  it('keeps every port on the grid, on the edge of the part and with its own id', () => {
    for (const part of allParts) {
      if (part.id !== 'el.wire-mark') expect(part.ports.length, part.id).toBeGreaterThan(0);
      expect(new Set(part.ports.map((p) => p.id)).size, part.id).toBe(part.ports.length);
      for (const p of part.ports) {
        expect(onGrid(p.x) && onGrid(p.y), `${part.id} ${p.id} ${p.x} ${p.y}`).toBe(true);
        const edge = { u: p.y - part.box.y0, d: part.box.y1 - p.y, l: p.x - part.box.x0, r: part.box.x1 - p.x }[p.dir];
        expect(edge, `${part.id} ${p.id}`).toBeLessThan(6.5);
      }
    }
  });

  it('uses only drawing commands that SVG and PDF both know', () => {
    for (const { id, shape } of allParts) {
      for (const d of [shape.d, shape.dashed, shape.solid, shape.body]) {
        expect(d, id).toMatch(/^([MmLlHhVvQqTtAaCcZz][-0-9., ]*)*$/);
        expect(d, id).not.toContain('NaN');
      }
    }
  });
});
