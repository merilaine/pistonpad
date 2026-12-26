import { portsOf, valveOf } from '../circuit/parts.ts';
import type { Circuit } from '../circuit/types.ts';
import type { Fault } from '../simulation/fault.ts';
import { MAINS } from '../simulation/power.ts';
import { Bench } from './bench.ts';

/** Presses every button once and writes down what the circuit does */
const story = (circuit: Circuit, fault?: Fault): string => {
  const bench = new Bench(circuit, fault);
  const looks: string[] = [];
  const watch = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 0.25) {
      bench.wait(0.25);
      looks.push(bench.look());
    }
  };
  watch(0.5);
  for (const b of bench.buttons) {
    bench.press(b);
    watch(0.5);
    if (!b.stays) bench.release(b);
    watch(3);
    if (b.stays) bench.press(b);
  }
  watch(1);
  return looks.join('\n');
};

/** Everything that can break in a circuit */
export const possibleFaults = (circuit: Circuit): Fault[] => [
  ...circuit.lines.map((l): Fault => ({ kind: 'line', id: l.id })),
  ...circuit.parts.flatMap((p): Fault[] => {
    if (valveOf(p)) return [{ kind: 'stuck', id: p.id }];
    if (!p.type.startsWith('el.') || MAINS.test(p.type) || p.type.startsWith('el.electrical-connection')) return [];
    const port = portsOf(p).find((q) => q.medium === 'electric' && q.label !== 'PE');
    return port ? [{ kind: 'terminal', id: p.id, port: port.id }] : [];
  }),
];

/** A fault that can be noticed: with it the circuit does something else. "random" gives numbers from 0 to 1 */
export const breakSomething = (circuit: Circuit, random: () => number = Math.random): Fault | undefined => {
  const healthy = story(circuit);
  const left = possibleFaults(circuit);
  while (left.length > 0) {
    const [fault] = left.splice(Math.floor(random() * left.length), 1);
    if (fault && story(circuit, fault) !== healthy) return fault;
  }
  return undefined;
};

/** The broken wire can be pointed at itself or at any piece of the same line up to the next part */
export const isRightGuess = (circuit: Circuit, fault: Fault, guess: string): boolean => {
  if (guess === fault.id) return true;
  if (fault.kind !== 'line') return false;
  const line = circuit.lines.find((l) => l.id === fault.id);
  const other = circuit.lines.find((l) => l.id === guess);
  if (!line || !other) return false;
  // a point where only two pieces meet does not divide a wire
  const count = (node: string): number =>
    circuit.lines.filter((l) => [l.a, l.b].some((e) => 'node' in e && e.node === node)).length;
  return [line.a, line.b].some(
    (e) => 'node' in e && count(e.node) === 2 && [other.a, other.b].some((q) => 'node' in q && q.node === e.node),
  );
};
