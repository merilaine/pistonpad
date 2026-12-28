import { round, UNIT_MM } from '../geometry.ts';
import type { Fields, PartDef, PortDef, Shape } from './types.ts';

/* The logic module: a small controller. Its program is drawn from blocks, see blocks.ts */

export const MODULE = 'el.logic-module';
export const isModule = (type: string): boolean => type === MODULE;

/** So many inputs and outputs a module can have */
export const MOST_TERMINALS = 32;
/** The same for terminals of 0–10 V */
export const MOST_ANALOG = 8;
/** One terminal is two grid steps wide */
const CELL = 12;
const [TOP, BOTTOM] = [-30, 30];
const ROW = 10;
const LEAD = 6;

export interface ModuleBody extends Pick<PartDef, 'shape' | 'ports' | 'flows' | 'box'> {
  /** What stands in the cells of the terminals, millimetres from the middle of the part */
  readonly names: readonly { readonly name: string; readonly x: number; readonly y: number }[];
  readonly cell: { readonly w: number; readonly h: number };
}
const built = new Map<string, ModuleBody>();

const terminals = (value: number | undefined): number => Math.min(MOST_TERMINALS, Math.max(1, Math.round(value ?? 8)));

const analog = (value: number | undefined): number => Math.min(MOST_ANALOG, Math.max(0, Math.round(value ?? 0)));

export const TERMINAL_FIELDS = ['inputs', 'outputs', 'analogInputs', 'analogOutputs'] as const;
export type TerminalField = (typeof TERMINAL_FIELDS)[number];
/** I3, Q1, AI2, AQ1 */
export const LETTERS = { inputs: 'I', outputs: 'Q', analogInputs: 'AI', analogOutputs: 'AQ' } as const;
export type TerminalLetter = (typeof LETTERS)[TerminalField];
export const fieldOfLetter = (letter: string): TerminalField | undefined =>
  TERMINAL_FIELDS.find((f) => LETTERS[f] === letter);
/** A module can be without analog terminals, but not without the others */
export const rangeOf = (field: TerminalField): readonly [least: number, most: number] =>
  field === 'inputs' || field === 'outputs' ? [1, MOST_TERMINALS] : [0, MOST_ANALOG];

/** Terminals of a module as its owner has chosen them */
export const sizeOf = (fields: Fields): Readonly<Record<TerminalField, number>> => ({
  inputs: terminals(fields.inputs),
  outputs: terminals(fields.outputs),
  analogInputs: analog(fields.analogInputs),
  analogOutputs: analog(fields.analogOutputs),
});

/** Drawing of a module: supply and inputs above, 0 V and outputs below. The analog terminals come last */
export const moduleBody = (fields: Fields): ModuleBody => {
  const { inputs, outputs, analogInputs, analogOutputs } = sizeOf(fields);
  const key = `${inputs}/${outputs}/${analogInputs}/${analogOutputs}`;
  const known = built.get(key);
  if (known) return known;
  const most = Math.max(inputs + analogInputs, outputs + analogOutputs) + 1;
  // the ports stand on the grid for every number of terminals
  const left = -CELL * Math.floor(most / 2) - CELL / 2;
  const right = left + CELL * most;
  const at = (i: number): number => left + CELL * i + CELL / 2;
  const body = `M${left} ${TOP}H${right}V${BOTTOM}H${left}z`;
  const some = (letter: TerminalLetter, count: number): string[] =>
    Array.from({ length: count }, (_, i) => `${letter}${i + 1}`);
  const upper = ['+24V', ...some('I', inputs), ...some('AI', analogInputs)];
  const lower = ['0V', ...some('Q', outputs), ...some('AQ', analogOutputs)];
  const row = (names: readonly string[], y: number, side: 1 | -1): string => {
    const inner = y - side * ROW;
    const walls = names.map((_, i) => (at(i) + CELL / 2 < right ? `M${at(i) + CELL / 2} ${y}V${inner}` : ''));
    const leads = names.map((_, i) => `M${at(i)} ${y}V${y + side * LEAD}`);
    return `M${left} ${inner}H${left + CELL * names.length}${walls.join('')}${leads.join('')}`;
  };
  const d = `${body}${row(upper, TOP, -1)}${row(lower, BOTTOM, 1)}`;
  const shape: Shape = { d, dashed: '', solid: '', body };
  const mm = (v: number): number => round(v * UNIT_MM);
  const port = (id: string, i: number, isUp: boolean): PortDef => ({
    id,
    label: '',
    x: mm(at(i)),
    y: mm(isUp ? TOP - LEAD : BOTTOM + LEAD),
    dir: isUp ? 'u' : 'd',
    medium: 'electric',
  });
  const result: ModuleBody = {
    shape,
    ports: [
      ...upper.map((name, i) => port(i === 0 ? '+' : name, i, true)),
      ...lower.map((name, i) => port(i === 0 ? '-' : name, i, false)),
    ],
    flows: [],
    box: { x0: mm(left), y0: mm(TOP - LEAD), x1: mm(right), y1: mm(BOTTOM + LEAD) },
    names: [
      ...upper.map((name, i) => ({ name, x: mm(at(i)), y: mm(TOP + ROW / 2) })),
      ...lower.map((name, i) => ({ name, x: mm(at(i)), y: mm(BOTTOM - ROW / 2) })),
    ],
    cell: { w: mm(CELL), h: mm(ROW) },
  };
  built.set(key, result);
  return result;
};

/** Small picture for the library: a box with a few terminals */
const THUMB = {
  d: `M-24 -12H24V12H-24zM-24 -5H24M-24 5H24${[-16, -8, 0, 8, 16].map((x) => `M${x} -12V-5M${x} 12V5`).join('')}${[-20, -12, -4, 4, 12, 20].map((x) => `M${x} -12V-16M${x} 12V16`).join('')}`,
};

const FIELDS: Fields = { inputs: 8, outputs: 8 };
const { shape, ports, flows, box } = moduleBody(FIELDS);

export const moduleParts: readonly PartDef[] = [
  {
    id: MODULE,
    group: 'el.logic',
    code: 'A#',
    names: { en: 'Logic module', ru: 'Логический модуль', et: 'Loogikamoodul' },
    short: 'Логи­ческий модуль',
    fields: FIELDS,
    shape,
    ports,
    flows,
    box,
    thumb: { shape: { d: THUMB.d, dashed: '', solid: '', body: '' }, box: { x0: -24, y0: -16, x1: 24, y1: 16 } },
  },
];
