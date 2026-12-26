import type { Domain, Fields, Medium, ValveSpec } from '../catalog/types.ts';
import type { Point, Rotation } from '../geometry.ts';

export type { Domain, Medium };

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
  /** Where the user dragged the name, millimetres from the centre of the part */
  readonly labelAt?: Point | undefined;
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
}

/** A place where three or more lines meet */
export interface Node {
  readonly id: string;
  readonly medium: Medium;
  readonly x: number;
  readonly y: number;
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
  /** true: under the scheme, false: above it */
  readonly below: boolean;
  readonly text: string;
  readonly sizeMm: number;
  /** data: URL of a picture */
  readonly src: string;
}

export const SHEET_FORMATS = ['A4', 'A3', 'A2', 'A1', 'A0', 'Letter', 'custom'] as const;
export type SheetFormat = (typeof SHEET_FORMATS)[number];

export interface Sheet {
  readonly format: SheetFormat;
  readonly widthMm: number;
  readonly heightMm: number;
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
  readonly rows: readonly StampRow[];
}

export interface SchemeSettings {
  readonly pressureBar: number;
  readonly voltageV: number;
}

/** Everything that is saved in a .pstn file */
export interface Scheme {
  readonly format: 'pistonpad';
  readonly version: 1;
  readonly name: string;
  readonly domain: Domain;
  readonly sheet: Sheet;
  readonly settings: SchemeSettings;
  readonly parts: readonly PlacedPart[];
  readonly nodes: readonly Node[];
  readonly lines: readonly Line[];
  readonly figures: readonly Figure[];
  readonly stamp: Stamp;
}
