import type { Translated } from '../i18n/lang.ts';

/* Inputs and settings that a block of a logic module can have */

/** Input on the left side of a block */
export interface PinDef {
  readonly id: string;
  /** Printed inside, beside the pin */
  readonly label: string;
  readonly names: Translated;
  /** A number comes here, not 0 or 1 */
  readonly isNumber?: boolean;
}

/** The names stand in the saved files: add new ones at the end, never rename */
export const PARAM_IDS = [
  'pins',
  'T',
  'TH',
  'TL',
  'TW',
  'TWL',
  'N',
  'on',
  'off',
  'start',
  'reg',
  'bit',
  'way',
  'A',
  'B',
  'delta',
  'above',
  'below',
  'V1',
  'V2',
  'V3',
  'V4',
  'op1',
  'op2',
  'op3',
  'order',
  'hold',
  'L1',
  'L2',
  'most',
  'StSp',
  'rate',
  'SP',
  'KC',
  'TI',
  'Mq',
  'min',
  'max',
  'math',
  'Sn',
  'mode',
  'erase',
  'address',
  'Res',
  'ack',
  'days1',
  'from1',
  'to1',
  'days2',
  'from2',
  'to2',
  'days3',
  'from3',
  'to3',
  'pulse',
  'from',
  'to',
  'every',
  'year1',
  'year2',
  'lat',
  'lon',
  'zone',
  'rise',
  'set',
] as const;
export type ParamId = (typeof PARAM_IDS)[number];

export interface ParamDef {
  readonly id: ParamId;
  readonly names: Translated;
  /**
   * Times are kept in seconds. "block" is another block of the program, "days" a day of the week in every bit
   * beginning with Monday, "clock" minutes after midnight or -1 for none, "date" the month times 100 and the day
   */
  readonly kind: 'time' | 'number' | 'choice' | 'block' | 'days' | 'clock' | 'date';
  readonly usual: number;
  readonly least: number;
  readonly most: number;
  readonly choices?: readonly Translated[];
  /** Digits after the point that count */
  readonly digits?: number;
  /** The value can come from another block */
  readonly canRefer?: boolean;
  /** Unit a time is written in at first */
  readonly unit?: 'h';
}
