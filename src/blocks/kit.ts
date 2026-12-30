import type { Translated } from '../i18n/lang.ts';
import type { Look } from './clock.ts';
import type { BlockType } from './list.ts';
import type { ParamDef, ParamId, PinDef } from './settings.ts';
import type { Words } from './words.ts';
import type { BlockWork } from './work.ts';

/* What a block of a logic module is described with. Every block has a file of its own in the folder of its group */

export type BlockGroup = 'io' | 'logic' | 'timers' | 'counters' | 'analog' | 'other';

/** Where the settings stand in a file of LOGO!Soft Comfort: name of the field there → setting here */
export interface LogoFields {
  /** Class of the block in the file */
  readonly name: string;
  /** Other classes that are read as this block */
  readonly also?: readonly string[];
  readonly times?: Readonly<Record<string, ParamId>>;
  readonly amounts?: Readonly<Record<string, ParamId>>;
  readonly counts?: Readonly<Record<string, ParamId>>;
  /** The block multiplies what it measures and adds something to it */
  readonly hasScale?: boolean;
  /** Numbers that stand in the file once more, under other names */
  readonly twins?: Readonly<Partial<Record<ParamId, readonly string[]>>>;
}

export interface BlockDef {
  readonly type: BlockType;
  /** Short name, the same in every language: TON */
  readonly code: string;
  readonly names: Translated;
  readonly hint: Translated;
  readonly group: BlockGroup;
  readonly pins: readonly PinDef[];
  readonly params: readonly ParamDef[];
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
  /** Picture for the library, 50 × 36 */
  readonly thumb: { readonly d: string; readonly mark: string; readonly size: number; readonly y: number };

  /** What the block does. Terminals and flags have none: they get their signal from simulation/logic.ts */
  readonly work?: () => BlockWork;
  /** A block with a clock is on at this time */
  readonly looks?: Look;
  /** What is shown while the program runs: a time, a time beside its limit, how many, or a number that is measured */
  readonly reads?: 'time' | 'timeOfLimit' | 'count' | 'number';
  /** A setting of another block can take its value from here */
  readonly isSource?: boolean;
  /** Settings under the block, line by line */
  readonly words?: (w: Words) => readonly string[];
  /** The only time stands inside the block, not under it */
  readonly isTimeInside?: boolean;

  /** So many of them are in a module, each with a number of its own: M1…M64 */
  readonly howMany?: number;
  /** Constants have no name */
  readonly isNameless?: boolean;
  /** The same block in LOGO!Soft Comfort. "undefined" when it has none: then it cannot go into an .lsc file */
  readonly logo: LogoFields | undefined;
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

type Usual = 'pins' | 'params' | 'out' | 'isInverted' | 'openIsOne' | 'mark' | 'markX' | 'icon';
interface Picture {
  readonly d: string;
  readonly mark?: string;
  readonly size?: number;
  readonly y?: number;
}
export type BlockSpec = Omit<BlockDef, Usual | 'thumb'> &
  Partial<Pick<BlockDef, Usual>> & { readonly picture: Picture };

export const block = ({ picture, ...own }: BlockSpec): BlockDef => ({
  pins: [],
  params: [],
  out: 'signal',
  isInverted: false,
  openIsOne: false,
  mark: '',
  markX: 30,
  icon: '',
  ...own,
  thumb: { mark: '', size: 13, y: 23, ...picture },
});

/** AND, OR and the like: as many inputs as the user has chosen */
export const gate = (
  own: Omit<BlockSpec, 'group' | 'pins' | 'params' | 'picture'> & { readonly mark: string },
): BlockDef =>
  block({
    group: 'logic',
    pins: numbered,
    params: [PINS],
    picture: { d: own.isInverted ? turned(TWO) : TWO, mark: own.mark },
    ...own,
  });
