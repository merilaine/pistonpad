import { type Actuator, DETENTS, MANUAL } from '../catalog/types.ts';
import { buttonPart, ownButtons } from '../circuit/grafcet.ts';
import { isCylinder, type Side } from '../circuit/links.ts';
import { valveOf } from '../circuit/parts.ts';
import type { Circuit, PlacedPart } from '../circuit/types.ts';
import { isButton, isDetent } from '../simulation/electric.ts';
import type { Fault } from '../simulation/fault.ts';
import { isMainSwitch } from '../simulation/power.ts';
import { Simulation } from '../simulation/simulation.ts';
import type { PressSide } from '../simulation/types.ts';

/** Something a hand can press */
export interface Button {
  readonly part: PlacedPart;
  readonly side: PressSide;
  readonly stays: boolean;
  /** Breaks the circuit when it is pressed: a "Stop" */
  readonly breaks: boolean;
  readonly electric: boolean;
}

const isManual = (k: Actuator): boolean => (MANUAL as readonly Actuator[]).includes(k);

/** All buttons of a circuit from left to right */
export const buttonsOf = (circuit: Circuit): Button[] => {
  const seen = new Set<string>();
  const drawn = circuit.parts
    .toSorted((a, b) => a.x - b.x || a.y - b.y)
    .flatMap((part): Button[] => {
      const spec = valveOf(part);
      if (spec) {
        const isByHand = [...spec.left, ...spec.right].some(isManual);
        return (
          (['left', 'right'] as const satisfies readonly Side[])
            // a lever on one side of three positions is pushed and pulled
            .filter((side) => spec[side].some(isManual) || (spec.cells.length > 2 && isByHand))
            .map((side) => ({
              part,
              side,
              stays: [...spec.left, ...spec.right].some((k) => DETENTS.includes(k)),
              breaks: false,
              electric: false,
            }))
        );
      }
      if (!isButton(part.type)) return [];
      // several contacts of one button are pressed together
      if (part.name && seen.has(part.name)) return [];
      seen.add(part.name);
      const breaks =
        /break|emergency/.test(part.type) && !circuit.parts.some((p) => p.name === part.name && /make/.test(p.type));
      return [{ part, side: 'main', stays: isDetent(part.type), breaks, electric: true }];
    });
  // buttons that only the GRAFCET knows
  const own = ownButtons(circuit).map((name): Button => {
    return { part: buttonPart(name), side: 'main', stays: false, breaks: false, electric: true };
  });
  return [...drawn, ...own];
};

/** A circuit on the test bench: buttons are pressed and the rods are watched */
export class Bench {
  readonly #sim: Simulation;
  readonly #circuit: Circuit;
  readonly buttons: readonly Button[];
  readonly cylinders: readonly PlacedPart[];

  constructor(circuit: Circuit, fault?: Fault) {
    this.#circuit = circuit;
    this.#sim = new Simulation(circuit, fault);
    this.buttons = buttonsOf(circuit);
    this.cylinders = circuit.parts
      .filter(isCylinder)
      .toSorted((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    // main switches are switched on by whoever starts the machine
    for (const p of circuit.parts) if (isMainSwitch(p.type)) this.#sim.toggle(p.id, 'main');
  }

  press(...buttons: readonly Button[]): void {
    this.#all(buttons, true);
  }

  release(...buttons: readonly Button[]): void {
    this.#all(buttons, false);
  }

  #all(buttons: readonly Button[], down: boolean): void {
    // every contact of the button moves
    for (const b of buttons) {
      if (!this.#circuit.parts.includes(b.part)) this.#sim.press(b.part.id, b.side, down);
      for (const p of this.#circuit.parts) {
        if (p.id !== b.part.id && !(b.electric && isButton(p.type) && p.name && p.name === b.part.name)) continue;
        if (b.stays) this.#sim.toggle(p.id, b.side);
        else this.#sim.press(p.id, b.side, down);
      }
    }
  }

  wait(seconds: number): void {
    this.#sim.advance(seconds);
  }

  get isShort(): boolean {
    return this.#sim.short !== undefined;
  }

  get tripped(): boolean {
    return this.#sim.frame().events.length > 0;
  }

  /** 0 is retracted, 1 extended */
  stroke(index = 0): number {
    return this.#sim.states().get(this.cylinders[index]?.id ?? '')?.stroke ?? Number.NaN;
  }

  state(part: PlacedPart) {
    return this.#sim.states().get(part.id) ?? {};
  }

  /** What the whole circuit looks like now, in a few words */
  look(): string {
    const states = this.#sim.states();
    return this.#circuit.parts
      .map((p) => {
        const s = states.get(p.id) ?? {};
        const numbers = [s.stroke, s.on, s.slide].map((v) => (v === undefined ? '' : String(Math.round(v))));
        const speed = s.value?.unit === 'rpm' ? String(Math.round(s.value.amount / 300)) : '';
        return [...numbers, speed].join('/');
      })
      .join(' ');
  }
}
