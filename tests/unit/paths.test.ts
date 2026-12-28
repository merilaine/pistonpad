import { readFileSync } from 'node:fs';
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { addPart, connect, copyItems, pasteItems } from '../../src/circuit/edit.ts';
import { pathItems } from '../../src/circuit/paths.ts';
import { addSheet, emptyCircuit } from '../../src/circuit/sheet.ts';
import { readText } from '../../src/files/pstn.ts';

/** Numbers of the paths and tables of a drawing, with their places */
const numbers = (dx: number, dy: number) => {
  const read = readText(readFileSync('examples/two-cylinders.pstn', 'utf8'));
  const one = read.ok ? read.circuits[0] : undefined;
  if (!one) throw new Error('no example');
  const all = copyItems(one, new Set(one.parts.map((p) => p.id)));
  const two = produce({ ...one, sheet: { format: 'A0', widthMm: 1189, heightMm: 841 } as const }, (s) => {
    pasteItems(s, all, dx, dy);
  });
  const texts = (c: typeof one) =>
    pathItems(c).flatMap((i) => (i.kind === 'text' ? [{ x: i.x, y: i.y, n: Number(i.text) }] : []));
  return { one: texts(one), two: texts(two) };
};

describe('numbers of the current paths', () => {
  it.each([
    ['below', 5, 150],
    ['beside', 300, 0],
    ['beside and a little lower', 300, 15],
  ])('of a second circuit %s go on after the first, its tables are the same', (_, dx, dy) => {
    const { one, two } = numbers(dx, dy);
    const paths = Math.max(...one.map((t) => t.n));
    const near = (n: number): number => Math.round(n * 100) / 100;
    const key = (t: { x: number; y: number; n: number }): string => `${near(t.x)} ${near(t.y)} ${t.n}`;
    const wanted = [...one, ...one.map((t) => ({ x: t.x + dx, y: t.y + dy, n: t.n + paths }))];
    expect(two.map(key).toSorted()).toEqual(wanted.map(key).toSorted());
  });

  it('a contact on a sheet without +24 V is found by the number of the sheet', () => {
    const circuit = produce(emptyCircuit('electric', '', 'en'), (s) => {
      addSheet(s, 'far', s.sheet);
      const x = s.moreSheets?.[0]?.x ?? 0;
      const plus = addPart(s, 'el.electrical-connection-plus24-v', { x: 30, y: 30 });
      const relay = addPart(s, 'el.relay', { x: 60, y: 90 });
      connect(s, { part: plus, port: '1' }, { part: relay, port: 'A1' });
      addPart(s, 'el.make-contact', { x: x + 60, y: 60 });
      for (const p of s.parts) if (p.type !== 'el.electrical-connection-plus24-v') p.name = 'K1';
    });
    const words = pathItems(circuit, 'first').flatMap((i) => (i.kind === 'text' ? [i.text] : []));
    expect(words).toEqual(['1', '/2']);
  });
});
