import type { Domain, Fields, Medium, ValveSpec } from '../catalog/types.ts';
import type { Point, Rotation } from '../geometry.ts';
import type { Lang } from '../i18n/lang.ts';

export type { Domain, Medium };

/** Names of the solenoids of a valve, 1M1. The coil in the electrical circuit has the same name */
export interface CoilNames {
  readonly left?: string;
  readonly right?: string;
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

export interface Figure {
  readonly id: string;
  readonly kind: FigureKind;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly stroke: string;
  readonly lineMm: number;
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
  readonly parts: readonly PlacedPart[];
  readonly nodes: readonly Node[];
  readonly lines: readonly Line[];
  readonly figures: readonly Figure[];
  readonly stamp: Stamp;
}
