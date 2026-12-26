import { type Draft, produce } from 'immer';
import { expect } from 'vitest';
import type { Domain } from '../../src/catalog/types.ts';
import { addPart, connect } from '../../src/circuit/edit.ts';
import { emptyCircuit } from '../../src/circuit/sheet.ts';
import type { Circuit } from '../../src/circuit/types.ts';
import { Simulation } from '../../src/simulation/simulation.ts';
import type { PartState } from '../../src/simulation/types.ts';

/** Builds a circuit from short notes: parts by a key, lines as "key.port key.port" */
export const build = (
  parts: Readonly<Record<string, string>>,
  lines: readonly string[],
  more: (s: Draft<Circuit>, ids: Readonly<Record<string, string>>) => void = () => undefined,
  domain: Domain = 'pneumatic',
) => {
  const ids: Record<string, string> = {};
  const circuit = produce(emptyCircuit(domain, '', 'en'), (s) => {
    Object.entries(parts).forEach(([key, type], i) => {
      ids[key] = addPart(s, type, { x: 30 + (i % 6) * 45, y: 30 + Math.floor(i / 6) * 50 });
    });
    for (const line of lines) {
      const [a, b] = line.split(' ').map((end) => {
        const [part = '', port = ''] = end.split('.');
        return { part: ids[part] ?? '', port };
      });
      if (a && b) expect(connect(s, a, b)).toBe('ok');
    }
    more(s, ids);
  });
  const sim = new Simulation(circuit);
  return {
    circuit,
    ids,
    sim,
    state: (key: string): PartState => sim.frame().parts.get(ids[key] ?? '') ?? {},
    level: (key: string, port: string): number => {
      const line = circuit.lines.find((l) =>
        [l.a, l.b].some((e) => 'part' in e && e.part === ids[key] && e.port === port),
      );
      return sim.frame().lines.get(line?.id ?? '')?.level ?? Number.NaN;
    },
    press: (key: string, down: boolean, side: 'left' | 'right' | 'main' = 'main'): void =>
      sim.press(ids[key] ?? '', side, down),
    set: (key: string, fields: Record<string, number>): void =>
      sim.update(
        produce(circuit, (d) => {
          const p = d.parts.find((q) => q.id === ids[key]);
          if (p) Object.assign(p.fields, fields);
        }),
      ),
  };
};

export const rename = (s: Draft<Circuit>, id: string | undefined, name: string): void => {
  const p = s.parts.find((q) => q.id === id);
  if (p) p.name = name;
};
