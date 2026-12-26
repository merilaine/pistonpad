import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { addPart, connect, linePoints, moveItems } from '../../src/circuit/edit.ts';
import { netsOf, portKey } from '../../src/circuit/nets.ts';
import { portsOf } from '../../src/circuit/parts.ts';
import { segmentsOf } from '../../src/circuit/route.ts';
import { emptyCircuit } from '../../src/circuit/sheet.ts';
import type { Circuit } from '../../src/circuit/types.ts';

/** Length of the places where two lines lie on top of each other */
const overlaps = (c: Circuit): number => {
  const all = c.lines.flatMap((l) => segmentsOf(linePoints(c, l)));
  let sum = 0;
  all.forEach(([p, q], i) => {
    for (const [r, t] of all.slice(i + 1)) {
      const vertical = Math.abs(p.x - q.x) < 0.01;
      if (vertical !== Math.abs(r.x - t.x) < 0.01) continue;
      const [k, m] = vertical ? (['y', 'x'] as const) : (['x', 'y'] as const);
      if (Math.abs(p[m] - r[m]) > 0.01) continue;
      const shared =
        Math.min(Math.max(p[k], q[k]), Math.max(r[k], t[k])) - Math.max(Math.min(p[k], q[k]), Math.min(r[k], t[k]));
      if (shared > 0.01) sum += shared;
    }
  });
  return sum;
};

const nearestNodes = (c: Circuit): number =>
  Math.min(Infinity, ...c.nodes.flatMap((a, i) => c.nodes.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));

const isSquare = (c: Circuit): boolean =>
  c.lines.every((l) =>
    segmentsOf(linePoints(c, l)).every(([p, q]) => Math.abs(p.x - q.x) < 0.01 || Math.abs(p.y - q.y) < 0.01),
  );

const orders = <T>(list: readonly T[]): T[][] =>
  list.length < 2 ? [[...list]] : list.flatMap((x, i) => orders(list.filter((_, j) => j !== i)).map((o) => [x, ...o]));

describe('several lines that come to one port', () => {
  const start = (order: readonly (readonly [string, string])[]) => {
    const ids: Record<string, string> = {};
    const circuit = produce(emptyCircuit('hydraulic', '', 'en'), (s) => {
      ids.cylinder = addPart(s, 'oil.double-acting-cylinder', { x: 90, y: 55 });
      ids.valve = addPart(s, 'oil.3-n-way-valve-configurable', { x: 77.5, y: 95 });
      ids.pump = addPart(s, 'oil.fixed-displacement-pump', { x: 52.5, y: 125 });
      ids.tank = addPart(s, 'oil.reservoir', { x: 97.5, y: 152.5 });
      for (const [part, port] of order) connect(s, { part: ids[part] ?? '', port }, { part: ids.tank, port: '1' });
    });
    return { circuit, ids };
  };
  const three = [
    ['pump', 'T'],
    ['cylinder', 'rod'],
    ['valve', '3'],
  ] as const;

  it('meet without points side by side and without lines on top of each other', () => {
    for (const order of orders(three)) {
      const { circuit } = start(order);
      expect(overlaps(circuit)).toBe(0);
      expect(nearestNodes(circuit)).toBeGreaterThan(2.4);
      expect(circuit.nodes.length).toBeLessThanOrEqual(2);
      expect(netsOf(circuit).filter((n) => n.lines.length > 0)).toHaveLength(1);
    }
  });

  it('a line goes straight down to the line it meets', () => {
    const { circuit, ids } = start(three);
    const line = circuit.lines.find((l) => [l.a, l.b].some((e) => 'part' in e && e.part === ids.valve));
    expect(line && linePoints(circuit, line)).toEqual([
      { x: 85, y: 102.5 },
      { x: 85, y: 142.5 },
    ]);
  });

  it('stays straight when the valve moves along it', () => {
    const { circuit, ids } = start(three);
    const moved = produce(circuit, (s) => moveItems(s, new Set([ids.valve ?? '']), -7.5, 0));
    const line = moved.lines.find((l) => [l.a, l.b].some((e) => 'part' in e && e.part === ids.valve));
    expect(line?.points).toEqual([]);
    expect(isSquare(moved)).toBe(true);
    expect(overlaps(moved)).toBe(0);
  });
});

describe('random circuits', () => {
  it('stay joined, right-angled and without points side by side', () => {
    let seed = 7;
    const random = (n: number): number => {
      seed = (seed * 16807) % 2147483647;
      return seed % n;
    };
    const types = [
      'air.double-acting-cylinder',
      'air.5-2-way-impulse-valve-pneumatic',
      'air.compressed-air-supply',
      'air.shuttle-valve-or',
      'air.pressure-gauge',
      'air.3-2-way-valve-with-pushbutton',
    ];
    let piles = 0;
    let lines = 0;
    for (let round = 0; round < 60; round++) {
      const parent = new Map<string, string>();
      const root = (k: string): string => {
        const up = parent.get(k) ?? k;
        return up === k ? k : root(up);
      };
      let circuit = emptyCircuit('pneumatic', '', 'en');
      circuit = produce(circuit, (s) => {
        for (let i = 0; i < 9; i++)
          addPart(s, types[random(types.length)] ?? '', { x: 40 + (i % 3) * 75, y: 40 + Math.floor(i / 3) * 50 });
        const ports = s.parts.flatMap((p) => portsOf(p as never).map((q) => ({ part: p.id, port: q.id })));
        for (let i = 0; i < 14; i++) {
          const [a, b] = [ports[random(ports.length)], ports[random(ports.length)]];
          if (!a || !b || connect(s, a, b) !== 'ok') continue;
          parent.set(root(portKey(a.part, a.port)), root(portKey(b.part, b.port)));
        }
      });
      const check = (c: Circuit): void => {
        const nets = netsOf(c);
        const netOf = new Map(nets.flatMap((n, i) => n.ends.map((e) => [e, i] as const)));
        const keys = c.parts.flatMap((p) => portsOf(p).map((q) => portKey(p.id, q.id)));
        for (const a of keys) for (const b of keys) expect(netOf.get(a) === netOf.get(b)).toBe(root(a) === root(b));
        expect(isSquare(c)).toBe(true);
      };
      check(circuit);
      if (nearestNodes(circuit) < 0.9) piles++;
      lines += circuit.lines.length;
      const first = circuit.parts[random(9)]?.id ?? '';
      check(produce(circuit, (s) => moveItems(s, new Set([first]), 10, 12.5)));
    }
    expect(lines).toBeGreaterThan(600);
    expect(piles).toBeLessThanOrEqual(2);
  });
});
