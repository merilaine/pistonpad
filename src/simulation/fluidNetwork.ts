/* What the networks of air and of oil have in common, so that valves and cylinders are written only once */

/** Number of the net that stands for everything outside: the air around, the tank */
export const OUTSIDE = 0;

/** An opening between two nets */
export interface Opening {
  readonly a: number;
  readonly b: number;
  /** How much it lets through. 0 is closed */
  c: number;
  /** Flow from a to b, litres per second */
  flow: number;
  /** Lets through only from a to b */
  oneWay?: boolean;
  /** Difference that is needed before anything flows, bar */
  rise?: number;
  /** Flow grows evenly with the pressure: relief valves hold their pressure this way */
  even?: boolean;
  /** Closes when the pressure at b comes to this, bar: a pressure reducing valve. Only for oil */
  ceiling?: number;
}

export interface FluidNetwork {
  open(a: number, b: number, c?: number): Opening;
  /** Pressure above the atmosphere, bar */
  gauge(net: number): number;
  /** Declares that a part holds the pressure of a net: a compressor, a tank */
  keep(net: number): void;
  /** Sets the pressure of a net that is kept */
  hold(net: number, gaugeBar: number): void;
  /** What one keeper of a net gives to it now, litres per second */
  supplied(net: number): number;
  /** A piston or a pump brings this volume into a net, litres */
  push(net: number, litres: number): void;
  setVolume(net: number, litres: number): void;
  /** Before the start: the pressure in the net is the one outside */
  fill(net: number): void;
  step(dt: number): void;
}
