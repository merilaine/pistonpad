import { cylinderOf } from '../circuit/links.ts';
import type { PlacedPart } from '../circuit/types.ts';

/**
 * Sensors ask for their cylinder a thousand times a second. The list of parts is never changed in place: after every
 * change of the circuit it is another one, so what was found for one list stays true for it.
 */
const found = new WeakMap<readonly PlacedPart[], Map<PlacedPart, PlacedPart | undefined>>();

/** The cylinder whose rod this part watches */
export const watchedBy = (parts: readonly PlacedPart[], sensor: PlacedPart): PlacedPart | undefined => {
  let own = found.get(parts);
  if (!own) {
    own = new Map();
    found.set(parts, own);
  }
  if (!own.has(sensor)) own.set(sensor, cylinderOf(parts, sensor));
  return own.get(sensor);
};
