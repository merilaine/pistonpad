import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { addPart, changeField, connect, linePoints } from '../../src/circuit/edit.ts';
import { portsOf } from '../../src/circuit/parts.ts';
import { emptyCircuit } from '../../src/circuit/sheet.ts';
import type { Circuit, PlacedPart } from '../../src/circuit/types.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { Simulation } from '../../src/simulation/simulation.ts';

/** Mains, a residual current device and a lamp between its outputs */
const circuit = (type: string, poles: number) => {
  const ids = { rcd: '', lamp: '' };
  const [n1, n2] = [String(2 * poles - 1), String(2 * poles)];
  const c = produce(emptyCircuit('electric', '', 'en'), (s) => {
    const phase = addPart(s, 'el.line-l1', { x: 30, y: 20 });
    const zero = addPart(s, 'el.line-n', { x: 30, y: 30 });
    ids.rcd = addPart(s, type, { x: 100, y: 70 });
    ids.lamp = addPart(s, 'el.lamp-mains', { x: 100, y: 120 });
    const [a = '', b = ''] = portsOf(s.parts.at(-1) as PlacedPart).map((p) => p.id);
    connect(s, { part: phase, port: '1' }, { part: ids.rcd, port: '1' });
    connect(s, { part: zero, port: '1' }, { part: ids.rcd, port: n1 });
    connect(s, { part: ids.rcd, port: '2' }, { part: ids.lamp, port: a });
    connect(s, { part: ids.rcd, port: n2 }, { part: ids.lamp, port: b });
  });
  return { c, ...ids };
};
const turned = (c: Circuit, rcd: string): Circuit => produce(c, (s) => changeField(s, rcd, 'neutralSide', 1));
const partOf = (c: Circuit, id: string): PlacedPart => {
  const part = c.parts.find((p) => p.id === id);
  if (!part) throw new Error(id);
  return part;
};
const places = (c: Circuit, id: string): string[] =>
  portsOf(partOf(c, id))
    .filter((p) => p.dir === 'u')
    .toSorted((a, b) => a.x - b.x)
    .map((p) => p.label);

describe('N terminals of a residual current device', () => {
  it.each([
    ['el.rcd-2-pole', 2, ['1', 'N'], ['N', '1']],
    ['el.rcd-4-pole', 4, ['1', '3', '5', 'N'], ['N', '1', '3', '5']],
    ['el.rcbo', 2, ['1', 'N'], ['N', '1']],
  ])('%s has them on the right or on the left', (type, poles, right, left) => {
    const { c, rcd } = circuit(type, poles);
    expect(places(c, rcd)).toEqual(right);
    const after = turned(c, rcd);
    expect(places(after, rcd)).toEqual(left);
    // every wire goes to the same terminal at its new place
    expect(after.lines.map((l) => [l.a, l.b])).toEqual(c.lines.map((l) => [l.a, l.b]));
    const ports = portsOf(partOf(after, rcd));
    for (const line of after.lines) {
      const ends = [linePoints(after, line)[0], linePoints(after, line).at(-1)];
      expect(ends.some((e) => ports.some((p) => Math.hypot(p.x - (e?.x ?? 0), p.y - (e?.y ?? 0)) < 0.01))).toBe(true);
    }
    const read = readText(writeCircuit(after));
    expect(read.ok && read.circuits[0]?.parts.find((p) => p.id === rcd)?.fields.neutralSide).toBe(1);
  });

  it.each([
    ['el.rcd-2-pole', 2],
    ['el.rcd-4-pole', 4],
    ['el.rcbo', 2],
  ])('%s works the same with N on the left, its test button too', (type, poles) => {
    const { c, rcd, lamp } = circuit(type, poles);
    const sim = new Simulation(turned(c, rcd));
    sim.advance(0.5);
    expect(sim.frame().parts.get(lamp)?.on).toBeGreaterThan(0.9);
    sim.press(rcd, 'left', true);
    sim.advance(0.5);
    expect(sim.frame().parts.get(lamp)?.on ?? 0).toBeLessThan(0.1);
  });
});
