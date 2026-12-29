import type { Translated } from '../i18n/lang.ts';

/* What the blocks of a logic module are described with. The blocks themselves are in blocks.ts and analogBlocks.ts */

export const BLOCK_TYPES = [
  'I',
  'Q',
  'M',
  'LO',
  'HI',
  'C',
  'F',
  'S',
  'X',
  'NI',
  'NQ',
  'AND',
  'AND_EDGE',
  'NAND',
  'NAND_EDGE',
  'OR',
  'NOR',
  'XOR',
  'NOT',
  'TON',
  'TOF',
  'TONOF',
  'TONR',
  'WIPE',
  'TP',
  'CLK',
  'RANDOM',
  'STAIR',
  'MULTI',
  'STOPW',
  'CTUD',
  'HOURS',
  'FREQ',
  'RS',
  'TOGGLE',
  'SHIFT',
  'SOFTKEY',
  'TEXT',
  'OTHER',
  'WEEK',
  'YEAR',
  'ASTRO',
  'NAI',
  'NAQ',
  'AI',
  'AQ',
  'AM',
  'MATH',
  'CMP',
  'TRIG',
  'DIFF',
  'WATCH',
  'AMP',
  'MUX',
  'RAMP',
  'PI',
  'PWM',
  'FILTER',
  'MAXMIN',
  'AVG',
  'ERROR',
  'F_TO_I',
  'I_TO_F',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];
export type BlockGroup = 'io' | 'logic' | 'timers' | 'counters' | 'analog' | 'other';

/** Input on the left side of a block */
export interface PinDef {
  readonly id: string;
  /** Printed inside, beside the pin */
  readonly label: string;
  readonly names: Translated;
  /** A number comes here, not 0 or 1 */
  readonly isNumber?: boolean;
}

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

export interface BlockDef {
  readonly type: BlockType;
  /** Short name, the same in every language: TON */
  readonly code: string;
  readonly names: Translated;
  readonly hint: Translated;
  readonly group: BlockGroup;
  readonly pins: readonly PinDef[];
  /** A number goes only into the inputs for numbers, a signal only into the others */
  readonly out: 'signal' | 'number' | 'none';
  /** The output is turned round: a small circle stands on it */
  readonly isInverted: boolean;
  /** An input without a line counts as 1 */
  readonly openIsOne: boolean;
  /** Letters in the middle of the block and their place, 0…60 */
  readonly mark: string;
  readonly markX: number;
  /** Lines inside the block, in a box of 60 × 80 */
  readonly icon: string;
  readonly params: readonly ParamDef[];
  /** Picture for the library, 50 × 36 */
  readonly thumb: { readonly d: string; readonly mark: string; readonly size: number; readonly y: number };
}

export const tr = (en: string, ru: string, et: string): Translated => ({ en, ru, et });

export const BLOCK_GROUPS: readonly { readonly id: BlockGroup; readonly names: Translated }[] = [
  { id: 'io', names: tr('Inputs and outputs', 'Входы и выходы', 'Sisendid ja väljundid') },
  { id: 'logic', names: tr('Logic', 'Логика', 'Loogika') },
  { id: 'timers', names: tr('Timers', 'Таймеры', 'Taimerid') },
  { id: 'counters', names: tr('Counters', 'Счётчики', 'Loendurid') },
  { id: 'analog', names: tr('Analog', 'Аналоговые', 'Analoog') },
  { id: 'other', names: tr('Other', 'Разное', 'Muud') },
];

// ---- inputs ------------------------------------------------------------------------
export const pin = (id: string, label: string, names: Translated): PinDef => ({ id, label, names });
export const TRG = pin('Trg', '', tr('Trg: start', 'Trg: пуск', 'Trg: käivitus'));
export const TRG_WORD: PinDef = { ...TRG, label: 'Trg' };
export const RESET = pin('R', 'R', tr('R: reset', 'R: сброс', 'R: lähtestus'));
export const SET = pin('S', 'S', tr('S: switch on', 'S: включить', 'S: sisse lülitamine'));
export const EN = pin('En', '', tr('En: permission', 'En: разрешение', 'En: luba'));
export const DIR = pin('Dir', 'Dir', tr('Dir: direction', 'Dir: направление', 'Dir: suund'));
export const ONE_PIN = [pin('1', '', tr('Input', 'Вход', 'Sisend'))];

/** Inputs of AND and OR: as many as the user has chosen */
export const MOST_PINS = 8;
export const numbered = Array.from({ length: MOST_PINS }, (_, i) =>
  pin(String(i + 1), '', tr(`Input ${i + 1}`, `Вход ${i + 1}`, `Sisend ${i + 1}`)),
);

// ---- settings ----------------------------------------------------------------------
/** 99 hours and 59 minutes */
const LONGEST_S = 359_940;
export const time = (id: ParamId, usual: number, names: Translated): ParamDef => ({
  id,
  names,
  kind: 'time',
  usual,
  least: 0,
  most: LONGEST_S,
});
export const number = (id: ParamId, usual: number, least: number, most: number, names: Translated): ParamDef => ({
  id,
  names,
  kind: 'number',
  usual,
  least,
  most,
});
export const choice = (id: ParamId, usual: number, names: Translated, choices: readonly Translated[]): ParamDef => ({
  id,
  names,
  kind: 'choice',
  usual,
  least: 0,
  most: choices.length - 1,
  choices,
});
export const days = (id: ParamId, usual: number, names: Translated): ParamDef => ({
  id,
  names,
  kind: 'days',
  usual,
  least: 0,
  most: 127,
});
/** A time of day, or none */
export const clock = (id: ParamId, usual: number, names: Translated): ParamDef => ({
  id,
  names,
  kind: 'clock',
  usual,
  least: -1,
  most: 1439,
});
export const date = (id: ParamId, usual: number, names: Translated): ParamDef => ({
  id,
  names,
  kind: 'date',
  usual,
  least: 101,
  most: 1231,
});
/** The length can come from another block */
export const T = (usual: number): ParamDef => ({
  ...time('T', usual, tr('Time T', 'Время T', 'Aeg T')),
  canRefer: true,
});
/** A threshold or an operand that can be the value of another block */
export const referred = (def: ParamDef): ParamDef => ({ ...def, canRefer: true });
export const PINS = number('pins', 4, 2, MOST_PINS, tr('Number of inputs', 'Сколько входов', 'Sisendite arv'));
export const ON_TIME = tr('On, TH', 'Включён, TH', 'Sees, TH');
export const OFF_TIME = tr('Off, TL', 'Выключен, TL', 'Väljas, TL');
export const WARN = [
  time('TW', 3, tr('Warning before the end, T!', 'Предупредить до конца за, T!', 'Hoiatus enne lõppu, T!')),
  time('TWL', 0.5, tr('Warning lasts, T!L', 'Длина предупреждения, T!L', 'Hoiatuse kestus, T!L')),
];
export const REGISTER = number('reg', 1, 1, 4, tr('Shift register', 'Регистр сдвига', 'Nihkeregister'));

// ---- pictures ----------------------------------------------------------------------
const BOX = 'M13 3h24v30H13z';
export const TWO = `${BOX}M4 11h9M4 25h9M37 18h9`;
export const ONE = `${BOX}M4 18h9M37 18h9`;
/** The circle of a turned output is open, its line begins behind it */
const NOT = 'M41.6 18a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 1 1 4.6 0';
export const turned = (d: string): string => `${d.replace('M37 18h9', 'M41.6 18h4.4')}${NOT}`;
export const OUT = `${BOX}M37 18h9`;
export const IN = `${BOX}M4 18h9`;

interface Rest {
  readonly pins?: readonly PinDef[];
  readonly out?: BlockDef['out'];
  readonly isInverted?: boolean;
  readonly openIsOne?: boolean;
  readonly mark?: string;
  readonly markX?: number;
  readonly icon?: string;
  readonly params?: readonly ParamDef[];
  readonly d: string;
  readonly t?: string;
  readonly size?: number;
  readonly y?: number;
}

export const block = (
  group: BlockGroup,
  type: BlockType,
  code: string,
  names: Translated,
  hint: Translated,
  r: Rest,
): BlockDef => ({
  type,
  code,
  names,
  hint,
  group,
  pins: r.pins ?? [],
  out: r.out ?? 'signal',
  isInverted: r.isInverted ?? false,
  openIsOne: r.openIsOne ?? false,
  mark: r.mark ?? '',
  markX: r.markX ?? 30,
  icon: r.icon ?? '',
  params: r.params ?? [],
  thumb: { d: r.d, mark: r.t ?? '', size: r.size ?? 13, y: r.y ?? 23 },
});
