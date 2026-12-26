import { readFileSync } from 'node:fs';
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { arrange, freeShift, group, ungroup, withGroups } from '../../src/circuit/arrange.ts';
import { addPart, connect, copyItems, pasteItems } from '../../src/circuit/edit.ts';
import { partTexts } from '../../src/circuit/labels.ts';
import { nextName, sameNamed } from '../../src/circuit/names.ts';
import { addSheet, emptyCircuit, sheetOf, sheetsOf } from '../../src/circuit/sheet.ts';
import { fromBar, toBar } from '../../src/circuit/units.ts';
import { setWires, wireMarkTexts } from '../../src/circuit/wires.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { findProblems } from '../../src/simulation/problems.ts';
import { Simulation } from '../../src/simulation/simulation.ts';
import { build } from './build.ts';

const LAMP = 'el.indicator-light';
const three = () => {
  const ids: string[] = [];
  const circuit = produce(emptyCircuit('electric', '', 'en'), (s) => {
    for (const [x, y] of [
      [20, 20],
      [47.5, 32.5],
      [90, 25],
    ] as const)
      ids.push(addPart(s, LAMP, { x, y }));
  });
  return { circuit, ids };
};

describe('things in line', () => {
  it('come to the first one, on the grid', () => {
    const { circuit, ids } = three();
    const row = produce(circuit, (s) => arrange(s, ids, 'middle'));
    expect(row.parts.map((p) => [p.x, p.y])).toEqual([
      [20, 20],
      [47.5, 20],
      [90, 20],
    ]);
    const column = produce(circuit, (s) => arrange(s, [ids[2] ?? '', ids[0] ?? ''], 'centre'));
    expect(column.parts.map((p) => p.x)).toEqual([90, 47.5, 90]);
  });

  it('get equal gaps, the outer ones stay', () => {
    const { circuit, ids } = three();
    const even = produce(circuit, (s) => arrange(s, ids, 'gapsAcross'));
    expect(even.parts.map((p) => p.x)).toEqual([20, 55, 90]);
  });
});

describe('a piece put into a circuit', () => {
  const [open, piece] = [emptyCircuit('electric', '', 'en'), emptyCircuit('electric', '', 'en')].map((c) =>
    produce(c, (s) => {
      addPart(s, LAMP, { x: 50, y: 50 });
    }),
  );
  it('stays where it was drawn on an empty sheet, goes beside what is there, and finds no room on a full one', () => {
    if (!open || !piece) throw new Error('no circuits');
    const [sheet] = sheetsOf(open);
    if (!sheet) throw new Error('no sheet');
    expect(freeShift(emptyCircuit('electric', '', 'en'), sheet, piece)).toEqual({ x: 0, y: 0 });
    const by = freeShift(open, sheet, piece);
    expect(by).toBeDefined();
    expect(Math.hypot(by?.x ?? 0, by?.y ?? 0)).toBeGreaterThan(10);
    const full = produce(open, (s) => {
      for (let x = 15; x < 290; x += 20) for (let y = 15; y < 200; y += 20) addPart(s, LAMP, { x, y });
    });
    expect(freeShift(full, sheet, piece)).toBeUndefined();
  });
});

describe('a circuit put into another one', () => {
  it('keeps its coils, relays and limit switches together under new names', () => {
    const read = readText(readFileSync('examples/self-holding-relay.pstn', 'utf8'));
    const [one] = read.ok ? read.circuits : [];
    if (!one) throw new Error('no example');
    const both = produce(one, (s) => {
      pasteItems(s, copyItems(one, new Set([...one.parts, ...one.lines, ...one.nodes].map((i) => i.id))), 0, 0);
    });
    const names = both.parts.map((p) => p.name);
    for (const name of ['1A1', '2A1', '1B1', '2B1', '1M1', '1M2', 'K1', 'K2']) expect(names, name).toContain(name);
    const cylinder = both.parts.find((p) => p.name === '2A1');
    expect(both.parts.find((p) => p.name === '2B1')?.target).toBe(cylinder?.id);
    const valves = both.parts.filter((p) => p.coils).map((p) => p.coils?.left ?? p.coils?.right);
    expect(valves).toEqual(['1M1', '1M2']);
    expect(findProblems(both, (p) => p.name).filter((p) => p.kind === 'sameName')).toEqual([]);
    // the second circuit works by itself: its own start button moves only its own cylinder
    const sim = new Simulation(both);
    const start = both.parts.filter((p) => /pushbutton-make/.test(p.type))[1]?.id ?? '';
    sim.advance(0.5);
    sim.press(start, 'main', true);
    sim.advance(0.3);
    sim.press(start, 'main', false);
    sim.advance(3);
    const out = (name: string): number =>
      sim.frame().parts.get(both.parts.find((p) => p.name === name)?.id ?? '')?.stroke ?? 0;
    expect(out('1A1')).toBeLessThan(0.1);
    expect(out('2A1')).toBeGreaterThan(0.9);
  });
});

describe('group', () => {
  it('is selected as a whole, and a copy is a group of its own', () => {
    const { circuit, ids } = three();
    const pair = ids.slice(0, 2);
    const joined = produce(circuit, (s) => group(s, new Set(pair)));
    expect(withGroups(joined, [ids[0] ?? ''])).toEqual(pair);
    expect(withGroups(joined, [ids[2] ?? ''])).toEqual([ids[2]]);
    let copies: string[] = [];
    const twice = produce(joined, (s) => {
      copies = pasteItems(s, copyItems(joined, new Set(pair)), 10, 10);
    });
    expect(withGroups(twice, [copies[0] ?? '']).toSorted()).toEqual(copies.toSorted());
    const read = readText(writeCircuit(twice));
    expect(read.ok && read.circuits[0]?.parts).toEqual(twice.parts);
    const apart = produce(joined, (s) => ungroup(s, new Set(pair)));
    expect(withGroups(apart, [ids[0] ?? ''])).toEqual([ids[0]]);
  });
});

describe('names', () => {
  it('that two parts have by mistake are found, those of one device are not', () => {
    const c = build(
      { a: 'el.relay', b: 'el.relay', c: 'el.make-contact', s: 'el.pushbutton-make', t: 'el.pushbutton-break' },
      [],
      (s, ids) => {
        for (const p of s.parts) p.name = [ids.s, ids.t].includes(p.id) ? 'S1' : 'K1';
      },
      'electric',
    );
    const wrong = c.circuit.parts.filter((p) => sameNamed(c.circuit.parts, p).length > 0).map((p) => p.id);
    expect(wrong).toEqual([c.ids.a, c.ids.b]);
    expect(findProblems(c.circuit, (p) => p.name).find((p) => p.kind === 'sameName')?.names).toEqual(['K1']);
  });
});

describe('a line that goes on elsewhere', () => {
  const LINK = 'el.line-continuation';
  const circuit = () => {
    let lamp = '';
    let wire = '';
    const c = produce(emptyCircuit('electric', '', 'en'), (s) => {
      addSheet(s, 's2', sheetOf('A4', true));
      const x = s.moreSheets?.[0]?.x ?? 0;
      const plus = addPart(s, 'el.electrical-connection-plus24-v', { x: 30, y: 30 });
      const a = addPart(s, LINK, { x: 60, y: 30 });
      const b = addPart(s, LINK, { x: x + 60, y: 30 });
      lamp = addPart(s, LAMP, { x: x + 30, y: 60 });
      const zero = addPart(s, 'el.electrical-connection-0-v', { x: x + 10, y: 90 });
      connect(s, { part: plus, port: '1' }, { part: a, port: '1' });
      connect(s, { part: b, port: '1' }, { part: lamp, port: '1' });
      connect(s, { part: lamp, port: '2' }, { part: zero, port: '1' });
      wire = s.lines[0]?.id ?? '';
    });
    return { c, lamp, wire };
  };

  it('gets the name of the end that waits, and leads the current to the other sheet', () => {
    const { c, lamp, wire } = circuit();
    const links = c.parts.filter((p) => p.type === LINK);
    expect(links.map((p) => p.name)).toEqual(['L1', 'L1']);
    expect(nextName(c.parts, LINK)).toBe('L2');
    const sim = new Simulation(c);
    sim.advance(0.1);
    expect(sim.frame().parts.get(lamp)?.on).toBeGreaterThan(0.9);
    // the wire on the first sheet shows the same current as the one on the second
    const flows = c.lines.map((l) => Math.abs(sim.frame().lines.get(l.id)?.flow ?? 0));
    expect(Math.min(...flows)).toBeCloseTo(0.5, 1);
    expect(sim.frame().lines.get(wire)?.level).toBeCloseTo(24, 0);
  });

  it('says on which sheet the other end is', () => {
    const { c } = circuit();
    const [a, b] = c.parts.filter((p) => p.type === LINK);
    const texts = (p: typeof a): string[] =>
      p ? partTexts(c, p, { lang: 'en', names: true, portLabels: false }).map((t) => t.text) : [];
    expect(texts(a)).toEqual(['L1', '→ Sheet 2']);
    expect(texts(b)).toEqual(['L1', '→ Sheet 1']);
    expect(findProblems(c, (p) => p.name).map((p) => p.kind)).not.toContain('lonelyLink');
  });
});

describe('mark of a wire', () => {
  it('shows the colour and the cross-section of the wire under it, and nothing beside a wire', () => {
    const c = build(
      { a: 'el.electrical-connection-plus24-v', b: LAMP },
      ['a.1 b.1'],
      (s) => {
        setWires(s, new Set(s.lines.map((l) => l.id)), { colour: '#123A8C', areaMm2: 0.75 });
        const port = { x: 40, y: 30 };
        addPart(s, 'el.wire-mark', port);
        addPart(s, 'el.wire-mark', { x: 200, y: 150 });
      },
      'electric',
    );
    const [on, off] = c.circuit.parts.filter((p) => p.type === 'el.wire-mark');
    expect(on && wireMarkTexts(c.circuit, on, 'ru')).toEqual(['DBU', '0,75']);
    expect(off && wireMarkTexts(c.circuit, off, 'ru')).toEqual([]);
    expect(findProblems(c.circuit, (p) => p.name).map((p) => p.kind)).not.toContain('unknownPart');
  });
});

describe('units of pressure', () => {
  it('come back to the same number', () => {
    expect(fromBar(6, 'psi')).toBe(87);
    expect(fromBar(6, 'MPa')).toBe(0.6);
    for (const unit of ['bar', 'MPa', 'psi'] as const)
      for (const typed of [0.5, 6, 87, 145]) expect(fromBar(toBar(typed, unit), unit)).toBe(typed);
  });
});
