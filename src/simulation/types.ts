import type { Side } from '../circuit/links.ts';

export type ValueUnit = 'bar' | 'V' | 'mA' | 'A' | 's' | 'lpm' | 'times' | 'rpm' | 'degC' | 'l';

/** What the screen needs to know about a part at this moment. A part shows only what it has */
export interface PartState {
  /** Valve: which position stands at the ports, between two of them while it moves */
  readonly slide?: number;
  /** Valve: which side is operated now */
  readonly left?: boolean;
  readonly right?: boolean;
  /** Valve: which of its controls work now, "left/sol right/push" */
  readonly by?: string;
  /** Cylinder: 0 retracted, 1 extended */
  readonly stroke?: number;
  /** The first piston of a multiple-position cylinder, 1 at the end of its own way */
  readonly first?: number;
  /** Contact: 0 at rest, 1 operated. Coil, lamp: 0 off, 1 on */
  readonly on?: number;
  /** Motor, degrees */
  readonly turn?: number;
  /** Gauge: 0…1 of its scale */
  readonly needle?: number;
  /** Measured value with its unit */
  readonly value?: { readonly amount: number; readonly unit: ValueUnit /** Alternating */; readonly ac?: boolean };
  /** Logic module: terminals that have a signal, "I1 Q2" */
  readonly lit?: string;
  /** Logic module: what its program does now */
  readonly program?: ProgramNow;
  /** Air that leaves the part here, litres per second */
  readonly jets?: Readonly<Record<string, number>>;
}

/** A running program. It is asked again for every picture */
export interface ProgramNow {
  /** The module has its 24 V */
  readonly works: boolean;
  isOn(block: string): boolean;
  /** Time in seconds or a number that a block counts now */
  reading(block: string): number | undefined;
}

export interface LineState {
  /** Pressure above the atmosphere in bar, or effective voltage against 0 V */
  readonly level: number;
  /** From the first end of the line to the second: litres per second, or amperes */
  readonly flow: number;
  /** Alternating current: when its highest moment comes, radians. "flow" is then its effective value */
  readonly phase?: number;
  /** The voltage is alternating */
  readonly ac?: boolean;
  /** Only for a wire with a cross-section */
  readonly tempC?: number;
  readonly dropV?: number;
}

/** Something that has happened by itself while the circuit worked */
export type EventKind =
  | 'tripOverload'
  | 'tripShort'
  | 'tripLeak'
  | 'tripTest'
  | 'fuseBlown'
  | 'burnt'
  | 'motorBurnt'
  | 'caseLive'
  | 'supplyOverload'
  | 'wireHot'
  | 'wireBurnt';

export interface RunEvent {
  readonly timeS: number;
  readonly kind: EventKind;
  /** Id of the part, or of the line */
  readonly part: string;
  /** Amperes, milliamperes or volts: depends on the kind */
  readonly amount: number;
}

export type Short = 'direct' | 'mains';

export interface Frame {
  /** Seconds since the start */
  readonly time: number;
  readonly parts: ReadonlyMap<string, PartState>;
  readonly lines: ReadonlyMap<string, LineState>;
  /** Why the circuit had to stop: a short circuit of 24 V, or one in the mains that nothing has switched off */
  readonly short: Short | undefined;
  readonly events: readonly RunEvent[];
  /** The step of the GRAFCET that works, counted from 0, and since when */
  readonly grafcet?: { readonly active: number; readonly seconds: number };
}

/** What parts tell each other without lines */
export interface Signals {
  /** Relays by name: true while their contacts are switched */
  readonly relays: Map<string, boolean>;
  /** Coils in the electrical circuit by name: the solenoids of valves follow them */
  readonly coils: Map<string, boolean>;
  /** The same coils: share of their voltage, for proportional valves */
  readonly levels: Map<string, number>;
  /** Analog sensors by name and by id, 0…1 of their range */
  readonly analog: Map<string, number>;
  /** Pressure switches by name */
  readonly pressures: Map<string, boolean>;
  /** Rods of cylinders by id of the part */
  readonly rods: Map<string, { readonly pct: number; readonly outward: boolean }>;
  /** Buttons held with the mouse: "part/side" */
  readonly held: Set<string>;
  /** Buttons and levers that stay where they were put */
  readonly latched: Set<string>;
  /** The clock of all modules, see clockBlocks.ts */
  readonly clock: { ms: number };
  /** Numbers set by hand for analog inputs without a wire: 0…1000 by "module:AI1" */
  readonly byHand: Map<string, number>;
  /** What the modules give to the network: "NQ3" → module → its signal or number */
  readonly network: Map<string, Map<string, boolean | number>>;
}

export type PressSide = Side | 'main';
export const pressKey = (part: string, side: PressSide): string => `${part}/${side}`;
