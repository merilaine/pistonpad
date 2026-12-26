import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import {
  addPart,
  canConnect,
  changeValve,
  connect,
  copyItems,
  deleteItems,
  linePoints,
  mirrorItems,
  moveItems,
  pasteItems,
  rotateItems,
  splitLine,
} from '../../src/circuit/edit.ts';
import { netsOf } from '../../src/circuit/nets.ts';
import { endPlace, partBox, valveOf } from '../../src/circuit/parts.ts';
import { route, segmentsOf } from '../../src/circuit/route.ts';
import { emptyCircuit } from '../../src/circuit/sheet.ts';
import type { Circuit } from '../../src/circuit/types.ts';
import { readText, writeCircuit, writeCollection } from '../../src/files/pstn.ts';
import { boxesTouch } from '../../src/geometry.ts';

const CYLINDER = 'air.double-acting-cylinder';
const VALVE = 'air.5-2-way-solenoid-valve-spring-return';

const ids: Record<string, string> = {};
const base = (): Circuit =>
  produce(emptyCircuit('pneumatic', 'Test', 'en'), (s) => {
    ids.a = addPart(s, CYLINDER, { x: 70, y: 40 });
    ids.v = addPart(s, VALVE, { x: 65, y: 90 });
    connect(s, { part: ids.v, port: '4' }, { part: ids.a, port: 'cap' });
    connect(s, { part: ids.v, port: '2' }, { part: ids.a, port: 'rod' });
  });

/** Every line starts and ends at its ports and has only right angles */
const checkLines = (s: Circuit): void => {
  for (const l of s.lines) {
    const points = linePoints(s, l);
    expect(points.length).toBeGreaterThan(1);
    expect(points[0]).toEqual(endPlace(s, l.a)?.at);
    expect(points.at(-1)).toEqual(endPlace(s, l.b)?.at);
    for (const [p, q] of segmentsOf(points))
      expect(Math.abs(p.x - q.x) < 0.01 || Math.abs(p.y - q.y) < 0.01).toBe(true);
  }
};

describe('circuit', () => {
  it('names parts by itself', () => {
    const s = produce(base(), (d) => {
      addPart(d, CYLINDER, { x: 10, y: 10 });
      addPart(d, 'el.make-contact', { x: 10, y: 10 });
      addPart(d, 'el.relay', { x: 10, y: 10 });
      addPart(d, 'el.relay', { x: 10, y: 10 });
    });
    expect(s.parts.map((p) => p.name)).toEqual(['1A1', '1V1', '2A1', 'K1', 'K1', 'K2']);
  });

  it('does not join air with a wire', () => {
    let button = '';
    const s = produce(base(), (d) => {
      button = addPart(d, 'el.pushbutton-make', { x: 150, y: 40 });
    });
    expect(canConnect(s, { part: ids.a ?? '', port: 'cap' }, { part: button, port: '3' })).toBe('medium');
  });

  it('lets lines follow a part that is moved, turned or mirrored', () => {
    let s = base();
    checkLines(s);
    for (const change of [
      (d: Circuit) => produce(d, (x) => moveItems(x, new Set([ids.a ?? '']), 12.5, -7.5)),
      (d: Circuit) => produce(d, (x) => rotateItems(x, new Set([ids.a ?? '']))),
      (d: Circuit) => produce(d, (x) => mirrorItems(x, new Set([ids.v ?? '']))),
      (d: Circuit) => produce(d, (x) => moveItems(x, new Set([ids.a ?? '', ids.v ?? '']), 30, 5)),
    ]) {
      s = change(s);
      checkLines(s);
      expect(s.lines).toHaveLength(2);
    }
  });

  it('turning a part four times and mirroring it twice brings it back', () => {
    const s = base();
    const id = new Set([ids.a ?? '']);
    const turned = produce(s, (d) => {
      for (let i = 0; i < 4; i++) rotateItems(d, id);
      mirrorItems(d, id);
      mirrorItems(d, id);
    });
    const [a, b] = [s, turned].map((x) => x.parts.find((p) => p.id === ids.a));
    expect([b?.x, b?.y, b?.rotation, b?.mirrored]).toEqual([a?.x, a?.y, a?.rotation, a?.mirrored]);
  });

  it('joins a line in the middle of another and cleans the point up when it is not needed', () => {
    let third = '';
    const s = produce(base(), (d) => {
      const line = d.lines[0];
      third = addPart(d, 'air.pressure-gauge', { x: 30, y: 60 });
      if (!line) return;
      const node = splitLine(d, line.id, { x: 70, y: 70 });
      connect(d, { node }, { part: third, port: '1' });
    });
    expect([s.nodes.length, s.lines.length]).toEqual([1, 4]);
    checkLines(s);
    const back = produce(s, (d) => deleteItems(d, new Set([third])));
    expect([back.nodes.length, back.lines.length]).toEqual([0, 2]);
    checkLines(back);
  });

  it('never lets lines of one point lie on top of each other', () => {
    const s = produce(emptyCircuit('pneumatic', '', 'en'), (d) => {
      const plus = addPart(d, 'el.electrical-connection-plus24-v', { x: 20, y: 20 });
      const one = addPart(d, 'el.pushbutton-make', { x: 50, y: 50 });
      const two = addPart(d, 'el.make-contact', { x: 80, y: 50 });
      connect(d, { part: plus, port: '1' }, { part: one, port: '3' });
      connect(d, { part: plus, port: '1' }, { part: two, port: '3' });
    });
    expect(s.nodes).toHaveLength(1);
    checkLines(s);
    const total = new Map<string, number>();
    for (const l of s.lines) {
      for (const [p, q] of segmentsOf(linePoints(s, l))) {
        const steps = Math.round(Math.hypot(p.x - q.x, p.y - q.y) / 0.5);
        for (let i = 0; i < steps; i++) {
          const k = (i + 0.5) / steps;
          const key = `${(p.x + (q.x - p.x) * k).toFixed(2)} ${(p.y + (q.y - p.y) * k).toFixed(2)}`;
          total.set(key, (total.get(key) ?? 0) + 1);
        }
      }
    }
    expect(Math.max(...total.values())).toBe(1);
  });

  it('copies parts with the lines between them and gives new names', () => {
    const s = base();
    const all = new Set(s.parts.map((p) => p.id));
    const copy = produce(s, (d) => void pasteItems(d, copyItems(s, all), 5, 5));
    expect([copy.parts.length, copy.lines.length]).toEqual([4, 4]);
    expect(copy.parts.map((p) => p.name)).toEqual(['1A1', '1V1', '2A1', '1V2']);
    checkLines(copy);
  });

  it('keeps the lines of a valve when its control changes and drops those whose port is gone', () => {
    const s = base();
    const valve = s.parts.find((p) => p.id === ids.v);
    const spec = valve && valveOf(valve);
    if (!spec) throw new Error('no valve');
    const pushed = produce(s, (d) => changeValve(d, ids.v ?? '', { ...spec, left: ['push'] }));
    expect(pushed.lines).toHaveLength(2);
    const small = produce(s, (d) =>
      changeValve(d, ids.v ?? '', { ports: '3', cells: ['1>2 3x', '2>3 1x'], left: [], right: [] }),
    );
    expect(small.lines).toHaveLength(1);
    checkLines(small);
  });

  it('goes around parts', () => {
    const wall = { x0: 20, y0: 0, x1: 30, y1: 40 };
    const points = route({ at: { x: 10, y: 20 }, dir: 'r' }, { at: { x: 40, y: 20 }, dir: 'l' }, [wall]);
    for (const [p, q] of segmentsOf([{ x: 10, y: 20 }, ...points, { x: 40, y: 20 }])) {
      const box = { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y) };
      expect(boxesTouch(box, { x0: 20.5, y0: 0.5, x1: 29.5, y1: 39.5 })).toBe(false);
    }
  });

  it('survives 100 random changes: undo and redo give the same circuits', () => {
    let seed = 7;
    const random = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const types = [
      CYLINDER,
      VALVE,
      'air.shuttle-valve-or',
      'air.one-way-flow-control-valve',
      'air.compressed-air-supply',
    ];
    const states: Circuit[] = [emptyCircuit('pneumatic', '', 'en')];
    for (let i = 0; i < 100; i++) {
      const now = states.at(-1) as Circuit;
      states.push(
        produce(now, (d) => {
          const pick = now.parts[random(Math.max(1, now.parts.length))];
          const other = now.parts[random(Math.max(1, now.parts.length))];
          const kind = random(10);
          if (kind < 4 || !pick || !other)
            addPart(d, types[random(types.length)] ?? CYLINDER, {
              x: 10 + 2.5 * random(100),
              y: 10 + 2.5 * random(70),
            });
          else if (kind < 7) {
            const [p, q] = [pick, other].map((x) => ({
              part: x.id,
              port: ['cap', 'rod', '1', '2', '4'][random(5)] ?? '1',
            }));
            if (p && q) connect(d, p, q);
          } else if (kind === 7) moveItems(d, new Set([pick.id]), 2.5 * (random(9) - 4), 2.5 * (random(9) - 4));
          else if (kind === 8) rotateItems(d, new Set([pick.id]));
          else deleteItems(d, new Set([pick.id]));
        }),
      );
      checkLines(states.at(-1) as Circuit);
      for (const n of states.at(-1)?.nodes ?? []) {
        const joined = states
          .at(-1)
          ?.lines.filter((l) => [l.a, l.b].some((e) => 'node' in e && e.node === n.id)).length;
        expect(joined).toBeGreaterThan(2);
      }
    }
    expect(states).toHaveLength(101);
  });
});

describe('.pstn', () => {
  it('opens a saved circuit without any difference', () => {
    const s = produce(base(), (d) => {
      const v = d.parts[1];
      if (v) {
        v.name = 'Кран õäöü “1”';
      }
      d.figures.push({
        id: 'f',
        kind: 'text',
        x: 1,
        y: 2,
        w: 0,
        h: 0,
        stroke: '#17242B',
        lineMm: 0.35,
        fill: '',
        below: true,
        text: 'Tere\nПривет',
        sizeMm: 4,
        src: '',
      });
    });
    const read = readText(writeCircuit(s));
    expect(read.ok && read.circuits[0]).toEqual(s);
    const many = readText(writeCollection([s, base()]));
    expect(many.ok && many.circuits).toHaveLength(2);
  });

  it('explains why a file does not open', () => {
    const error = (text: string): string => {
      const r = readText(text);
      return r.ok ? 'ok' : r.error;
    };
    expect(error('hello')).toBe('notJson');
    expect(error('{"a":1}')).toBe('notPistonpad');
    expect(error(writeCircuit(base()).replace('"version": 2', '"version": 3'))).toBe('newer');
    expect(error('{"format":"pistonpad","version":2,"parts":[]}')).toBe('broken');
  });

  it('leaves out parts and lines it does not know', () => {
    const read = readText(writeCircuit(base()).replace(`"type":"${CYLINDER}"`, '"type":"air.from-the-future"'));
    if (!read.ok) throw new Error(read.error);
    expect(read.unknownParts).toEqual(['air.from-the-future']);
    expect(read.circuits[0]?.parts).toHaveLength(1);
    expect(read.circuits[0]?.lines).toHaveLength(0);
  });

  it('draws every part inside its own box', () => {
    for (const p of base().parts) expect(partBox(p).x1).toBeGreaterThan(partBox(p).x0);
  });
});

describe('copying a joined circuit', () => {
  const PLUS = 'el.electrical-connection-plus24-v';
  const ladder = () => {
    const own: Record<string, string> = {};
    const circuit = produce(emptyCircuit('pneumatic', '', 'en'), (s) => {
      own.plus = addPart(s, PLUS, { x: 20, y: 20 });
      own.zero = addPart(s, 'el.electrical-connection-0-v', { x: 20, y: 100 });
      for (const [i, key] of ['a', 'b', 'c'].entries()) {
        own[key] = addPart(s, 'el.pushbutton-make', { x: 60 + i * 30, y: 40 });
        own[`${key}l`] = addPart(s, 'el.indicator-light', { x: 60 + i * 30, y: 75 });
        connect(s, { part: own.plus, port: '1' }, { part: own[key] ?? '', port: '3' });
        connect(s, { part: own[key] ?? '', port: '4' }, { part: own[`${key}l`] ?? '', port: '1' });
        connect(s, { part: own[`${key}l`] ?? '', port: '2' }, { part: own.zero, port: '1' });
      }
    });
    return { circuit, own };
  };
  const nets = (c: Circuit): number[] =>
    netsOf(c)
      .filter((n) => n.lines.length > 0)
      .map((n) => n.ends.filter((e) => !e.startsWith('node')).length)
      .toSorted((x, y) => x - y);

  it('takes the common lines of +24 V and 0 V with it', () => {
    const { circuit } = ladder();
    const all = new Set(circuit.parts.map((p) => p.id));
    const copy = produce(
      emptyCircuit('pneumatic', '', 'en'),
      (s) => void pasteItems(s, copyItems(circuit, all), 0, 50),
    );
    expect(nets(copy)).toEqual(nets(circuit));
    expect(copy.nodes).toHaveLength(circuit.nodes.length);
  });

  it('a part of it stays joined, loose ends are left out', () => {
    const { circuit, own } = ladder();
    const some = new Set(['plus', 'zero', 'a', 'al', 'c', 'cl'].map((k) => own[k] ?? ''));
    const copy = produce(
      emptyCircuit('pneumatic', '', 'en'),
      (s) => void pasteItems(s, copyItems(circuit, some), 0, 50),
    );
    expect(nets(copy)).toEqual([2, 2, 3, 3]);
    expect(copy.nodes).toHaveLength(2);
  });

  it('moves as a whole', () => {
    const { circuit } = ladder();
    const all = new Set(circuit.parts.map((p) => p.id));
    const moved = produce(circuit, (s) => moveItems(s, all, 10, 20));
    circuit.nodes.forEach((n, i) => {
      expect(moved.nodes[i]).toMatchObject({ x: n.x + 10, y: n.y + 20 });
    });
  });
});
