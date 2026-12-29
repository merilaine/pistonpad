import type { BlockType, ParamId } from '../catalog/blocks.ts';
import type { Domain, Fields, Medium, ValveSpec } from '../catalog/types.ts';
import type { Point, Rotation } from '../geometry.ts';
import type { Lang } from '../i18n/lang.ts';

export type { Domain, Medium };

/** Names of the solenoids of a valve, 1M1. The coil in the electrical circuit has the same name */
export interface CoilNames {
  readonly left?: string;
  readonly right?: string;
}

/** What the user has written about a part or a block */
export interface Comment {
  readonly text: string;
  /** Where it is written on the sheet, from the part or the block. Without it there is only a sign */
  readonly at?: Point | undefined;
}

export interface PlacedPart {
  readonly id: string;
  /** Id of the part in the catalog, e.g. "air.double-acting-cylinder" */
  readonly type: string;
  /** Millimetres from the top left corner of the sheet to the centre of the part */
  readonly x: number;
  readonly y: number;
  readonly rotation: Rotation;
  readonly mirrored: boolean;
  /** 1A1, 1V1, K1… */
  readonly name: string;
  readonly fields: Fields;
  /** Only for a valve that was changed on the sheet */
  readonly valve?: ValveSpec | undefined;
  readonly coils?: CoilNames | undefined;
  /** Numbers of ports the user has written instead of the automatic ones, by id of the port */
  readonly labels?: Readonly<Record<string, string>> | undefined;
  /** Id of the cylinder whose rod a sensor or a roller valve watches */
  readonly target?: string | undefined;
  /** Size of the name, the values and the numbers of this part, percent of the ordinary one */
  readonly textPct?: number | undefined;
  /** Things with the same group are selected together */
  readonly group?: string | undefined;
  /** Program of a logic module */
  readonly program?: LogicProgram | undefined;
  readonly comment?: Comment | undefined;
}

export interface PortEnd {
  readonly part: string;
  readonly port: string;
}
export interface NodeEnd {
  readonly node: string;
}
export type LineEnd = PortEnd | NodeEnd;

export interface Line {
  readonly id: string;
  readonly medium: Medium;
  readonly a: LineEnd;
  readonly b: LineEnd;
  /** Bends between the two ends */
  readonly points: readonly Point[];
  /** false once the user has shaped the line by hand */
  readonly auto: boolean;
  /** Control line, drawn dashed */
  readonly pilot: boolean;
  /** Only for wires: colour, cross-section and length. Without a cross-section a wire loses no voltage */
  readonly colour?: string | undefined;
  readonly areaMm2?: number | undefined;
  readonly lengthM?: number | undefined;
}

/** A place where three or more lines meet */
export interface Node {
  readonly id: string;
  readonly medium: Medium;
  readonly x: number;
  readonly y: number;
}

export const TEXT_FONTS = ['onest', 'condensed', 'serif', 'mono', 'hand'] as const;
export type TextFont = (typeof TEXT_FONTS)[number];
export type TextAlign = 'left' | 'center' | 'right';

export interface TextStyle {
  readonly font?: TextFont;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly strike?: boolean;
  /** x of the text is its left edge, its middle or its right edge */
  readonly align?: TextAlign;
  /** Distance between two lines, 1.3 is ordinary */
  readonly spacing?: number;
  /** Degrees clockwise around the point x, y */
  readonly angle?: number;
  /** A line around the text */
  readonly framed?: boolean;
}

export type FigureKind = 'rect' | 'ellipse' | 'text' | 'image';

export const LINE_DASHES = ['dashed', 'dash-dot', 'dotted'] as const;
export type LineDash = (typeof LINE_DASHES)[number];

export interface Figure {
  readonly id: string;
  readonly kind: FigureKind;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly stroke: string;
  readonly lineMm: number;
  /** Kind of the outline, solid when it is missing */
  readonly dash?: LineDash | undefined;
  /** A picture has an outline only when it is asked for */
  readonly framed?: boolean | undefined;
  /** '' means no fill */
  readonly fill: string;
  /** true: under the circuit, false: above it */
  readonly below: boolean;
  readonly text: string;
  readonly sizeMm: number;
  /** Look of a text. What is missing is ordinary: Onest, left, 1.3 lines, not turned */
  readonly style?: TextStyle | undefined;
  /** data: URL of a picture */
  readonly src: string;
  readonly group?: string | undefined;
}

export const SHEET_FORMATS = ['A4', 'A3', 'A2', 'A1', 'A0', 'Letter', 'custom'] as const;
export type SheetFormat = (typeof SHEET_FORMATS)[number];

export interface Sheet {
  readonly format: SheetFormat;
  readonly widthMm: number;
  readonly heightMm: number;
}

/** Another sheet of the same circuit */
export interface MoreSheet extends Sheet {
  readonly id: string;
  /** Written by the user, empty: "Sheet 2" */
  readonly name: string;
  /** Left edge, millimetres. All sheets lie side by side on one large table */
  readonly x: number;
}

/** Values the program fills in itself until the user writes something else */
export type StampAuto = 'title' | 'date' | 'scale' | 'sheet';

export interface StampCell {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly auto?: StampAuto | undefined;
}

export interface StampRow {
  readonly id: string;
  readonly cells: readonly StampCell[];
}

export interface Stamp {
  readonly visible: boolean;
  /** Language of the standard labels. Without it they follow the language of the program */
  readonly lang?: Lang | undefined;
  readonly rows: readonly StampRow[];
}

export interface CircuitSettings {
  readonly pressureBar: number;
  readonly voltageV: number;
}

/** One block on the sheet of a program. x and y are its upper left corner, on the grid of the program */
export interface LogicBlock {
  readonly id: string;
  readonly type: BlockType;
  readonly x: number;
  readonly y: number;
  /** I3, Q1, M2: the number of the terminal or of the flag. For the other blocks B7 */
  readonly n: number;
  /** A short name that stands at the block */
  readonly note?: string | undefined;
  /** What a block TEXT shows */
  readonly text?: string | undefined;
  readonly comment?: Comment | undefined;
  /** What differs from the usual settings. Times are in seconds */
  readonly params?: Readonly<Partial<Record<ParamId, number>>> | undefined;
  /** Times that are written in minutes or hours */
  readonly units?: Readonly<Partial<Record<ParamId, TimeUnit>>> | undefined;
  /** Settings whose value comes from another block: its id */
  readonly refs?: Readonly<Partial<Record<ParamId, string>>> | undefined;
  /** Inputs that are turned round */
  readonly not?: readonly string[] | undefined;
}
export const TIME_UNITS = ['s', 'min', 'h'] as const;
export type TimeUnit = (typeof TIME_UNITS)[number];

/** From the output of a block to an input of another one */
export interface LogicWire {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly pin: string;
  /** Where the user has put its upright piece. Without it the program finds a place */
  readonly x?: number | undefined;
}

/** One symbol of a ladder diagram. x and y are the upper left corner of the symbol in millimetres */
export interface LadderElement {
  readonly id: string;
  /** "number" and "numberCoil" pass a number on. "box" is a timer, a counter and the like */
  readonly kind: 'contact' | 'coil' | 'number' | 'numberCoil' | 'box';
  /** The block of the program whose signal it reads, or switches */
  readonly block: string;
  /** What it is called in the diagram: I1, T3, SF12 */
  readonly name: string;
  readonly not?: boolean | undefined;
  readonly x: number;
  readonly y: number;
  readonly height: number;
  /** Height of the output */
  readonly outY: number;
}
/** From an element, or from the rail on the left when "from" is empty */
export interface LadderWire {
  readonly from: string;
  readonly to: string;
  readonly pin: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}
/** The ladder diagram a program was made of. It is only looked at, the blocks are what works */
export interface Ladder {
  /** What the blocks and lines looked like then. When they are changed, the diagram is not true any more */
  readonly of: string;
  readonly elements: readonly LadderElement[];
  readonly wires: readonly LadderWire[];
}

/** The file of LOGO!Soft Comfort a program came from, so that it can go back there */
export interface LogoOrigin {
  readonly name: string;
  /** Packed with "deflate" and written as base64 */
  readonly data: string;
}

/** Program of a logic module with its own sheet */
export interface LogicProgram {
  readonly sheet: Sheet;
  readonly blocks: readonly LogicBlock[];
  readonly wires: readonly LogicWire[];
  readonly ladder?: Ladder | undefined;
  readonly origin?: LogoOrigin | undefined;
}

/** What a step switches: only while it works, or on and off until another step says so */
export const GRAFCET_MODES = ['while', 'set', 'reset'] as const;
export interface GrafcetAction {
  /** Name of a solenoid: 1M1 */
  readonly coil: string;
  readonly mode: (typeof GRAFCET_MODES)[number];
}

/** One thing a condition asks for */
export type GrafcetTerm =
  /** A button, a limit switch or another sensor with this name is operated */
  | { readonly kind: 'input'; readonly name: string; readonly not?: boolean | undefined }
  /** The rod of this cylinder stands at one of its ends */
  | { readonly kind: 'rod'; readonly cylinder: string; readonly out: boolean; readonly not?: boolean | undefined }
  /** The step has worked for so long */
  | { readonly kind: 'time'; readonly seconds: number };

export interface GrafcetStep {
  readonly id: string;
  readonly actions: readonly GrafcetAction[];
  /** Leads to the next step. Without anything in it the step stays for ever */
  readonly when: { readonly join: 'and' | 'or'; readonly terms: readonly GrafcetTerm[] };
}

/** Steps one after another. The first one works at the start */
export interface Grafcet {
  readonly steps: readonly GrafcetStep[];
  /** Id of the step the last condition leads to */
  readonly back: string;
}

/** Everything that is saved in a .pstn file */
export interface Circuit {
  readonly format: 'pistonpad';
  readonly version: 2;
  readonly name: string;
  readonly domain: Domain;
  /** The first sheet, its left edge is 0 */
  readonly sheet: Sheet;
  readonly sheetName?: string | undefined;
  readonly moreSheets?: readonly MoreSheet[] | undefined;
  readonly settings: CircuitSettings;
  /** Size of names, values and numbers of all parts, percent. A part can have its own */
  readonly textPct?: number | undefined;
  /** The machine step by step, see grafcet.ts */
  readonly grafcet?: Grafcet | undefined;
  readonly parts: readonly PlacedPart[];
  readonly nodes: readonly Node[];
  readonly lines: readonly Line[];
  readonly figures: readonly Figure[];
  readonly stamp: Stamp;
}
