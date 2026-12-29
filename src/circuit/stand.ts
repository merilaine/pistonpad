import { type Draft, produce } from 'immer';
import { MODULE, type TerminalLetter } from '../catalog/module.ts';
import { type Point, round, snap } from '../geometry.ts';
import type { Lang } from '../i18n/lang.ts';
import { addPart, connect, linePoints, nearestOnPath, splitLine } from './edit.ts';
import { paperFor } from './logicPlace.ts';
import { portsOf } from './parts.ts';
import { emptyCircuit } from './sheet.ts';
import type { Circuit, Line, LineEnd, LogicProgram, PlacedPart } from './types.ts';

/*
 * A test stand for a program: a module with a switch at every input and a lamp at every output.
 * With it a program that was made somewhere else can be tried out at once.
 */

/** A switch that stays, a button that springs back, or one that breaks the circuit while it is pressed */
export type InputKind = 'switch' | 'button' | 'break';
export interface TerminalInfo {
  readonly n: number;
  /** What the user calls it, empty without a name */
  readonly label: string;
  readonly kind: InputKind;
}
export type Terminals = Readonly<Record<TerminalLetter, readonly TerminalInfo[]>>;

const INPUT_PARTS: Readonly<Record<InputKind, { readonly type: string; readonly from: string; readonly to: string }>> =
  {
    switch: { type: 'el.detent-switch-make', from: '3', to: '4' },
    button: { type: 'el.pushbutton-make', from: '3', to: '4' },
    break: { type: 'el.pushbutton-break', from: '1', to: '2' },
  };
/** Index of red among the colours of a lamp */
const RED = 2;
const TRACK = 2.5;
const LEFT = 20;
const LEAST_PITCH = 22.5;
/** Height of the switches and lamps from the middle to a port */
const HALF = 7.5;
const LONGEST_NAME = 16;
const LETTER_MM = 2.3;

/** "S3 Motor on": short enough to stand beside the next one */
const nameFor = (letter: string, { n, label }: TerminalInfo): string => {
  const words = label.length > LONGEST_NAME ? `${label.slice(0, LONGEST_NAME - 1).trimEnd()}…` : label;
  return `${letter}${n}${words ? ` ${words}` : ''}`;
};

/** One upright piece of the drawing: from a rail over a part to a terminal */
interface Column {
  readonly port: string;
  readonly name: string;
  readonly part?: {
    readonly type: string;
    readonly rail: string;
    readonly own: string;
    readonly fields?: PlacedPart['fields'];
  };
}

/** Columns from left to right with their places. The first one is the supply of the module itself */
const spaced = (columns: readonly Column[]): { readonly column: Column; readonly x: number }[] => {
  let x = LEFT + 15;
  return columns.map((column, i) => {
    const place = x;
    const next = columns[i + 1];
    // the name stands to the right of its part, the next part begins 10 mm before its middle
    x += next?.part
      ? column.part
        ? Math.max(LEAST_PITCH, Math.ceil((column.name.length * LETTER_MM + 12.5) / TRACK) * TRACK)
        : 20
      : 0;
    return { column, x: place };
  });
};

export const standFor = (name: string, program: LogicProgram, terminals: Terminals, lang: Lang): Circuit =>
  produce(emptyCircuit('electric', name, lang), (s: Draft<Circuit>) => {
    const upper = spaced([
      { port: '+', name: '' },
      ...terminals.I.map((t) => {
        const { type, from, to } = INPUT_PARTS[t.kind];
        return { port: `I${t.n}`, name: nameFor('S', t), part: { type, rail: from, own: to } };
      }),
      // a steady voltage that can be changed while the program runs
      ...terminals.AI.map((t) => ({
        port: `AI${t.n}`,
        name: nameFor('U', t),
        part: { type: 'el.function-generator', rail: '', own: '1', fields: { ampV: 0, offsetV: 5 } },
      })),
    ]);
    const lower = spaced([
      { port: '-', name: '' },
      ...terminals.Q.map((t) => ({
        port: `Q${t.n}`,
        name: nameFor('H', t),
        part: { type: 'el.indicator-light', rail: '2', own: '1', fields: { lampColour: RED } },
      })),
      ...terminals.AQ.map((t) => ({
        port: `AQ${t.n}`,
        name: nameFor('P', t),
        part: { type: 'el.voltmeter', rail: '2', own: '1' },
      })),
    ]);
    const most = (list: readonly TerminalInfo[], least: number): number => Math.max(least, ...list.map((t) => t.n));
    const right = Math.max(...[...upper, ...lower].map((c) => c.x + c.column.name.length * LETTER_MM + 10));

    // the module stands under the middle of the switches
    const module = addPart(s, MODULE, { x: 0, y: 0 });
    const part = s.parts.find((p) => p.id === module);
    if (!part) return;
    part.name = 'A1';
    part.program = program as Draft<LogicProgram>;
    part.fields = {
      ...part.fields,
      inputs: most(terminals.I, 8),
      outputs: most(terminals.Q, 4),
      analogInputs: most(terminals.AI, 0),
      analogOutputs: most(terminals.AQ, 0),
    };
    const ports = portsOf(part as PlacedPart);
    const [from, to] = [Math.min(...ports.map((p) => p.x)), Math.max(...ports.map((p) => p.x))];
    part.x = Math.max(LEFT + 15 - from, snap((LEFT + right) / 2 - (from + to) / 2, TRACK * 2));
    const xOf = new Map(ports.map((p) => [p.id, p.x + (part.x ?? 0)]));

    /** Every line gets its own height, so that none crosses another one: the outer ones run nearest to the module */
    const tracks = (columns: typeof upper): Map<string, number> => {
      const out = new Map<string, number>();
      const isLeft = (c: (typeof upper)[number]): boolean => c.x < (xOf.get(c.column.port) ?? 0);
      const left = columns.filter(isLeft);
      const others = columns.filter((c) => !isLeft(c));
      left.forEach((c, i) => {
        out.set(c.column.port, left.length - i);
      });
      others.forEach((c, i) => {
        out.set(c.column.port, i + 1);
      });
      return out;
    };
    const [above, below] = [tracks(upper), tracks(lower)];
    const railTop = 30;
    const partsTop = railTop + 15;
    const deepest = (m: ReadonlyMap<string, number>): number => (Math.max(0, ...m.values()) + 1) * TRACK;
    const up = Math.min(...ports.map((p) => p.y));
    part.y = snap(partsTop + HALF + deepest(above) - up, TRACK);
    const downPort = part.y + Math.max(...ports.map((p) => p.y));
    const partsLow = snap(downPort + deepest(below) + HALF, TRACK);
    const railLow = partsLow + 15;

    const side = (
      columns: typeof upper,
      rail: number,
      source: string,
      middle: number,
      heights: ReadonlyMap<string, number>,
      sign: 1 | -1,
    ): void => {
      const supply = addPart(s, source, { x: LEFT, y: rail });
      const onRail: { readonly x: number; readonly end: LineEnd; readonly bends: Point[] }[] = [];
      for (const { column, x } of columns) {
        const terminal: LineEnd = { part: module, port: column.port };
        const height = round(middle + sign * (HALF + (heights.get(column.port) ?? 1) * TRACK));
        const turn = [
          { x, y: height },
          { x: xOf.get(column.port) ?? x, y: height },
        ];
        if (!column.part) {
          onRail.push({ x, end: terminal, bends: turn });
          continue;
        }
        const { type, rail: railPort, own, fields } = column.part;
        const isBeside = railPort === '';
        const id = addPart(s, type, { x: isBeside ? x - HALF : x, y: middle });
        const added = s.parts.find((p) => p.id === id);
        if (added) {
          added.name = column.name;
          added.fields = { ...added.fields, ...fields };
        }
        connect(s, { part: id, port: own }, terminal, turn);
        if (!isBeside) onRail.push({ x, end: { part: id, port: railPort }, bends: [] });
      }
      // one long line to the last part, the others branch off it
      const last = onRail.at(-1);
      if (!last) return;
      connect(s, { part: supply, port: '1' }, last.end, [{ x: last.x, y: rail }, ...last.bends]);
      for (const c of onRail.slice(0, -1)) {
        const at = { x: c.x, y: rail };
        const line = s.lines.find((l) => {
          const near = nearestOnPath(linePoints(s as Circuit, l as Line), at);
          return near !== undefined && Math.hypot(near.at.x - at.x, near.at.y - at.y) < 0.1;
        });
        if (line) connect(s, { node: splitLine(s, line.id, at) }, c.end, c.bends);
      }
    };
    side(upper, railTop, 'el.electrical-connection-plus24-v', partsTop, above, 1);
    side(lower, railLow, 'el.electrical-connection-0-v', partsLow, below, -1);
    // the title block stands under the drawing
    s.sheet = paperFor(Math.max(right, part.x + to) + 15, railLow + 50) as Draft<Circuit>['sheet'];
  });
