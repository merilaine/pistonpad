import type { Box, Dir } from '../geometry.ts';
import type { Translated } from '../i18n/lang.ts';
import type { ValvePieces } from './valve.ts';

/** What flows through a port or a line */
export type Medium = 'air' | 'oil' | 'electric';
export type Domain = 'pneumatic' | 'hydraulic' | 'electric';

export const FIELD_IDS = [
  'pressureBar',
  'strokeMm',
  'startPct',
  'pistonMm',
  'rodMm',
  'loadKg',
  'delayS',
  'count',
  'openingPct',
  'positionPct',
  'actsOn',
  'lampColour',
  'flowLpm',
  'volumeL',
  'phaseV',
  'breakerA',
  'curve',
  'leakMA',
  'leakDelay',
  'neutralSide',
  'setA',
  'coilV',
  'powerKw',
  'motorA',
  'loadPct',
  'syncRpm',
  'powerW',
  'primaryV',
  'outV',
  'maxA',
  'faultOhm',
  'vacuumBar',
  'wave',
  'freqHz',
  'ampV',
  'offsetV',
  'set1V',
  'set2V',
  'set3V',
  'rampS',
  'rangeBar',
  'rangeLpm',
  'inputs',
  'outputs',
  'analogInputs',
  'analogOutputs',
] as const;
export type FieldId = (typeof FIELD_IDS)[number];
export type Fields = Readonly<Partial<Record<FieldId, number>>>;

export interface PortDef {
  readonly id: string;
  /** Number or letter printed next to the port, may be empty */
  readonly label: string;
  /** Millimetres from the centre of the part */
  readonly x: number;
  readonly y: number;
  readonly dir: Dir;
  readonly medium: Medium;
}

/** SVG paths in symbol units, see UNIT_MM */
export interface Shape {
  readonly d: string;
  readonly dashed: string;
  /** Filled with the line colour */
  readonly solid: string;
  /** Closed areas painted white under the lines */
  readonly body: string;
}

/** Ports joined inside the part in its rest position */
export interface Flow {
  readonly ports: readonly string[];
  readonly d: string;
}

export type ValveKind = '2' | '3' | '4' | '5' | '6' | '8';
/**
 * Ways of operating a valve by groups. One side can have one of every group at the same time,
 * for example a button and a solenoid: any of them moves the valve.
 */
export const MANUAL = ['push', 'sel', 'dome', 'domeD', 'lev', 'levD', 'ped', 'pedD'] as const;
export const MECHANICAL = ['plu', 'rol', 'idl', 'idr', 'mag'] as const;
export const SIGNALS = ['sol', 'prop', 'pil'] as const;
export const SPRINGS = ['spr', 'air'] as const;
/** They stay where they were put until the next click */
export const DETENTS: readonly Actuator[] = ['sel', 'domeD', 'levD', 'pedD'];
/** Stages between the valve and what operates it, and the springs that centre three positions */
const STAGES = ['int', 'amp', 'thr', 'sprs'] as const;
export const ACTUATORS = [...MANUAL, ...MECHANICAL, ...SIGNALS, ...SPRINGS, ...STAGES] as const;
export type Actuator = (typeof ACTUATORS)[number];

export const VENT_KINDS = ['air', 'thread', 'silencer', 'throttled', 'pipe', 'plug'] as const;
/** What is screwed into an exhaust port */
export type VentKind = (typeof VENT_KINDS)[number];

export interface ValveSpec {
  readonly ports: ValveKind;
  /** One text per position, e.g. '1>2 3x': arrow from 1 to 2, port 3 closed */
  readonly cells: readonly string[];
  readonly left: readonly Actuator[];
  readonly right: readonly Actuator[];
  /** Ports that end in an exhaust triangle */
  readonly exhaust?: string;
  /** Exhaust fittings chosen by the user, they replace the triangles of "exhaust" */
  readonly vents?: Readonly<Partial<Record<string, VentKind>>>;
  /** Rest position chosen by the user, counted from 0 */
  readonly rest?: number;
  readonly externalPilot?: boolean;
  readonly proportional?: boolean;
  readonly restrictor?: boolean;
}

export interface Lever {
  readonly d: string;
  readonly pivot: { readonly x: number; readonly y: number };
}

/** What moves in a symbol while the simulation runs. Lengths are symbol units */
export type Moves =
  | ({ readonly kind: 'valve' } & ValvePieces)
  | {
      readonly kind: 'cylinder';
      readonly still: Shape;
      readonly piston: Shape;
      /** Shift of the piston at 0 % and at 100 % of the stroke, measured from the drawn place */
      readonly from: number;
      readonly to: number;
      /** End of the rod as drawn, position marks are counted from it */
      readonly tip: number;
      /** Upper edge of the barrel */
      readonly top: number;
      readonly spring?: SpringPlace;
      /** Inner tube of a telescopic cylinder: it goes on when the outer one has come to its end */
      readonly inner?: Shape;
      /** Piston of the first chamber of a multiple-position cylinder: it pushes the main one a part of the way */
      readonly first?: { readonly shape: Shape; readonly to: number };
    }
  | {
      readonly kind: 'contact';
      readonly still: Shape;
      /** One for every pole */
      readonly levers: readonly Lever[];
      /** Degrees the levers turn when the contact is operated */
      readonly angle: number;
      /** Button, roller or timer sign that moves together with the lever */
      readonly pusher: string;
      /** How far it moves, without it 3.4 */
      readonly shift?: number;
    }
  | { readonly kind: 'coil'; readonly area: string }
  | { readonly kind: 'lamp'; readonly area: string }
  | { readonly kind: 'motor'; readonly radius: number }
  /** Semi-rotary actuator: a vane that turns between two ends. Degrees are counted from the right, clockwise */
  | {
      readonly kind: 'vane';
      readonly centre: { readonly x: number; readonly y: number };
      readonly radius: number;
      readonly from: number;
      readonly to: number;
    }
  /** Wires inside fuses: they are gone when the fuse has melted */
  | { readonly kind: 'fuse'; readonly still: Shape; readonly wires: string }
  /** Pressure valve: the arrow comes into line with the ports when it opens */
  | {
      readonly kind: 'gate';
      readonly still: Shape;
      readonly arrow: string;
      readonly closed: number;
      readonly open: number;
    }
  /** Shut-off valve: black when it is closed */
  | { readonly kind: 'shut'; readonly area: string }
  /** Accumulator: oil rises in it */
  | { readonly kind: 'store'; readonly area: string }
  | {
      readonly kind: 'gauge';
      readonly still: Shape;
      readonly needle: string;
      readonly centre: { readonly x: number; readonly y: number };
    };

export interface SpringPlace {
  /** Wall the spring leans on */
  readonly fixed: number;
  /** Face of the piston it pushes, as drawn */
  readonly piston: number;
  readonly side: 'left' | 'right';
  readonly height: number;
  readonly middle?: number;
}

export interface PartDef {
  readonly id: string;
  readonly group: string;
  /** Pattern of the automatic name: '1V#' gives 1V1, 1V2…; '=K#' repeats the last K name; '' has no name */
  readonly code: string;
  readonly names: Translated;
  /** Russian name with soft hyphens for the narrow library */
  readonly short: string;
  readonly fields: Fields;
  readonly shape: Shape;
  /** Picture for the library, the same symbol in a compact form */
  readonly thumb: { readonly shape: Shape; readonly box: Box };
  readonly ports: readonly PortDef[];
  readonly flows: readonly Flow[];
  /** Millimetres from the centre of the part */
  readonly box: Box;
  readonly valve?: ValveSpec;
  readonly moves?: Moves;
  /** The same device with its N terminals on the left, for the field "neutralSide" */
  readonly neutralLeft?: Pick<PartDef, 'shape' | 'ports' | 'flows' | 'box' | 'moves'>;
}

export interface PartGroup {
  readonly id: string;
  readonly domain: Domain;
  readonly names: Translated;
}
