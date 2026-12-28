import { fixed, type Head, type PortRow } from './make.ts';
import type { Lever, Moves, PartDef } from './types.ts';

/*
 * Mains 230/400 V: symbols of IEC 60617. Coordinates are in symbol units: 6 units = one grid step (2.5 mm).
 * Poles stand two grid steps apart.
 */

// ---- letters inside symbols -------------------------------------------------

/** Strokes of a letter 3 units wide and 5 high, x and y are its upper left corner */
const LETTERS: Readonly<Record<string, readonly (readonly [number, number][])[]>> = {
  L: [
    [
      [0, 0],
      [0, 5],
      [3, 5],
    ],
  ],
  N: [
    [
      [0, 5],
      [0, 0],
      [3, 5],
      [3, 0],
    ],
  ],
  M: [
    [
      [0, 5],
      [0, 0],
      [1.75, 3],
      [3.5, 0],
      [3.5, 5],
    ],
  ],
  T: [
    [
      [0, 0],
      [3, 0],
    ],
    [
      [1.5, 0],
      [1.5, 5],
    ],
  ],
  U: [
    [
      [0, 0],
      [0, 5],
      [3, 5],
      [3, 0],
    ],
  ],
  I: [
    [
      [1.5, 0],
      [1.5, 5],
    ],
  ],
  1: [
    [
      [0.4, 1.4],
      [1.8, 0],
      [1.8, 5],
    ],
  ],
  '<': [
    [
      [3, 0.8],
      [0, 2.5],
      [3, 4.2],
    ],
  ],
  '>': [
    [
      [0, 0.8],
      [3, 2.5],
      [0, 4.2],
    ],
  ],
  '=': [
    [
      [0, 1.7],
      [3, 1.7],
    ],
    [
      [0, 3.3],
      [3, 3.3],
    ],
  ],
  P: [
    [
      [0, 5],
      [0, 0],
      [3, 0],
      [3, 2.6],
      [0, 2.6],
    ],
  ],
  E: [
    [
      [3, 0],
      [0, 0],
      [0, 5],
      [3, 5],
    ],
    [
      [0, 2.5],
      [2.4, 2.5],
    ],
  ],
  // triangle: residual current
  D: [
    [
      [1.6, 0],
      [3.4, 5],
      [-0.2, 5],
      [1.6, 0],
    ],
  ],
};

/** Letters with round strokes, drawn from their upper left corner */
const ROUND: Readonly<Record<string, readonly (string | number)[]>> = {
  2: ['m', 0.1, 1.4, 'a', 1.45, 1.45, 0, 1, 1, 2.6, 0.7, 'l', -2.7, 2.9, 'h', 3],
  m: [
    ...['m', 0, 1.7, 'v', 3.3, 'm', 0, -2.2, 'a', 0.95, 1.1, 0, 0, 1, 1.9, 0, 'v', 2.2],
    ...['m', 0, -2.2, 'a', 0.95, 1.1, 0, 0, 1, 1.9, 0, 'v', 2.2],
  ],
  3: ['m', 0.2, 0, 'h', 2.7, 'l', -1.6, 1.9, 'a', 1.55, 1.55, 0, 1, 1, -1.5, 2.2],
};

const n = (v: number): string => String(Math.round(v * 100) / 100);
/** Lengths get the size of the letter, the three flags of an arc stay as they are */
const scaled = (path: readonly (string | number)[], k: number): string => {
  let command = '';
  let i = 0;
  return path
    .map((v) => {
      if (typeof v === 'string') {
        command = v;
        i = 0;
        return v;
      }
      const isFlag = command === 'a' && i >= 2 && i <= 4;
      i++;
      return `${n(isFlag ? v : v * k)} `;
    })
    .join('');
};
const write = (text: string, x: number, y: number, k = 1): string =>
  [...text]
    .map((letter, i) => {
      const x0 = x + i * 4.6 * k;
      if (letter === '~')
        return `M${n(x0)} ${n(y + 2.8 * k)}q${n(0.9 * k)} ${n(-2.6 * k)} ${n(1.8 * k)} 0t${n(1.8 * k)} 0`;
      const round = ROUND[letter];
      if (round) return `M${n(x0)} ${n(y)}${scaled(round, k)}`;
      return (LETTERS[letter] ?? [])
        .map((stroke) => stroke.map(([a, b], j) => `${j ? 'L' : 'M'}${n(x0 + a * k)} ${n(y + b * k)}`).join(''))
        .join('');
    })
    .join('');

const circle = (x: number, y: number, r: number): string =>
  `M${n(x + r)} ${n(y)}a${r} ${r} 0 1 1 ${-2 * r} 0a${r} ${r} 0 1 1 ${2 * r} 0`;
const box = (x0: number, y0: number, x1: number, y1: number): string =>
  `M${n(x0)} ${n(y0)}H${n(x1)}V${n(y1)}H${n(x0)}z`;
/** Broken line made of strokes: it can move together with the levers */
const dashes = (x0: number, x1: number, y: number): string => {
  const count = Math.max(1, Math.round((x1 - x0 + 1.4) / 3.6));
  const step = (x1 - x0 + 1.4) / count;
  return Array.from({ length: count }, (_, i) => `M${n(x0 + i * step)} ${n(y)}h${n(step - 1.4)}`).join('');
};

// ---- several poles ------------------------------------------------------------

/** Three grid steps from pole to pole. Two and four poles stand a little to the left, so that every port is on the grid */
const PITCH = 18;
const places = (count: number): number[] =>
  Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * PITCH - (count % 2 ? 0 : 3));
const firstOf = (count: number): number => places(count)[0] ?? 0;
const lastOf = (count: number): number => places(count).at(-1) ?? 0;

/** How far the end of an open lever stands from its wire */
const OPEN = 7;

interface PoleParts {
  /** Upper end of the lead, where the lever touches, where it turns, lower end */
  readonly top: number;
  readonly touch: number;
  readonly pivot: number;
  readonly bottom: number;
  /** Sign at the upper contact */
  readonly sign: 'breaker' | 'contactor' | 'switch' | 'none';
  /** Thermal and magnetic release right on the lever: how far they reach from it */
  readonly releases?: number;
  /** Hand lever on the left */
  readonly hand?: boolean;
  /** Here a box stands on the wire below the lever */
  readonly gap?: readonly [number, number];
}

interface Drawing {
  readonly d: string;
  readonly moves: Moves;
  readonly left: number;
}

const SIGN: Readonly<Record<PoleParts['sign'], (x: number, y: number) => string>> = {
  breaker: (x, y) => `M${n(x - 1.9)} ${n(y - 1.9)}l3.8 3.8M${n(x + 1.9)} ${n(y - 1.9)}l-3.8 3.8`,
  contactor: (x, y) => `M${n(x)} ${n(y)}a1.9 1.9 0 0 1 0 -3.8`,
  switch: (x, y) => `M${n(x - 2.4)} ${n(y)}h4.8`,
  none: () => '',
};

/** Open lever from its pivot. With releases a bent metal strip and a coil stand on it, square to the lever */
const leverPath = (x: number, { touch, pivot, releases }: PoleParts): string => {
  const [dx, dy] = [-OPEN, touch + 1 - pivot];
  const length = Math.hypot(dx, dy);
  /** Point "along" the lever and "out" to its left */
  const at = (along: number, out: number): string => {
    const [u, v] = [dx / length, dy / length];
    return `${n(x + u * along + v * out)} ${n(pivot + v * along - u * out)}`;
  };
  const line = `M${n(x)} ${pivot}L${at(length, 0)}`;
  if (!releases) return line;
  // the bent strip is the thermal release, the arrow the magnetic one
  const [strip, arrow] = [length * 0.61, length * 0.35];
  const [a, b, c] = [releases * 0.4, releases * 0.7, strip + releases * 0.3];
  const head = releases * 0.3;
  // lines side by side fill the head of the arrow
  const filled = [-1, -0.5, 0, 0.5, 1]
    .map((k) => `M${at(arrow, releases)}L${at(arrow + k * releases * 0.09, releases - head)}`)
    .join('');
  return (
    `${line}M${at(strip, 0)}L${at(strip, a)}L${at(c, a)}L${at(c, b)}L${at(strip, b)}L${at(strip, releases)}` +
    `M${at(arrow, 0)}L${at(arrow, releases)}${filled}M${at(arrow - releases * 0.09, releases - head)}L${at(arrow + releases * 0.09, releases - head)}`
  );
};

/** What moves together with the poles */
interface Along {
  /** Where the common link begins on the left. Without it only the poles are joined */
  readonly from?: number | undefined;
  /** Place of an auxiliary contact on the left */
  readonly aux?: number | undefined;
  /** Where the link ends on the right, and what stands there */
  readonly to?: number | undefined;
  readonly lever?: string | undefined;
}

/** The pole of the neutral: the last one, or the first one of a device that has it on the left */
type Neutral = 'left' | 'right' | undefined;
const neutralOf = (count: number, side: Neutral): number | undefined =>
  side && (side === 'left' ? firstOf(count) : lastOf(count));

const drawPoles = (count: number, p: PoleParts, more = '', neutral?: Neutral, along: Along = {}): Drawing => {
  const { from, aux, to, lever = '' } = along;
  const xs = places(count);
  let still = more;
  const levers: Lever[] = [];
  for (const x of xs) {
    still += `M${n(x)} ${p.top}V${n(p.touch)}${SIGN[p.sign](x, p.touch)}M${n(x)} ${p.pivot}${p.gap ? `V${p.gap[0]}M${n(x)} ${p.gap[1]}` : ''}V${p.bottom}`;
    // the neutral only opens, nothing measures its current
    const own = x === neutralOf(count, neutral) ? { ...p, releases: 0 } : p;
    levers.push({ d: leverPath(x, own), pivot: { x, y: p.pivot } });
  }
  if (aux !== undefined) levers.push({ d: leverPath(aux, { ...p, releases: 0 }), pivot: { x: aux, y: p.pivot } });
  const rise = p.pivot - p.touch - 1;
  // the link stands under the releases, or in the middle of a plain lever
  const share = p.releases ? 0.16 : 0.5;
  const y = p.pivot - rise * share;
  const [first, last] = [(aux ?? firstOf(count)) - OPEN * share, to ?? lastOf(count) - OPEN * share];
  const start = from ?? (p.hand ? firstOf(count) - 12 : first);
  const link = last - start > 1 ? dashes(start, last, y) : '';
  const pusher = link + (p.hand ? `M${n(start)} ${n(y - 2.6)}v5.2` : '') + lever;
  return {
    d: still + levers.map((l) => l.d).join('') + pusher,
    moves: {
      kind: 'contact',
      still: { d: still, dashed: '', solid: '', body: '' },
      levers,
      angle: (Math.atan2(OPEN, rise) * 180) / Math.PI,
      pusher,
      shift: OPEN * share,
    },
    left: Math.min(start, firstOf(count) - (p.releases ? p.releases + 5 : OPEN)),
  };
};

const NUMBERS = '12345678';
/** 1 3 5 above, 2 4 6 below. The neutral pole is called N, it has the last ids on whichever side it stands */
const polePorts = (count: number, top: number, bottom: number, neutral?: Neutral): PortRow[] => {
  const xs = places(count);
  const order = neutral === 'left' ? [...xs.slice(1), ...xs.slice(0, 1)] : xs;
  return order.flatMap((x, i): PortRow[] => {
    const [a = '', b = ''] = [NUMBERS[2 * i], NUMBERS[2 * i + 1]];
    const isN = neutral !== undefined && i === count - 1;
    return [
      [a, isN ? 'N' : a, x, top, 'u', 'electric'],
      [b, isN ? 'N' : b, x, bottom, 'd', 'electric'],
    ];
  });
};

const pole = (
  head: Head & {
    readonly count: number;
    readonly neutral?: Neutral;
    readonly parts: PoleParts;
    /** Fixed strokes beside the poles and how far they reach */
    readonly more?: string;
    readonly right?: number;
    readonly leftmost?: number;
  } & Along,
): PartDef => {
  const { count, neutral, parts, more, right, leftmost, from, aux, to, lever, ...rest } = head;
  const drawing = drawPoles(count, parts, more, neutral, { from, aux, to, lever });
  const last = lastOf(count);
  return fixed({
    ...rest,
    d: drawing.d,
    moves: drawing.moves,
    ports: polePorts(count, parts.top, parts.bottom, neutral),
    box: [Math.min(drawing.left, leftmost ?? 0), parts.top, Math.max(last + 2.4, right ?? 0), parts.bottom],
  });
};

/** The same device with N on the right and on the left: makers build both */
const withSides = (draw: (neutral: 'left' | 'right') => PartDef): PartDef => {
  const { shape, ports, flows, box, moves } = draw('left');
  return { ...draw('right'), neutralLeft: { shape, ports, flows, box, ...(moves ? { moves } : {}) } };
};

const BREAKER: PoleParts = { top: -24, touch: -13, pivot: 6, bottom: 24, sign: 'none', releases: 15 };
const RESIDUAL: PoleParts = { top: -24, touch: -13, pivot: 1, bottom: 30, sign: 'switch' };
/** Breaker and residual current device in one */
const BOTH: PoleParts = { ...BREAKER, top: -30, touch: -19, pivot: 0, bottom: 36 };
const SWITCH: PoleParts = { top: -18, touch: -7, pivot: 7, bottom: 18, sign: 'switch', hand: true };

/**
 * Everything a residual current device has beside its poles, as it is printed on real ones (IEC 61008-1).
 * Left: the test button with its resistor and an auxiliary contact that opens together with the poles. They lead a small
 * current from the phase in front of the transformer to N behind it. Right: the winding of the transformer, the amplifier,
 * the latch that holds the contacts and its lever. "y" is the height of the transformer, "wide" the place of the auxiliary contact
 */
const residual = (
  count: number,
  y: number,
  linkY: number,
  wide: number,
  { touch, pivot }: PoleParts,
  neutral: 'left' | 'right',
) => {
  const [first, last] = [firstOf(count), lastOf(count)];
  // the phase beside the neutral
  const [phase, zero] = neutral === 'left' ? [first + PITCH, first] : [last - PITCH, last];
  const aux = first - wide;
  const button = aux - 11;
  const [bridge, joint, below] = [touch - 6, pivot + 3, y + 9];
  // straight sides and round ends, however many wires go through it
  const ring = `M${n(first - 2)} ${y - 3}H${n(last + 2)}a3 3 0 0 1 0 6H${n(first - 2)}a3 3 0 0 1 0 -6z`;
  const [near, middle, far] = [last + 9, last + 15, last + 21];
  const winding = [-1, 1]
    .map(
      (k) => `M${n(last + 4.6)} ${n(y + 1.5 * k)}L${n(last + 7)} ${n(y + 6 * k)}H${n(last + 11.5)}V${n(y + 3.5 * k)}`,
    )
    .join('');
  const amplifier = `${box(near, y - 3.5, far, y + 3.5)}M${n(last + 13.4)} ${n(y - 2)}L${n(last + 17.4)} ${y}L${n(last + 13.4)} ${n(y + 2)}z`;
  const latch = `${box(near, linkY - 6, far, linkY + 6)}M${n(near)} ${n(linkY)}H${n(far)}M${n(middle)} ${n(linkY - 6)}V${n(y - 3.5)}`;
  const test =
    `M${n(aux)} ${touch}V${bridge}H${n(button)}V${touch}M${n(aux)} ${pivot}V${joint}H${n(phase)}${circle(phase, joint, 0.6)}` +
    `M${n(button)} ${pivot}l-7 ${touch + 1 - pivot}M${n(button)} ${pivot}V${n(y - 5)}${box(button - 2, y - 5, button + 2, y + 4)}` +
    `M${n(button)} ${n(y + 4)}V${below}H${n(zero)}${circle(zero, below, 0.6)}`;
  // the push button in the middle of its lever, the letter above it
  const at = (touch + 1 + pivot) / 2;
  const push = `M${n(button - 3.5)} ${n(at)}h-4.5M${n(button - 6)} ${n(at - 2.4)}h-2v4.8h2${write('T', button - 9.5, bridge)}`;
  return {
    aux,
    to: near,
    // the lever goes with the contacts
    lever: `M${n(middle)} ${n(linkY)}H${n(far + 5)}M${n(far + 5)} ${n(linkY - 3.2)}v6.4`,
    leftmost: button - 9.5,
    right: far + 8.5,
    more: ring + winding + amplifier + latch + test + push,
  };
};

/** Motor breaker: under every pole a cell with the thermal and the magnetic release, a turning handle on the left */
const motorCells = (): string => {
  const xs = places(3);
  const cells = xs.map((x) => `M${x} 1V4h-3.4v4h3.4V10${write('I>', x - 3.8, 11.5, 0.85)}`).join('');
  const walls = `${box(-27, 1, 27, 17)}M-27 10H27M-9 1V17M9 1V17`;
  return `${walls}${cells}${box(-39.5, -11, -32.5, -4)}M-39.5 -7.5h7M-36 -11v7M-39.5 -7.5H-43M-43 -10v5M-36 -4v1.6M-36 -.6v2.4M-36 3.6v2.4M-36 7.8V9h1.4M-32.8 9h2.4M-28.6 9h1.6`;
};

// ---- parts --------------------------------------------------------------------

const RATED = { breakerA: 16, curve: 10 };

/** Point of the mains: a small circle with its letter, the wire goes to the right */
const line = (id: string, letters: string, names: PartDef['names'], short: string): PartDef =>
  fixed({
    id: `el.line-${id}`,
    group: 'el.mains',
    code: '',
    names,
    short,
    ...(letters === 'N' ? {} : { fields: { phaseV: 230 } }),
    d: `${circle(-12, 0, 2.8)}M-9.2 0H18${write(letters, -6, -8.4)}`,
    ports: [['1', '', 18, 0, 'r', 'electric']],
    box: [-14.8, -8.4, 18, 2.8],
  });

/** All points of the mains in one part, one under another, drawn like +24 V */
const rows = (id: string, letters: readonly string[], names: PartDef['names'], short: string): PartDef => {
  const ys = letters.map((_, i) => (i - (letters.length - 1) / 2) * 12);
  return fixed({
    id,
    group: 'el.mains',
    code: '',
    names,
    short,
    fields: { phaseV: 230 },
    d: letters
      .map((l, i) => `${circle(-12, ys[i] ?? 0, 2.8)}M-9.2 ${ys[i]}H18${write(l, -6, (ys[i] ?? 0) - 7.4)}`)
      .join(''),
    ports: letters.map((l, i): PortRow => [l, '', 18, ys[i] ?? 0, 'r', 'electric']),
    box: [-14.8, (ys[0] ?? 0) - 7.4, 18, (ys.at(-1) ?? 0) + 2.8],
  });
};

const EARTH = (x: number, y: number): string =>
  `M${n(x - 3.6)} ${y}h7.2M${n(x - 2.3)} ${y + 1.8}h4.6M${n(x - 1)} ${y + 3.6}h2`;

const lead = (x: number, y0: number, y1: number): string => `M${n(x)} ${n(y0)}V${n(y1)}`;

export const powerParts: readonly PartDef[] = [
  rows(
    'el.mains-three-phase',
    ['L1', 'L2', 'L3', 'N', 'PE'],
    { en: 'Three-phase mains, 400 V', ru: 'Сеть, три фазы, 400 В', et: 'Kolmefaasiline võrk, 400 V' },
    'Сеть, три фазы',
  ),
  rows(
    'el.mains-single-phase',
    ['L', 'N', 'PE'],
    { en: 'Single-phase mains, 230 V', ru: 'Сеть, одна фаза, 230 В', et: 'Ühefaasiline võrk, 230 V' },
    'Сеть, одна фаза',
  ),
  line('l1', 'L1', { en: 'Phase L1', ru: 'Фаза L1', et: 'Faas L1' }, 'Фаза L1'),
  line('l2', 'L2', { en: 'Phase L2', ru: 'Фаза L2', et: 'Faas L2' }, 'Фаза L2'),
  line('l3', 'L3', { en: 'Phase L3', ru: 'Фаза L3', et: 'Faas L3' }, 'Фаза L3'),
  line('n', 'N', { en: 'Neutral N', ru: 'Ноль N', et: 'Neutraal N' }, 'Ноль N'),
  fixed({
    id: 'el.line-pe',
    group: 'el.mains',
    code: '',
    names: { en: 'Protective earth PE', ru: 'Защитная земля PE', et: 'Kaitsemaandus PE' },
    short: 'Защитная земля PE',
    d: `M0 -12V-1${EARTH(0, -1)}${circle(0, 0, 6)}`,
    ports: [['1', '', 0, -12, 'u', 'electric']],
    box: [-6, -12, 6, 6],
  }),
  fixed({
    id: 'el.power-supply-24-v',
    group: 'el.mains',
    code: 'G#',
    names: {
      en: 'Power supply 230 V AC / 24 V DC',
      ru: 'Блок питания 230 В AC / 24 В DC',
      et: 'Toiteplokk 230 V AC / 24 V DC',
    },
    short: 'Блок питания 230/24 В',
    fields: { outV: 24, maxA: 5 },
    d: `${box(-24, -10, 24, 10)}M-24 10L24 -10${write('~', -17, -7.5, 1.5)}${write('=', 12, 1.5, 1.2)}${[-18, 0, 18].map((x) => lead(x, -18, -10)).join('')}${lead(-6, 10, 18)}${lead(6, 10, 18)}`,
    ports: [
      ['L', 'L', -18, -18, 'u', 'electric'],
      ['N', 'N', 0, -18, 'u', 'electric'],
      ['PE', 'PE', 18, -18, 'u', 'electric'],
      ['+', '+', -6, 18, 'd', 'electric'],
      ['-', '−', 6, 18, 'd', 'electric'],
    ],
    box: [-24, -18, 24, 18],
  }),
  fixed({
    id: 'el.control-transformer',
    group: 'el.mains',
    code: 'T#',
    names: { en: 'Control transformer', ru: 'Трансформатор управления', et: 'Juhtimistransformaator' },
    short: 'Транс­форма­тор управ­ления',
    fields: { primaryV: 400, outV: 230 },
    d: `M-6 -18V-5${'a2 2 0 0 0 4 0'.repeat(3)}V-18M-6 18V5${'a2 2 0 0 1 4 0'.repeat(3)}V18M-8 -1.2H8M-8 1.2H8`,
    ports: [
      ['1', '1', -6, -18, 'u', 'electric'],
      ['2', '2', 6, -18, 'u', 'electric'],
      ['3', '3', -6, 18, 'd', 'electric'],
      ['4', '4', 6, 18, 'd', 'electric'],
    ],
    box: [-8, -18, 8, 18],
  }),

  pole({
    id: 'el.breaker-1-pole',
    group: 'el.protection',
    code: 'QF#',
    names: { en: 'Circuit breaker, 1 pole', ru: 'Автомат, 1 полюс', et: 'Kaitselüliti, 1 poolus' },
    short: 'Автомат, 1P',
    fields: RATED,
    count: 1,
    parts: { ...BREAKER, releases: 21 },
  }),
  pole({
    id: 'el.breaker-1-pole-n',
    group: 'el.protection',
    code: 'QF#',
    names: { en: 'Circuit breaker, 1 pole + N', ru: 'Автомат, 1 полюс + N', et: 'Kaitselüliti, 1 poolus + N' },
    short: 'Автомат, 1P+N',
    fields: RATED,
    count: 2,
    neutral: 'right',
    parts: BREAKER,
  }),
  pole({
    id: 'el.breaker-3-pole',
    group: 'el.protection',
    code: 'QF#',
    names: { en: 'Circuit breaker, 3 poles', ru: 'Автомат, 3 полюса', et: 'Kaitselüliti, 3 poolust' },
    short: 'Автомат, 3P',
    fields: RATED,
    count: 3,
    parts: BREAKER,
  }),
  pole({
    id: 'el.breaker-3-pole-n',
    group: 'el.protection',
    code: 'QF#',
    names: { en: 'Circuit breaker, 3 poles + N', ru: 'Автомат, 3 полюса + N', et: 'Kaitselüliti, 3 poolust + N' },
    short: 'Автомат, 3P+N',
    fields: RATED,
    count: 4,
    neutral: 'right',
    parts: BREAKER,
  }),
  pole({
    id: 'el.motor-breaker',
    group: 'el.protection',
    code: 'QM#',
    names: { en: 'Motor protection breaker', ru: 'Автомат защиты двигателя', et: 'Mootorikaitselüliti' },
    short: 'Автомат защиты двига­теля',
    fields: { setA: 3.4 },
    count: 3,
    parts: { top: -24, touch: -14, pivot: -2, bottom: 24, sign: 'breaker', gap: [1, 17] },
    more: motorCells(),
    from: -32.5,
    right: 27,
    leftmost: -43,
  }),
  ...(
    [
      [
        2,
        'el.rcd-2-pole',
        'Residual current device, 1 phase + N',
        'УЗО, 1 фаза + N',
        'Rikkevoolukaitse, 1 faas + N',
        'УЗО, 2P',
        25,
      ],
      [
        4,
        'el.rcd-4-pole',
        'Residual current device, 3 phases + N',
        'УЗО, 3 фазы + N',
        'Rikkevoolukaitse, 3 faasi + N',
        'УЗО, 4P',
        40,
      ],
    ] as const
  ).map(([count, id, en, ru, et, short, breakerA]) => {
    return withSides((neutral) =>
      pole({
        id,
        group: 'el.protection',
        code: 'FI#',
        names: { en, ru, et },
        short,
        fields: { breakerA, leakMA: 30, leakDelay: 0, neutralSide: 0 },
        count,
        neutral,
        parts: RESIDUAL,
        ...residual(count, 14, -5.5, 11, RESIDUAL, neutral),
      }),
    );
  }),
  withSides((neutral) =>
    pole({
      id: 'el.rcbo',
      group: 'el.protection',
      code: 'FI#',
      names: {
        en: 'RCBO: breaker with residual current protection',
        ru: 'Дифавтомат: автомат и УЗО вместе',
        et: 'Liigvoolukaitsega rikkevoolukaitse',
      },
      short: 'Диф­автомат, 1P+N',
      fields: { ...RATED, leakMA: 30, leakDelay: 0, neutralSide: 0 },
      count: 2,
      neutral,
      parts: BOTH,
      ...residual(2, 19, -2.9, 22, BOTH, neutral),
    }),
  ),
  ...([1, 3] as const).map((count) => {
    const xs = places(count);
    const frames = xs.map((x) => box(x - 2.8, -8, x + 2.8, 8)).join('');
    const wires = xs.map((x) => lead(x, -8, 8)).join('');
    const still = frames + xs.map((x) => lead(x, -18, -8) + lead(x, 8, 18)).join('');
    return fixed({
      id: `el.fuse-${count}-pole`,
      group: 'el.protection',
      code: 'F#',
      names:
        count === 1
          ? { en: 'Fuse gG', ru: 'Предохранитель gG', et: 'Sulavkaitse gG' }
          : { en: 'Fuses gG, 3 phases', ru: 'Предохранители gG, 3 фазы', et: 'Sulavkaitsmed gG, 3 faasi' },
      short: count === 1 ? 'Предо­храни­тель' : 'Предо­храни­тели, 3 фазы',
      fields: { breakerA: 16 },
      d: still + wires,
      moves: { kind: 'fuse', still: { d: still, dashed: '', solid: '', body: '' }, wires },
      ports: polePorts(count, -18, 18),
      box: [(xs[0] ?? 0) - 2.8, -18, (xs.at(-1) ?? 0) + 2.8, 18],
    });
  }),
  fixed({
    id: 'el.overload-relay',
    group: 'el.protection',
    code: 'FR#',
    names: { en: 'Thermal overload relay', ru: 'Тепловое реле', et: 'Termorelee' },
    short: 'Тепловое реле',
    fields: { setA: 3.4 },
    d: `${box(-25, -8, 23, 8)}${places(3)
      .map((x) => `M${x} -18V-3.5h-4v7h4V18`)
      .join('')}`,
    moves: { kind: 'coil', area: box(-25, -8, 23, 8) },
    ports: polePorts(3, -18, 18),
    box: [-25, -18, 23, 18],
  }),
  fixed({
    id: 'el.overload-contact-break',
    group: 'el.protection',
    code: '=FR#',
    names: {
      en: 'Overload relay contact, break 95-96',
      ru: 'Контакт теплового реле НЗ 95-96',
      et: 'Termorelee kontakt, NC 95-96',
    },
    short: 'Контакт теплового реле, НЗ',
    d: 'M0 -15.12v8.4h8.4M0 15.12V6.72l9.24 -15.12M-14 -3.2h3.4v-3h4v6h-4v-2M-6.6 -2h2.4M-2.6 -2h2.4M1.4 -2h2.4M0 -15.12L0 -18M0 15.12L0 18',
    ports: [
      ['95', '95', 0, -18, 'u', 'electric'],
      ['96', '96', 0, 18, 'd', 'electric'],
    ],
    box: [-14, -18, 9.24, 18],
  }),
  fixed({
    id: 'el.overload-contact-make',
    group: 'el.protection',
    code: '=FR#',
    names: {
      en: 'Overload relay contact, make 97-98',
      ru: 'Контакт теплового реле НО 97-98',
      et: 'Termorelee kontakt, NO 97-98',
    },
    short: 'Контакт теплового реле, НО',
    d: 'M0 -15.12v8.4M0 15.12V6.72l-7.56 -12.6M-19 -.7h3.4v-3h4v6h-4v-2M-11.6 .5h2.4M-7.6 .5h2.4M0 -15.12L0 -18M0 15.12L0 18',
    ports: [
      ['97', '97', 0, -18, 'u', 'electric'],
      ['98', '98', 0, 18, 'd', 'electric'],
    ],
    box: [-19, -18, 0, 18],
  }),
  fixed({
    id: 'el.phase-monitor-relay',
    group: 'el.protection',
    code: 'K#',
    names: { en: 'Phase monitoring relay', ru: 'Реле контроля фаз', et: 'Faasikontrollirelee' },
    short: 'Реле контроля фаз',
    d: `${box(-24, -10, 24, 10)}${write('m<3', -10.2, -4.6, 1.7)}${places(3)
      .map((x) => lead(x, -18, -10))
      .join('')}`,
    moves: { kind: 'coil', area: box(-24, -10, 24, 10) },
    ports: [
      ['L1', 'L1', -18, -18, 'u', 'electric'],
      ['L2', 'L2', 0, -18, 'u', 'electric'],
      ['L3', 'L3', 18, -18, 'u', 'electric'],
    ],
    box: [-24, -18, 24, 10],
  }),

  fixed({
    id: 'el.contactor-coil',
    group: 'el.power-switching',
    code: 'KM#',
    names: { en: 'Contactor coil', ru: 'Катушка контактора', et: 'Kontaktori mähis' },
    short: 'Катушка контак­тора',
    fields: { coilV: 0 },
    d: 'M0 -15.12v8.96M0 6.16v8.96M-15.12 -6.16h30.24v12.32H-15.12zM0 -15.12L0 -18M0 15.12L0 18',
    ports: [
      ['A1', 'A1', 0, -18, 'u', 'electric'],
      ['A2', 'A2', 0, 18, 'd', 'electric'],
    ],
    box: [-15.12, -18, 15.12, 18],
  }),
  pole({
    id: 'el.main-contacts-3-pole',
    group: 'el.power-switching',
    code: '=KM#',
    names: { en: 'Contactor main contacts', ru: 'Силовые контакты контактора', et: 'Kontaktori peakontaktid' },
    short: 'Силовые контакты',
    count: 3,
    parts: { top: -18, touch: -7, pivot: 7, bottom: 18, sign: 'contactor' },
  }),
  pole({
    id: 'el.main-switch-1-pole',
    group: 'el.power-switching',
    code: 'Q#',
    names: { en: 'Switch, 1 pole', ru: 'Выключатель, 1 полюс', et: 'Lüliti, 1 poolus' },
    short: 'Выклю­чатель, 1P',
    count: 1,
    parts: SWITCH,
  }),
  pole({
    id: 'el.main-switch-3-pole',
    group: 'el.power-switching',
    code: 'Q#',
    names: { en: 'Main switch, 3 poles', ru: 'Рубильник, 3 полюса', et: 'Pealüliti, 3 poolust' },
    short: 'Рубиль­ник, 3P',
    count: 3,
    parts: SWITCH,
  }),
  fixed({
    id: 'el.terminal',
    group: 'el.power-switching',
    code: 'X#',
    names: { en: 'Terminal', ru: 'Клемма', et: 'Klemm' },
    short: 'Клемма',
    d: `${circle(0, 0, 2.2)}M0 -6V-2.2M0 2.2V6`,
    ports: [
      ['1', '', 0, -6, 'u', 'electric'],
      ['2', '', 0, 6, 'd', 'electric'],
    ],
    box: [-2.2, -6, 2.2, 6],
  }),

  fixed({
    id: 'el.motor-three-phase',
    group: 'el.motors',
    code: 'M#',
    names: { en: 'Three-phase motor', ru: 'Трёхфазный двигатель', et: 'Kolmefaasiline mootor' },
    short: 'Трёх­фазный двига­тель',
    fields: { powerKw: 1.5, motorA: 3.4, syncRpm: 1500, loadPct: 50 },
    d: `${circle(0, 0, 13)}${write('M', -1.75, -6.5)}${write('3~', -4, 1)}M-18 -18V-14.5L-10.2 -8M0 -18V-13M18 -18V-14.5L10.2 -8M13 0H24`,
    moves: { kind: 'motor', radius: 13 },
    ports: [
      ['U', 'U', -18, -18, 'u', 'electric'],
      ['V', 'V', 0, -18, 'u', 'electric'],
      ['W', 'W', 18, -18, 'u', 'electric'],
      ['PE', 'PE', 24, 0, 'r', 'electric'],
    ],
    box: [-18, -18, 24, 13],
  }),
  fixed({
    id: 'el.motor-three-phase-6-leads',
    group: 'el.motors',
    code: 'M#',
    names: {
      en: 'Three-phase motor, 6 leads (star-delta)',
      ru: 'Трёхфазный двигатель, 6 выводов (звезда-треугольник)',
      et: 'Kolmefaasiline mootor, 6 klemmi (täht-kolmnurk)',
    },
    short: 'Двига­тель, 6 выводов',
    fields: { powerKw: 4, motorA: 8.5, syncRpm: 1500, loadPct: 30 },
    d: `${circle(0, 0, 13)}${write('M', -1.75, -6.5)}${write('3~', -4, 1)}M-18 -18V-14.5L-10.2 -8M0 -18V-13M18 -18V-14.5L10.2 -8M-18 18V14.5L-10.2 8M0 18V13M18 18V14.5L10.2 8M13 0H24`,
    moves: { kind: 'motor', radius: 13 },
    ports: [
      ['U1', 'U1', -18, -18, 'u', 'electric'],
      ['V1', 'V1', 0, -18, 'u', 'electric'],
      ['W1', 'W1', 18, -18, 'u', 'electric'],
      ['W2', 'W2', -18, 18, 'd', 'electric'],
      ['U2', 'U2', 0, 18, 'd', 'electric'],
      ['V2', 'V2', 18, 18, 'd', 'electric'],
      ['PE', 'PE', 24, 0, 'r', 'electric'],
    ],
    box: [-18, -18, 24, 18],
  }),
  fixed({
    id: 'el.motor-single-phase',
    group: 'el.motors',
    code: 'M#',
    names: { en: 'Single-phase motor, 230 V', ru: 'Однофазный двигатель, 230 В', et: 'Ühefaasiline mootor, 230 V' },
    short: 'Одно­фазный двига­тель',
    fields: { powerKw: 0.75, motorA: 5, syncRpm: 1500, loadPct: 50 },
    d: `${circle(0, 0, 11)}${write('M', -1.75, -5.5)}${write('1~', -4, 1.5)}M-12 -18V-14L-6.6 -8.8M6 -18V-9.2M11 0H18`,
    moves: { kind: 'motor', radius: 11 },
    ports: [
      ['L', 'L', -12, -18, 'u', 'electric'],
      ['N', 'N', 6, -18, 'u', 'electric'],
      ['PE', 'PE', 18, 0, 'r', 'electric'],
    ],
    box: [-12, -18, 18, 11],
  }),
  fixed({
    id: 'el.lamp-mains',
    group: 'el.motors',
    code: 'E#',
    names: { en: 'Lamp, 230 V', ru: 'Лампа, 230 В', et: 'Lamp, 230 V' },
    short: 'Лампа, 230 В',
    fields: { powerW: 60, lampColour: 1 },
    d: `${circle(0, 0, 8)}M-5.66 -5.66L5.66 5.66M5.66 -5.66L-5.66 5.66M0 -18V-8M0 8V18`,
    moves: { kind: 'lamp', area: circle(0, 0, 8) },
    ports: [
      ['L', 'L', 0, -18, 'u', 'electric'],
      ['N', 'N', 0, 18, 'd', 'electric'],
    ],
    box: [-8, -18, 8, 18],
  }),
  fixed({
    id: 'el.heater-single-phase',
    group: 'el.motors',
    code: 'E#',
    names: { en: 'Heater, 230 V', ru: 'Нагреватель, 230 В', et: 'Küttekeha, 230 V' },
    short: 'Нагре­ватель, 230 В',
    fields: { powerW: 2000 },
    d: `${box(-15, -4, 9, 4)}M-9 -4V4M-3 -4V4M3 -4V4M-12 -18V-4M6 -18V-4M9 0H18`,
    moves: { kind: 'lamp', area: box(-15, -4, 9, 4) },
    ports: [
      ['L', 'L', -12, -18, 'u', 'electric'],
      ['N', 'N', 6, -18, 'u', 'electric'],
      ['PE', 'PE', 18, 0, 'r', 'electric'],
    ],
    box: [-15, -18, 18, 4],
  }),
  fixed({
    id: 'el.heater-three-phase',
    group: 'el.motors',
    code: 'E#',
    names: { en: 'Heater, 3 phases', ru: 'Нагреватель, 3 фазы', et: 'Küttekeha, 3 faasi' },
    short: 'Нагре­ватель, 3 фазы',
    fields: { powerW: 6000 },
    d: `${places(3)
      .map(
        (x) =>
          `${lead(x, -18, -8)}${box(x - 2.8, -8, x + 2.8, 8)}M${x - 2.8} -4h5.6M${x - 2.8} 0h5.6M${x - 2.8} 4h5.6${lead(x, 8, 12)}`,
      )
      .join('')}M-18 12H18M20.8 0H30`,
    moves: {
      kind: 'lamp',
      area: places(3)
        .map((x) => box(x - 2.8, -8, x + 2.8, 8))
        .join(''),
    },
    ports: [
      ['U', '1', -18, -18, 'u', 'electric'],
      ['V', '2', 0, -18, 'u', 'electric'],
      ['W', '3', 18, -18, 'u', 'electric'],
      ['PE', 'PE', 30, 0, 'r', 'electric'],
    ],
    box: [-20.8, -18, 30, 12],
  }),
  fixed({
    id: 'el.socket',
    group: 'el.motors',
    code: 'XS#',
    names: { en: 'Socket outlet, 230 V', ru: 'Розетка, 230 В', et: 'Pistikupesa, 230 V' },
    short: 'Розетка, 230 В',
    fields: { powerW: 0 },
    d: 'M-10 6a10 10 0 0 1 20 0M-13 -4H13M0 -18V-4M-12 -18V-7H-7.5V-0.8M12 -18V-7H7.5V-0.8',
    ports: [
      ['L', 'L', -12, -18, 'u', 'electric'],
      ['PE', 'PE', 0, -18, 'u', 'electric'],
      ['N', 'N', 12, -18, 'u', 'electric'],
    ],
    box: [-13, -18, 13, 6],
  }),
  fixed({
    id: 'el.fault-to-case',
    group: 'el.motors',
    code: '',
    names: { en: 'Fault: leakage to earth', ru: 'Неисправность: утечка на корпус', et: 'Rike: lekkevool korpusele' },
    short: 'Утечка на корпус',
    fields: { faultOhm: 1000 },
    d: `${lead(0, -18, -10)}M0 0V4${box(-2.6, 4, 2.6, 13)}${lead(0, 13, 18)}M0 0L-5.5 -9M8 -11L4.5 -4.5H9L5 3M5 3l3 -1.4M5 3l-.4 -3.2`,
    moves: {
      kind: 'contact',
      still: {
        d: `${lead(0, -18, -10)}M0 0V4${box(-2.6, 4, 2.6, 13)}${lead(0, 13, 18)}M8 -11L4.5 -4.5H9L5 3M5 3l3 -1.4M5 3l-.4 -3.2`,
        dashed: '',
        solid: '',
        body: '',
      },
      levers: [{ d: 'M0 0L-5.5 -9', pivot: { x: 0, y: 0 } }],
      angle: 31.4,
      pusher: '',
    },
    ports: [
      ['1', '', 0, -18, 'u', 'electric'],
      ['2', '', 0, 18, 'd', 'electric'],
    ],
    box: [-5.5, -18, 9, 18],
  }),
];
