import { curveLetter } from '../catalog/choices.ts';
import { netsOf, portKey } from './nets.ts';
import type { Circuit, PlacedPart } from './types.ts';

/* Selectivity: in a fault only the breaker right before it opens, the ones above it stay on */

const PROTECTS = /^el\.(breaker|motor-breaker|rcbo|fuse)/;
/** The current goes through these from an odd port to the next even one */
const PASSES = /^el\.(breaker|motor-breaker|rcbo|fuse|rcd|main-|overload-relay)/;

export const isBreaker = (part: PlacedPart): boolean => PROTECTS.test(part.type);

/** The next breakers or fuses towards the mains */
export const feedersOf = (circuit: Circuit, part: PlacedPart): PlacedPart[] => {
  const nets = netsOf(circuit);
  const found = new Map<string, PlacedPart>();
  const seen = new Set<string>();
  const todo = [portKey(part.id, '1')];
  for (let key = todo.pop(); key; key = todo.pop()) {
    const net = nets.find((n) => n.ends.includes(key));
    for (const end of net?.ends ?? []) {
      if (seen.has(end)) continue;
      seen.add(end);
      const [id = '', port = ''] = end.split('/');
      const other = circuit.parts.find((p) => p.id === id);
      const isLower = /^[2468]$/.test(port);
      if (!other || other.id === part.id || !isLower || !PASSES.test(other.type)) continue;
      if (isBreaker(other)) found.set(other.id, other);
      else todo.push(portKey(other.id, String(Number(port) - 1)));
    }
  }
  return [...found.values()];
};

const ratedOf = (p: PlacedPart): number => p.fields.setA ?? p.fields.breakerA ?? 0;
/** Lower limit of the instantaneous trip: below it the breaker certainly waits */
const waitsBelow = (p: PlacedPart): number => {
  const curve = p.fields.curve;
  if (p.fields.setA) return ratedOf(p) * 10;
  if (!curve) return ratedOf(p) * 4;
  const lower: Readonly<Record<string, number>> = { A: 2, B: 3, C: 5, K: 8, D: 10 };
  return ratedOf(p) * (lower[curveLetter(curve)] ?? 5);
};

export interface Selectivity {
  readonly upper: PlacedPart;
  /** Largest fault current at which only the lower breaker opens. 0: not even an overload is selective */
  readonly upToA: number;
}

/** The lower breaker must have tripped at 1,45 times its current while the upper one still holds 1,13 times its own */
const OVERLOAD = 1.45 / 1.13;

export const selectivityOf = (circuit: Circuit, part: PlacedPart): Selectivity[] =>
  isBreaker(part)
    ? feedersOf(circuit, part).map((upper) => ({
        upper,
        upToA: ratedOf(upper) >= ratedOf(part) * OVERLOAD ? Math.round(waitsBelow(upper)) : 0,
      }))
    : [];
