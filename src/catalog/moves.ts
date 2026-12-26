import type { Moves, Shape, SpringPlace } from './types.ts';

/** The path of a symbol cut at every "M", so that single strokes can be moved */
const strokes = (d: string): string[] => d.split(/(?=M)/);

const shapeOf = (d: string, solid = '', dashed = ''): Shape => ({ d, dashed, solid, body: '' });

interface PistonRow {
  /** Numbers of the strokes that belong to the piston, first and last */
  readonly move: readonly [number, number];
  readonly from: number;
  readonly to: number;
  readonly tip: number;
  readonly top: number;
  readonly spring?: SpringPlace & { readonly stroke: number };
  /** Strokes between them that do not move */
  readonly stays?: readonly number[];
  /** Strokes of the inner tube, first and last */
  readonly inner?: readonly [number, number];
}

/** Cylinders drawn as one path: which strokes are the piston and how far it goes */
const PISTONS: Readonly<Record<string, PistonRow>> = {
  'air.single-acting-cylinder-spring-in-piston-chamber': {
    move: [1, 3],
    from: -22,
    to: 0,
    tip: 27.12,
    top: -14.44,
    spring: { stroke: 4, fixed: -44.62, piston: -11.38, side: 'left', height: 7, middle: -3.94 },
  },
  'air.twin-cylinder-single-trestle': { move: [4, 10], from: 0, to: 29, tip: 33.06, top: -20.07 },
  'air.twin-cylinder-single-trestle-cushioned': { move: [4, 18], from: 0, to: 26, tip: 33.06, top: -18.43 },
  'air.twin-cylinder-through-rods-double-trestle': { move: [4, 15], from: -9, to: 14, tip: 36.88, top: -21.01 },
  'air.rodless-cylinder': { move: [3, 7], from: 0, to: 40, tip: -20.4, top: -13.51 },
  'air.linear-drive-magnetic-coupling': { move: [3, 6], from: 0, to: 40, tip: -19.54, top: -17.43 },
  'air.linear-drive-positive-coupling': { move: [3, 5], from: 0, to: 32, tip: -16.93, top: -17.43 },
  'oil.plunger-cylinder': { move: [1, 1], from: 0, to: 30, tip: 66.5, top: -14.44 },
  'oil.telescopic-cylinder-single-acting': { move: [1, 2], inner: [3, 4], from: 0, to: 44, tip: 70, top: -17.5 },
  'oil.double-acting-cylinder-through-rod-cushioned': {
    move: [1, 11],
    stays: [5, 6],
    from: -6,
    to: 16,
    tip: 41.8,
    top: -17.64,
  },
  'air.linear-drive-positive-coupling-cushioned': { move: [3, 11], from: 0, to: 32, tip: -16.93, top: -15.25 },
};

const pistonMoves = (row: PistonRow, shape: Shape): Moves => {
  const all = strokes(shape.d);
  const [first, last] = row.move;
  const { stroke, ...spring } = row.spring ?? { stroke: -1 };
  const inner = row.inner ?? [-1, -2];
  const isInner = (i: number): boolean => i >= inner[0] && i <= inner[1];
  const isMoved = (i: number): boolean => i >= first && i <= last && !row.stays?.includes(i);
  const pick = (which: (i: number) => boolean): string => all.filter((_, i) => which(i)).join('');
  return {
    kind: 'cylinder',
    still: { ...shapeOf(pick((i) => !isMoved(i) && !isInner(i) && i !== stroke)), body: all[0] ?? '' },
    piston: shapeOf(pick(isMoved), shape.solid),
    ...(row.inner ? { inner: shapeOf(pick(isInner)) } : {}),
    from: row.from,
    to: row.to,
    tip: row.tip,
    top: row.top,
    ...('fixed' in spring ? { spring } : {}),
  };
};

/** Pressure valves: strokes of the arrow, and how far it stands from the line of the ports, closed and open */
const GATES: Readonly<Record<string, readonly [first: number, closed: number, open: number]>> = {
  'oil.pressure-relief-valve': [3, 0, -5.6],
  'oil.pressure-relief-valve-pilot-operated': [3, 0, -5.6],
  'oil.pressure-relief-valve-pilot-operated-external-drain': [3, 0, -4.93],
  'oil.pressure-valve-externally-piloted': [3, 0, -5.6],
  'oil.sequence-valve': [3, 0, -6.27],
  'oil.counterbalance-valve': [6, 0, -4.8],
  'air.pressure-reducing-valve': [3, 5.6, 0],
  'air.pressure-reducing-valve-adjustable': [3, 5.6, 0],
  'oil.pressure-reducing-valve': [3, 5.6, 0],
  'oil.pressure-reducing-valve-adjustable': [3, 5.6, 0],
  'air.closing-pressure-compensator': [4, -4.93, 0],
  'air.opening-pressure-compensator': [4, 0, 4.93],
  'air.closing-pressure-compensator-adjustable': [4, -4.93, 0],
  'air.opening-pressure-compensator-adjustable': [4, 0, 4.93],
  'oil.closing-pressure-compensator': [4, -4.93, 0],
  'oil.opening-pressure-compensator': [4, 0, 4.93],
  'oil.closing-pressure-compensator-adjustable': [4, -4.93, 0],
  'oil.opening-pressure-compensator-adjustable': [4, 0, 4.93],
};

const NUMBER = '(-?[\\d.]+)';
const LEVER = new RegExp(`^M${NUMBER} 15\\.12V${NUMBER}([lL])${NUMBER} ${NUMBER}$`);
const LEAD = /^M-?[\d.]+ (-15\.12|15\.12)/;
const FRAME = /^M-11\.76 -11\.76h/;

/** Contacts and buttons: the slanted stroke is the lever, everything beside the leads moves with it */
const contactMoves = (id: string, shape: Shape): Moves | undefined => {
  const all = strokes(shape.d);
  const at = all.findIndex((s) => LEVER.test(s));
  const found = all[at]?.match(LEVER);
  if (!found) return undefined;
  const [x, y, u, v] = [found[1], found[2], found[4], found[5]].map(Number) as [number, number, number, number];
  const [dx, dy] = found[3] === 'L' ? [u - x, v - y] : [u, v];
  const now = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const target = id.includes('changeover') ? 24 : id.includes('break') ? now + 20 : 0;
  const rest = all.filter((_, i) => i !== at);
  const stays = (s: string): boolean => LEAD.test(s) || FRAME.test(s);
  return {
    kind: 'contact',
    still: shapeOf(`${rest.filter(stays).join('')}M${x} 15.12V${y}`),
    levers: [{ d: `M${x} ${y}l${dx} ${dy}`, pivot: { x, y } }],
    angle: target - now,
    pusher: rest.filter((s) => !stays(s)).join(''),
  };
};

const COIL = /^M-?[\d.]+ -6\.16h(30\.24|28)v12\.32H-?[\d.]+z$/;

/** Fixed symbols that show something while the simulation runs. The rest stays as it is */
export const movesOf = (id: string, shape: Shape): Moves | undefined => {
  const piston = PISTONS[id];
  if (piston) return pistonMoves(piston, shape);
  const all = strokes(shape.d);
  const [first = ''] = all;
  const gate = GATES[id];
  if (gate) {
    const [from, closed, open] = gate;
    const isArrow = (i: number): boolean => i === from || i === from + 1;
    return {
      kind: 'gate',
      still: { ...shape, d: all.filter((_, i) => !isArrow(i)).join('') },
      arrow: all.filter((_, i) => isArrow(i)).join(''),
      closed,
      open,
    };
  }
  switch (id) {
    case 'el.indicator-light':
    case 'air.pressure-indicator':
    case 'oil.pressure-indicator':
      return { kind: 'lamp', area: first };
    case 'el.buzzer':
      return { kind: 'lamp', area: all.find((s) => s.endsWith('z')) ?? all[2] ?? '' };
    case 'el.dc-motor':
      return { kind: 'motor', radius: 7.84 };
    case 'air.semi-rotary-actuator':
    case 'oil.semi-rotary-actuator':
      return { kind: 'vane', centre: { x: -7.55, y: 3 }, radius: 14, from: -72, to: 72 };
    case 'air.air-motor':
      return { kind: 'motor', radius: 11.9 };
    case 'oil.hydraulic-motor':
    case 'oil.hydraulic-motor-reversible':
      return { kind: 'motor', radius: 12.75 };
    case 'oil.shut-off-valve':
      return { kind: 'shut', area: all.filter((s) => s.endsWith('z')).join('') };
    case 'oil.accumulator':
    case 'oil.gas-loaded-accumulator':
    case 'oil.diaphragm-accumulator-with-shut-off-block':
      return { kind: 'store', area: first };
    case 'air.pressure-gauge':
    case 'air.differential-pressure-gauge':
    case 'oil.pressure-gauge':
    case 'oil.differential-pressure-gauge':
      return {
        kind: 'gauge',
        still: shapeOf(all.filter((_, i) => i !== 1 && i !== 2).join('')),
        needle: all.slice(1, 3).join(''),
        centre: { x: 0, y: id.endsWith('.pressure-gauge') ? -5.6 : -5.25 },
      };
  }
  if (!id.startsWith('el.')) return undefined;
  const area = all.find((s) => COIL.test(s));
  return area ? { kind: 'coil', area } : contactMoves(id, shape);
};
