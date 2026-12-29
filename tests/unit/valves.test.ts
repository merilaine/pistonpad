import { readFileSync } from 'node:fs';
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { groups } from '../../src/catalog/index.ts';
import type { ValveKind, ValveSpec } from '../../src/catalog/types.ts';
import { arrowEnds, bodyEdges, buildValve, joinsOf, turnArrow } from '../../src/catalog/valve.ts';
import { addPart, changeType, changeValve, connect, linePoints } from '../../src/circuit/edit.ts';
import { portsOf } from '../../src/circuit/parts.ts';
import { emptyCircuit } from '../../src/circuit/sheet.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { ValveMover } from '../../src/simulation/valve.ts';
import { build } from './build.ts';

const spec = (ports: ValveKind, count: number, more: Partial<ValveSpec> = {}): ValveSpec => ({
  ports,
  cells: Array.from({ length: count }, () => '1x'),
  left: [],
  right: [],
  ...more,
});

describe('symbols of valves', () => {
  it('positions are squares and every port is on the grid', () => {
    for (const ports of ['2', '3', '4', '5', '6', '8'] as const)
      for (const count of [2, 3, 4]) {
        const [left, right] = bodyEdges(spec(ports, count));
        expect((right - left) / count).toBe(ports === '8' ? 30 : 24);
        for (const p of buildValve(spec(ports, count), 'air').ports)
          expect([p.x % 6, p.y % 6].map(Math.abs)).toEqual([0, 0]);
      }
  });

  it('actuators are the second group of the library', () => {
    for (const domain of ['pneumatic', 'hydraulic'])
      expect(groups.filter((g) => g.domain === domain)[1]?.names.en).toBe('Actuators');
  });
});

describe('files of version 1', () => {
  it('open with straight lines that end at their ports', () => {
    const read = readText(readFileSync('tests/unit/circuits/version-1.pstn', 'utf8'));
    if (!read.ok) throw new Error(read.error);
    const [circuit] = read.circuits;
    if (!circuit) throw new Error('empty');
    expect(circuit.version).toBe(2);
    expect(circuit.lines).toHaveLength(38);
    for (const line of circuit.lines) {
      const points = linePoints(circuit, line);
      expect(points.length).toBeGreaterThan(1);
      points.slice(1).forEach((p, i) => {
        const q = points[i] ?? p;
        expect(Math.min(Math.abs(p.x - q.x), Math.abs(p.y - q.y))).toBeLessThan(0.01);
      });
    }
    // written again, it does not change any more
    const again = readText(writeCircuit(circuit));
    expect(again.ok && again.circuits[0]).toEqual(circuit);
  });
});

describe('a valve with four positions', () => {
  const four = spec('4', 4, { cells: ['1>4 2>3', '1x 2x 3x 4x', '1~2~3~4', '1>2 4>3'], left: ['levD'] });
  const signals = (held: string[]) =>
    ({
      held: new Set(held),
      latched: new Set(),
      clock: { ms: 0 },
      byHand: new Map(),
      network: new Map(),
      levels: new Map(),
      coils: new Map(),
      rods: new Map(),
    }) as never;
  const part = { id: 'v', fields: {} } as never;

  it('goes on by one position with every press and stays there', () => {
    const mover = new ValveMover(four);
    const run = (held: string[]): void => {
      for (let i = 0; i < 300; i++)
        mover.step(0.001, part, { signals: signals(held), cylinder: undefined, pilot: () => 0 });
    };
    expect(mover.cell).toBe(2);
    run(['v/right']);
    expect(mover.cell).toBe(3);
    run([]);
    run(['v/left']);
    run([]);
    run(['v/left']);
    run([]);
    expect(mover.cell).toBe(1);
  });

  it('is kept in a file', () => {
    const circuit = produce(emptyCircuit('pneumatic', '', 'en'), (s) => {
      changeValve(s, addPart(s, 'air.4-n-way-valve-configurable', { x: 60, y: 60 }), four);
    });
    const read = readText(writeCircuit(circuit));
    expect(read.ok && read.circuits[0]?.parts[0]?.valve).toEqual(four);
  });
});

describe('a limit switch', () => {
  it('keeps its wires when a make contact becomes a break contact, and loses them with other terminals', () => {
    const start = produce(emptyCircuit('electric', '', 'en'), (s) => {
      const a = addPart(s, 'el.limit-switch-with-roller-make', { x: 50, y: 50 });
      const b = addPart(s, 'el.pushbutton-make', { x: 50, y: 90 });
      connect(s, { part: a, port: '4' }, { part: b, port: portsOf(s.parts[1] as never)[0]?.id ?? '' });
    });
    const id = start.parts[0]?.id ?? '';
    const broken = produce(start, (s) => changeType(s, id, 'el.limit-switch-with-roller-break'));
    expect(broken.lines[0]?.a).toEqual({ part: id, port: '2' });
    expect(produce(broken, (s) => changeType(s, id, 'el.inductive-proximity-switch')).lines).toHaveLength(0);
  });
});

describe('a cylinder', () => {
  it('starts where the user has put its rod', () => {
    const c = build({ a: 'air.double-acting-cylinder' }, [], (s) => {
      const p = s.parts[0];
      if (p) p.fields.startPct = 60;
    });
    expect(c.state('a').stroke).toBeCloseTo(0.6);
  });
});

describe('arrows of a position', () => {
  it('turn there, back and both ways', () => {
    for (const first of ['1>2', '4>3']) {
      const turns = [first];
      for (let i = 0; i < 3; i++) turns.push(turnArrow(turns.at(-1) ?? ''));
      expect(turns[3]).toBe(first);
      expect(new Set(turns).size).toBe(3);
      expect(new Set(turns.map(joinsOf)).size).toBe(1);
      expect(turns.every(arrowEnds)).toBe(true);
    }
    expect(turnArrow('3x')).toBe('3x');
  });

  it('have two heads when they point both ways', () => {
    const heads = (cell: string): number => buildValve(spec('2', 2, { cells: [cell, '1x 2x'] }), 'air').shape.d.length;
    expect(heads('1<>2')).toBeGreaterThan(heads('1>2'));
    expect(buildValve(spec('2', 2, { cells: ['1x 2x', '1<>2'] }), 'air').flows[0]?.ports).toEqual(['1', '2']);
  });

  it.each(['1>2 3x', '2>1 3x', '1<>2 3x'])('do not change what is joined: %s', (cell) => {
    const c = build(
      { source: 'air.compressed-air-supply', valve: 'air.3-n-way-valve-configurable', gauge: 'air.pressure-gauge' },
      ['source.1 valve.1', 'valve.2 gauge.1'],
      (s, ids) => changeValve(s, ids.valve ?? '', spec('3', 2, { cells: ['1x 2x 3x', cell] })),
    );
    c.sim.advance(1);
    expect(c.level('gauge', '1')).toBeGreaterThan(0.9);
  });
});
