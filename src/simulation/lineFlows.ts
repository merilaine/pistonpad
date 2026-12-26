import { endKey, type Net } from '../circuit/nets.ts';

/**
 * Inside a net the pressure is the same everywhere, but the picture must show which way the air or the current goes.
 * Every line gets the same small resistance, then the flows that enter and leave at the ports
 * tell the flow in each line. The matrix does not change while the simulation runs.
 */
type Amounts = Readonly<Record<string, number>>;

export const lineFlows = (net: Net): ((into: Amounts, room: Amounts) => number[]) => {
  const index = new Map(net.ends.map((e, i) => [e, i]));
  const n = net.ends.length - 1; // the last end is the reference
  if (n < 1) return () => net.lines.map(() => 0);
  const lines = net.lines.map((l) => [index.get(endKey(l.a)) ?? 0, index.get(endKey(l.b)) ?? 0] as const);
  // [L | I] → [I | L⁻¹]
  const rows = Array.from({ length: n }, (_, i) => {
    const row = new Float64Array(2 * n);
    row[n + i] = 1;
    return row;
  });
  const add = (i: number, j: number, v: number): void => {
    const row = rows[i];
    if (row && j < n) row[j] = (row[j] ?? 0) + v;
  };
  const links = net.links.map(([a, b]) => [index.get(a) ?? 0, index.get(b) ?? 0] as const);
  for (const [a, b] of [...lines, ...links]) {
    if (a === b) continue;
    add(a, a, 1);
    add(b, b, 1);
    add(a, b, -1);
    add(b, a, -1);
  }
  for (let i = 0; i < n; i++) {
    const pivot = rows[i];
    const p = pivot?.[i] ?? 0;
    if (!pivot || Math.abs(p) < 1e-12) continue;
    for (let j = 0; j < 2 * n; j++) pivot[j] = (pivot[j] ?? 0) / p;
    rows.forEach((row, k) => {
      const f = row[i] ?? 0;
      if (k === i || f === 0) return;
      for (let j = 0; j < 2 * n; j++) row[j] = (row[j] ?? 0) - f * (pivot[j] ?? 0);
    });
  }
  const height = new Float64Array(net.ends.length);
  return (into, room) => {
    let sum = 0;
    let space = 0;
    for (const e of net.ends) {
      sum += into[e] ?? 0;
      space += room[e] ?? 0;
    }
    // what the net keeps for itself goes to its chambers, the largest takes the most
    const kept = (e: string): number => (space > 0 ? (sum * (room[e] ?? 0)) / space : sum / net.ends.length);
    for (let i = 0; i < n; i++) {
      let h = 0;
      for (let j = 0; j < n; j++)
        h += (rows[i]?.[n + j] ?? 0) * ((into[net.ends[j] ?? ''] ?? 0) - kept(net.ends[j] ?? ''));
      height[i] = h;
    }
    return lines.map(([a, b]) => (height[a] ?? 0) - (height[b] ?? 0));
  };
};
