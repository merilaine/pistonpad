import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { addPart, connect, moveItems } from '../../src/circuit/edit.ts';
import { coilTexts, namePlace, partTexts } from '../../src/circuit/labels.ts';
import { addMarks, keepMarks, marksOn } from '../../src/circuit/marks.ts';
import { emptyCircuit } from '../../src/circuit/sheet.ts';
import { setWires, wireMarkTexts, wireUnder } from '../../src/circuit/wires.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';

const LOOK = { lang: 'ru', names: true, portLabels: true } as const;

/** Two breakers with three wires between them */
const phases = () => {
  const ids = { upper: '', lower: '' };
  const circuit = produce(emptyCircuit('electric', '', 'en'), (s) => {
    ids.upper = addPart(s, 'el.breaker-3-pole', { x: 50, y: 40 });
    ids.lower = addPart(s, 'el.breaker-3-pole', { x: 50, y: 100 });
    for (const [a, b] of [
      ['2', '1'],
      ['4', '3'],
      ['6', '5'],
    ] as const)
      connect(s, { part: ids.upper, port: a }, { part: ids.lower, port: b });
    setWires(s, new Set(s.lines.map((l) => l.id)), { colour: '#8A5A2B', areaMm2: 1.5 });
  });
  return { ...ids, circuit, lines: new Set(circuit.lines.map((l) => l.id)) };
};

describe('marks of wires', () => {
  it('stand in one row and say the colour and the cross-section', () => {
    const { circuit, lines } = phases();
    const marked = produce(circuit, (s) => void addMarks(s, lines));
    const marks = marksOn(marked, lines);
    expect(marks).toHaveLength(3);
    expect(new Set(marks.map((m) => m.y)).size).toBe(1);
    for (const m of marks) expect(wireMarkTexts(marked, m, 'ru')).toEqual(['BN', '1,5']);
  });

  it('are not put twice', () => {
    const { circuit, lines } = phases();
    const twice = produce(circuit, (s) => {
      addMarks(s, lines);
      expect(addMarks(s, lines)).toBe(0);
    });
    expect(marksOn(twice, lines)).toHaveLength(3);
  });

  it('stay on a wire that moves', () => {
    const { circuit, lines, upper, lower } = phases();
    const marked = produce(circuit, (s) => void addMarks(s, lines));
    const moved = produce(marked, (s) => {
      moveItems(s, new Set([upper, lower]), 30, 0);
      keepMarks(marked, s);
    });
    const marks = marksOn(moved, lines);
    expect(marks).toHaveLength(3);
    for (const [i, m] of marks.entries()) {
      expect(m.x).toBeCloseTo((marksOn(marked, lines)[i]?.x ?? 0) + 30);
      expect(wireUnder(moved, m)).toBeDefined();
    }
  });
});

describe('size of names and numbers', () => {
  const circuit = produce(emptyCircuit('pneumatic', '', 'en'), (s) => {
    addPart(s, 'air.5-n-way-valve-configurable', { x: 60, y: 60 });
    addPart(s, 'el.pushbutton-make', { x: 120, y: 60 });
    addPart(s, 'air.double-acting-cylinder', { x: 60, y: 20 });
  });
  const sizes = (c: typeof circuit) =>
    c.parts.flatMap((p) => [...partTexts(c, p, LOOK), ...coilTexts(c, p)].map((t) => t.size));

  it('grows for the whole circuit', () => {
    const large = { ...circuit, textPct: 150 };
    const usual = sizes(circuit);
    expect(usual.length).toBeGreaterThan(6);
    expect(sizes(large)).toEqual(usual.map((v) => v * 1.5));
  });

  it('of one part goes before the size of the circuit, and both are saved', () => {
    const own = produce(circuit, (s) => {
      s.textPct = 200;
      if (s.parts[1]) s.parts[1].textPct = 50;
    });
    const button = own.parts[1];
    if (!button) throw new Error('no button');
    expect(partTexts(own, button, LOOK).at(-1)?.size).toBeCloseTo(1.7);
    expect(namePlace(own, button).anchor).toBe('start');
    const read = readText(writeCircuit(own));
    const again = read.ok ? read.circuits[0] : undefined;
    expect(again?.textPct).toBe(200);
    expect(again?.parts[1]?.textPct).toBe(50);
  });
});
