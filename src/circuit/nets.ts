import { isContinuation } from '../catalog/links.ts';
import type { Medium } from '../catalog/types.ts';
import { isPortEnd, portsOf } from './parts.ts';
import type { Circuit, Line, LineEnd } from './types.ts';

/** Everything that is joined by lines and therefore has one pressure or one voltage */
export interface Net {
  readonly medium: Medium;
  /** Keys of ports and nodes, see endKey */
  readonly ends: readonly string[];
  readonly lines: readonly Line[];
  /** Ends that are joined without a line: it goes on at another place with the same name */
  readonly links: readonly (readonly [string, string])[];
}

export const portKey = (part: string, port: string): string => `${part}/${port}`;
export const endKey = (end: LineEnd): string => (isPortEnd(end) ? portKey(end.part, end.port) : `node/${end.node}`);

/**
 * Joins the ports of a circuit into nets. A port without a line is a net of its own.
 * A line that "joins" refuses is left out: a wire with a resistance does not make both ends one
 */
export const netsOf = (circuit: Circuit, joins: (line: Line) => boolean = () => true): Net[] => {
  const lines = circuit.lines.filter(joins);
  const parent = new Map<string, string>();
  const media = new Map<string, Medium>();
  const root = (key: string): string => {
    let k = key;
    for (let up = parent.get(k); up !== undefined && up !== k; up = parent.get(k)) k = up;
    return k;
  };
  for (const part of circuit.parts) {
    for (const port of portsOf(part)) {
      const key = portKey(part.id, port.id);
      parent.set(key, key);
      media.set(key, port.medium);
    }
  }
  for (const node of circuit.nodes) {
    parent.set(`node/${node.id}`, `node/${node.id}`);
    media.set(`node/${node.id}`, node.medium);
  }
  const links: [string, string][] = [];
  const places = new Map<string, string>();
  for (const part of circuit.parts) {
    if (!isContinuation(part.type) || !part.name) continue;
    const [name, key] = [`${part.type}/${part.name}`, portKey(part.id, '1')];
    const other = places.get(name);
    if (other) links.push([other, key]);
    else places.set(name, key);
  }
  for (const [a, b] of links) parent.set(root(a), root(b));
  for (const line of lines) parent.set(root(endKey(line.a)), root(endKey(line.b)));
  const groups = new Map<string, { ends: string[]; lines: Line[] }>();
  for (const key of parent.keys()) {
    const r = root(key);
    const group = groups.get(r) ?? { ends: [], lines: [] };
    group.ends.push(key);
    groups.set(r, group);
  }
  for (const line of lines) groups.get(root(endKey(line.a)))?.lines.push(line);
  return [...groups].map(([r, g]) => ({
    ...g,
    medium: media.get(g.ends[0] ?? '') ?? 'air',
    links: links.filter(([a]) => root(a) === r),
  }));
};
