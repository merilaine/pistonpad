import { findPart } from '../catalog/index.ts';
import { type Actuator, DETENTS, type ValveSpec } from '../catalog/types.ts';
import { valveOf } from '../circuit/parts.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { isButton, isDetent } from './electric.ts';
import { hasTestButton, isMainSwitch, isProtection } from './power.ts';
import type { PressSide } from './types.ts';

/** What the mouse does to a part while the simulation runs */
export interface Press {
  readonly side: PressSide;
  /** Stays where it was put until the next click */
  readonly stays: boolean;
  /** Sides that jump out when this one goes in */
  readonly others: readonly PressSide[];
}

const SPRINGS: readonly Actuator[] = ['spr', 'sprs', 'air'];
const hasOperator = (side: readonly Actuator[]): boolean => side.some((k) => !SPRINGS.includes(k));

const pressValve = (spec: ValveSpec, x: number): Press => {
  const [left, right] = [hasOperator(spec.left), hasOperator(spec.right)];
  // a valve with two positions and one button is operated wherever it is clicked
  const only = spec.cells.length === 2 && left !== right;
  const side = only ? (left ? 'left' : 'right') : x < 0 ? 'left' : 'right';
  // a lever with four positions clicks on by one, it does not have to be held
  const stays = spec.cells.length < 4 && spec[side].some((k) => DETENTS.includes(k));
  return { side, stays, others: [side === 'left' ? 'right' : 'left'] };
};

/** Millimetres from the middle to the last pole and a little more */
const partHalf = (part: PlacedPart): number | undefined => {
  const last = Math.max(...(findPart(part.type)?.ports ?? []).map((p) => p.x));
  return Number.isFinite(last) ? last + 1.6 : undefined;
};

const SENSOR = /^el\.(limit-switch|reed-contact|.*-proximity-switch)/;

/** x is the distance from the middle of the part, to the right in the symbol */
export const pressOf = (part: PlacedPart, x: number): Press | undefined => {
  const spec = valveOf(part);
  if (spec) return pressValve(spec, x);
  if (part.type === 'oil.shut-off-valve') return { side: 'main', stays: true, others: [] };
  // the test button of a residual current device stands on the right
  if (hasTestButton(part.type) && x > (partHalf(part) ?? Infinity)) return { side: 'right', stays: false, others: [] };
  if (isProtection(part.type) || isMainSwitch(part.type)) return { side: 'main', stays: true, others: [] };
  if (isButton(part.type)) return { side: 'main', stays: isDetent(part.type), others: [] };
  // a limit switch can be pressed by hand too, like on a real machine
  return SENSOR.test(part.type) ? { side: 'main', stays: false, others: [] } : undefined;
};
