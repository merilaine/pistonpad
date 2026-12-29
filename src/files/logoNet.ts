import type { JavaObject } from './javaStream.ts';
import { listOf, numberOf, objectOf, wordsOf } from './javaValues.ts';

/*
 * What is joined with what in a program of LOGO!Soft Comfort, before it becomes a program here. Own blocks of the user
 * (UDF) are opened: the blocks inside them stand in the program like all others. A ladder diagram is turned into
 * blocks: contacts one after another are an AND, branches are an OR.
 */

export interface Place {
  readonly x: number;
  readonly y: number;
}
export interface Line {
  /** Name of the input in the file */
  readonly pin: string;
  readonly from: Cell | undefined;
  readonly not: boolean;
  /** Reads a signal that is made somewhere else in the ladder diagram, so it says nothing about the order */
  readonly isRead?: boolean;
}
/** One block to be */
export interface Cell {
  /** Name of the class in the file */
  readonly name: string;
  /** Holds the number and the settings. AND and OR made of contacts have none */
  readonly source: JavaObject | undefined;
  readonly lines: Line[];
  at: Place | undefined;
  /** "B5, Pump": the own block it was inside */
  readonly own?: string;
}
/** A symbol of the ladder diagram and the block here that it reads or switches */
export interface Rung {
  readonly source: JavaObject;
  readonly kind: 'contact' | 'coil' | 'number' | 'numberCoil' | 'box';
  readonly not: boolean;
  readonly cell: Cell;
  /** Where its inputs come from. Nothing: from the rail on the left */
  readonly inputs: readonly {
    readonly pin: string;
    readonly input: JavaObject;
    readonly from: readonly (JavaObject | undefined)[];
  }[];
}
export interface Net {
  readonly rungs: readonly Rung[];
  readonly cells: readonly Cell[];
  readonly isLadder: boolean;
  /** Own blocks of the user that were opened */
  readonly opened: readonly string[];
  /** Lines that lead nowhere here */
  readonly lost: number;
}

const COLUMN = 95;
const ROW = 46;

const isRail = (o: JavaObject): boolean => o.name === 'LeftPowerRailBlock';
const isValue = (c: JavaObject): boolean => !c.name.startsWith('Parameter');
export const inputsOf = (o: JavaObject): JavaObject[] => listOf(o.get('fInConnectors')).filter(isValue);
const pinName = (c: JavaObject): string => wordsOf(c.get('fConnectorName')) || '1';
const ownerOf = (c: JavaObject | undefined): JavaObject | undefined =>
  objectOf(objectOf(c?.get('fPreviousConnector'))?.get('fOwner'));

/** How many blocks stand one after another before this one. Lines that go round are left out */
const columnsOf = (cells: readonly Cell[]): Map<Cell, number> => {
  const done = new Map<Cell, number>();
  const open = new Set<Cell>();
  const inside = new Set(cells);
  const visit = (c: Cell): number => {
    const known = done.get(c);
    if (known !== undefined) return known;
    open.add(c);
    let column = 0;
    for (const { from, isRead } of c.lines)
      if (from && inside.has(from) && !open.has(from)) column = Math.max(column, isRead ? 1 : visit(from) + 1);
    open.delete(c);
    done.set(c, column);
    return column;
  };
  for (const c of cells) visit(c);
  return done;
};

// ---- function block diagram ---------------------------------------------------------
const blockNet = (sources: readonly JavaObject[], places: ReadonlyMap<JavaObject, Place>): Net => {
  const cells = new Map<JavaObject, Cell>();
  const opened: { readonly name: string; readonly at: Place; readonly cells: Cell[] }[] = [];
  const add = (o: JavaObject, own?: string): Cell[] => {
    if (cells.has(o) || o.name === 'DeputyBlock') return [];
    if (o.name === 'UDFBlock') {
      const title = wordsOf(o.get('fUserDefinedName')) || wordsOf(o.get('identifier')) || 'UDF';
      const name = own ?? [`B${numberOf(o.get('fBlockNumber')) ?? ''}`, title].join(', ');
      const inner = listOf(o.get('children')).flatMap((c) => add(c, name));
      if (own === undefined) opened.push({ name, at: places.get(o) ?? { x: 0, y: 0 }, cells: inner });
      return inner;
    }
    const cell: Cell = { name: o.name, source: o, lines: [], at: places.get(o), ...(own ? { own } : {}) };
    cells.set(o, cell);
    return [cell];
  };
  for (const o of sources) add(o);

  let lost = 0;
  const low: Cell[] = [];
  for (const [o, cell] of cells)
    for (const c of inputsOf(o)) {
      let not = c.get('fNegated') === true;
      let from = ownerOf(c);
      const gone = new Set<JavaObject>();
      // an own block is entered and left through its deputies
      while (from && !cells.has(from) && !gone.has(from)) {
        gone.add(from);
        const inner: JavaObject | undefined = inputsOf(from)[0];
        if (inner?.get('fNegated') === true) not = !not;
        from = ownerOf(inner);
      }
      let source = from && cells.get(from);
      if (!source && gone.size > 0) {
        if (from || [...gone].some((g) => g.name !== 'DeputyBlock')) lost++;
        else {
          // an input of an own block without a line is 0
          source = {
            name: 'LowBlock',
            source: undefined,
            lines: [],
            at: undefined,
            ...(cell.own ? { own: cell.own } : {}),
          };
          low.push(source);
          opened.find((u) => u.cells.includes(cell))?.cells.push(source);
        }
      }
      cell.lines.push({ pin: pinName(c), from: source, not });
    }

  // the inside of an own block needs more room than the block had: everything behind it moves
  const all = [...cells.values(), ...low];
  const wide = new Map<number, number>();
  const high = new Map<number, number>();
  const most = (m: Map<number, number>, key: number, value: number): void => {
    m.set(key, Math.max(m.get(key) ?? 0, value));
  };
  const inner = new Map<Cell, Place>();
  for (const u of opened) {
    const columns = columnsOf(u.cells);
    const rows = new Map<number, number>();
    for (const c of u.cells) {
      const column = columns.get(c) ?? 0;
      const row = rows.get(column) ?? 0;
      rows.set(column, row + 1);
      inner.set(c, { x: u.at.x + column * COLUMN, y: u.at.y + row * ROW });
    }
    most(wide, u.at.x, (Math.max(0, ...rows.keys()) + 0.5) * COLUMN);
    most(high, u.at.y, Math.max(0, Math.max(0, ...rows.values()) - 2) * ROW);
  }
  const before = (m: ReadonlyMap<number, number>, v: number): number =>
    [...m].reduce((sum, [from, by]) => (from < v ? sum + by : sum), 0);
  if (opened.length > 0)
    for (const c of all) {
      const home = opened.find((u) => u.cells.includes(c))?.at ?? c.at;
      const now = inner.get(c) ?? c.at;
      if (home && now) c.at = { x: now.x + before(wide, home.x), y: now.y + before(high, home.y) };
    }
  return { rungs: [], cells: all, isLadder: false, opened: opened.map((u) => u.name), lost };
};

// ---- ladder diagram -----------------------------------------------------------------
interface Signal {
  readonly from: Cell | undefined;
  readonly not: boolean;
  readonly isRead?: boolean;
}

const CONTACTS = ['ContactBlock', 'NegativContactBlock', 'AnalogContactBlock'];
const COILS = ['CoilBlock', 'NegativCoilBlock', 'AnalogCoilBlock'];
const MOST_INPUTS = 8;

const ladderNet = (sources: readonly JavaObject[], places: ReadonlyMap<JavaObject, Place>): Net => {
  const cells: Cell[] = [];
  const make = (name: string, at: Place | undefined, source?: JavaObject): Cell => {
    const cell: Cell = { name, source, lines: [], at };
    cells.push(cell);
    return cell;
  };
  let lost = 0;
  const previousOf = (c: JavaObject | undefined): JavaObject[] => {
    const several = listOf(c?.get('fPreviousConnectors'));
    const one = objectOf(c?.get('fPreviousConnector'));
    return (several.length > 0 ? several : one ? [one] : []).flatMap((p) => objectOf(p.get('fOwner')) ?? []);
  };
  const uses = new Map<JavaObject, number>();
  for (const o of sources)
    for (const c of inputsOf(o)) for (const p of previousOf(c)) uses.set(p, (uses.get(p) ?? 0) + 1);

  const terminals = new Map<string, Cell>();
  const terminal = (o: JavaObject, at: Place | undefined): Cell => {
    const key = `${o.name}/${numberOf(o.get('fBlockNumber')) ?? ''}`;
    const cell = terminals.get(key) ?? make(o.name, at, o);
    terminals.set(key, cell);
    return cell;
  };
  const special = new Map<JavaObject, Cell>();
  /** The block that makes a signal: a terminal, the output behind a coil, or a timer */
  const makerOf = (o: JavaObject, at: Place | undefined): Cell => {
    const out = objectOf(o.get('fReferencedOutputBlock'));
    if (COILS.includes(o.name)) return terminal(out ?? o, places.get(o) ?? at);
    if (sources.includes(o)) {
      const cell = special.get(o) ?? make(o.name, places.get(o), o);
      special.set(o, cell);
      return cell;
    }
    return terminal(o, at);
  };

  const afters = new Map<JavaObject, Signal>();
  const joins = new Map<string, Signal>();
  const names = new Map<JavaObject, number>(sources.map((o, i) => [o, i]));
  const joined = (name: string, signals: readonly Signal[], at: Place | undefined): Signal => {
    const [first] = signals;
    if (signals.length === 1 && first) return first;
    const cell = make(name, at);
    // more than a block has inputs for: the rest goes into another one before it
    const rest = signals.length > MOST_INPUTS ? joined(name, signals.slice(MOST_INPUTS - 1), at) : undefined;
    const own = rest ? [...signals.slice(0, MOST_INPUTS - 1), rest] : signals;
    cell.lines.push(...own.map((s, i) => ({ pin: String(i + 1), ...s })));
    return { from: cell, not: false };
  };
  /** The state of the wire that comes to an input. Nothing when no wire comes */
  const wire = (c: JavaObject | undefined, at: Place | undefined): Signal | undefined => {
    const all = previousOf(c);
    if (all.length === 0) return undefined;
    if (all.some(isRail)) return { from: make('HighBlock', at), not: false };
    const key = [...new Set(all.map((o) => names.get(o) ?? -1))].toSorted((a, b) => a - b).join();
    const known = joins.get(key);
    if (known) return known;
    const signal = joined(
      'OrBlock',
      [...new Set(all)].map(after),
      all.map((o) => places.get(o)).toSorted((a, b) => (a?.y ?? 0) - (b?.y ?? 0))[0] ?? at,
    );
    joins.set(key, signal);
    return signal;
  };
  /** Contacts one after another without a branch between them become one AND */
  const chain = (o: JavaObject): Signal[] => {
    const [input] = inputsOf(o);
    const all = previousOf(input);
    const [one] = all;
    const here = places.get(o);
    const maker = objectOf(objectOf(o.get('fValueSourceInConnector'))?.get('fPreviousConnector'))?.get('fOwner');
    const value = objectOf(maker);
    if (!value) lost++;
    const own: Signal = {
      from: value ? makerOf(value, here) : make('LowBlock', here),
      not: o.name === 'NegativContactBlock',
      isRead: true,
    };
    if (all.length === 0) return [{ from: make('LowBlock', here), not: false }, own];
    if (all.some(isRail) || o.name === 'AnalogContactBlock') return [own];
    if (all.length === 1 && one && CONTACTS.includes(one.name) && uses.get(one) === 1) return [...chain(one), own];
    const before = wire(input, here);
    return before ? [before, own] : [own];
  };
  const after = (o: JavaObject): Signal => {
    const known = afters.get(o);
    if (known) return known;
    const signal = CONTACTS.includes(o.name)
      ? joined('AndBlock', chain(o), places.get(o))
      : { from: makerOf(o, places.get(o)), not: false };
    afters.set(o, signal);
    return signal;
  };

  for (const o of sources) {
    if (CONTACTS.includes(o.name) || isRail(o)) continue;
    const cell = makerOf(o, places.get(o));
    for (const c of inputsOf(o)) {
      const signal = wire(c, places.get(o));
      const not = ((signal?.not ?? false) !== (c.get('fNegated') === true)) !== (o.name === 'NegativCoilBlock');
      cell.lines.push({
        pin: COILS.includes(o.name) ? '1' : pinName(c),
        from: signal?.from,
        not: signal || o.name !== 'NegativCoilBlock' ? not : false,
        ...(signal?.isRead ? { isRead: true } : {}),
      });
    }
  }

  const kinds: Readonly<Record<string, Rung['kind']>> = {
    ContactBlock: 'contact',
    NegativContactBlock: 'contact',
    AnalogContactBlock: 'number',
    CoilBlock: 'coil',
    NegativCoilBlock: 'coil',
    AnalogCoilBlock: 'numberCoil',
  };
  const rungs = sources.flatMap((o): Rung[] => {
    if (isRail(o)) return [];
    const value = objectOf(
      objectOf(objectOf(o.get('fValueSourceInConnector'))?.get('fPreviousConnector'))?.get('fOwner'),
    );
    const maker = CONTACTS.includes(o.name) ? value : o;
    if (!maker) return [];
    return [
      {
        source: o,
        kind: kinds[o.name] ?? 'box',
        not: o.name.startsWith('Negativ'),
        cell: makerOf(maker, places.get(o)),
        inputs: inputsOf(o).map((input) => ({
          pin: pinName(input),
          input,
          from: previousOf(input).map((p) => (isRail(p) ? undefined : p)),
        })),
      },
    ];
  });

  // rungs keep their height, and inside them everything goes from left to right
  const columns = columnsOf(cells);
  const taken = new Map<string, number>();
  for (const c of cells) {
    const [column, y] = [columns.get(c) ?? 0, c.at?.y ?? 0];
    const key = `${column}/${y}`;
    const below = taken.get(key) ?? 0;
    taken.set(key, below + 1);
    c.at = { x: column * COLUMN, y: y + below * (ROW / 2) };
  }
  return { rungs, cells, isLadder: true, opened: [], lost };
};

export const netOf = (diagram: JavaObject, isLadder: boolean, places: ReadonlyMap<JavaObject, Place>): Net => {
  const sources = [...new Set(listOf(diagram.get('fBlockVector')))];
  return isLadder ? ladderNet(sources, places) : blockNet(sources, places);
};
