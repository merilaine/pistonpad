import { findPart } from '../catalog/index.ts';
import { isContinuation } from '../catalog/links.ts';
import { RELAY } from './drive.ts';
import { linePoints } from './edit.ts';
import { type Net, netsOf, portKey } from './nets.ts';
import { portsOf } from './parts.ts';
import { type DrawItem, text, thin } from './shapes.ts';
import { sheetAt, sheetsOf } from './sheet.ts';
import type { Circuit, PlacedPart } from './types.ts';

/*
 * Numbers of the current paths above an electrical circuit, and under every relay
 * a small table: in which paths its contacts stand.
 */

const PLUS = 'el.electrical-connection-plus24-v';
const ZERO = ['el.electrical-connection-0-v', 'el.line-continuation'];

interface Column {
  readonly x: number;
  /** Upper line the path hangs on */
  readonly top: number;
  readonly sheet: string;
  /** Circuits one under another stand in different rows, circuits side by side share one */
  row: number;
}

/** Upper lines closer than this belong to one row of circuits */
const ROW_MM = 40;

const netsWith = (circuit: Circuit, nets: readonly Net[], types: readonly string[]): Net[] => {
  const keys = new Set(
    circuit.parts.filter((p) => types.includes(p.type)).flatMap((p) => portsOf(p).map((q) => portKey(p.id, q.id))),
  );
  return nets.filter((n) => n.lines.length > 0 && n.ends.some((e) => keys.has(e)));
};

/** Heights of a net on one sheet: it can go on at another one */
const heights = (circuit: Circuit, net: Net, sheet: string): number[] =>
  net.lines
    .flatMap((l) => linePoints(circuit, l))
    .filter((p) => sheetAt(circuit, p.x) === sheet)
    .map((p) => p.y);

const columnsOf = (circuit: Circuit, nets: readonly Net[]): Column[] => {
  const found: Column[] = [];
  for (const net of netsWith(circuit, nets, [PLUS])) {
    const ends = new Set(net.ends);
    const own: Column[] = [];
    for (const part of circuit.parts) {
      if (isContinuation(part.type)) continue;
      for (const port of portsOf(part)) {
        if (port.medium !== 'electric' || port.dir !== 'u' || !ends.has(portKey(part.id, port.id))) continue;
        if (own.some((c) => Math.abs(c.x - port.x) < 0.5)) continue;
        const sheet = sheetAt(circuit, port.x);
        own.push({ x: port.x, top: Math.min(port.y, ...heights(circuit, net, sheet)), sheet, row: 0 });
      }
    }
    found.push(...own);
  }
  const sheets = sheetsOf(circuit).map((s) => s.id);
  for (const sheet of sheets) {
    let [row, first] = [0, Number.NEGATIVE_INFINITY];
    for (const column of found.filter((c) => c.sheet === sheet).toSorted((a, b) => a.top - b.top)) {
      if (column.top - first > ROW_MM) [row, first] = [row + 1, column.top];
      column.row = row;
    }
  }
  return found.toSorted(
    (a, b) => sheets.indexOf(a.sheet) - sheets.indexOf(b.sheet) || a.row - b.row || a.x - b.x || a.top - b.top,
  );
};

type Kind = 'make' | 'break';
const kindsOf = (type: string): Kind[] =>
  type.includes('changeover') ? ['make', 'break'] : type.includes('break') ? ['break'] : ['make'];

const isContact = (part: PlacedPart): boolean => /^=KM?#$/.test(findPart(part.type)?.code ?? '');

const number = (x: number, y: number, value: number | string, size: number): DrawItem =>
  text(x, y, String(value), size, false, 'middle');

export interface PathOptions {
  /** Numbers of the current paths */
  readonly paths: boolean;
  /** Tables of contacts under the relays */
  readonly tables: boolean;
}

/** The numbers go on from sheet to sheet. Only what stands on the given sheet is returned */
export const pathItems = (
  circuit: Circuit,
  sheet?: string,
  show: PathOptions = { paths: true, tables: true },
): DrawItem[] => {
  if (!show.paths && !show.tables) return [];
  const here = (x: number): boolean => sheet === undefined || sheetAt(circuit, x) === sheet;
  const nets = netsOf(circuit);
  const columns = columnsOf(circuit, nets);
  if (columns.length === 0) return [];
  const out = columns.flatMap((c, i) => (show.paths && here(c.x) ? [number(c.x, c.top - 2.2, i + 1, 2.9)] : []));
  if (!show.tables) return out;
  const sheets = sheetsOf(circuit);
  /**
   * The path a contact stands in: of the circuit right above it, not of another one on the sheet.
   * Where the paths have no numbers, because the current comes from another sheet, it is the sheet: "/7"
   */
  const placeOf = ({ x, y }: PlacedPart): { readonly order: number; readonly value: number | string } => {
    const at = sheetAt(circuit, x);
    const onIt = columns.filter((c) => c.sheet === at);
    if (onIt.length === 0) {
      const page = sheets.find((s) => s.id === at)?.number ?? 1;
      return { order: columns.length + page, value: `/${page}` };
    }
    const row = Math.max(0, ...onIt.filter((c) => c.top <= y).map((c) => c.row));
    const same = onIt.filter((c) => c.row === row);
    const [best] = (same.length > 0 ? same : onIt).toSorted((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
    const path = best ? columns.indexOf(best) + 1 : 1;
    return { order: path, value: path };
  };
  const contacts = circuit.parts.filter(isContact);
  const zero = netsWith(circuit, nets, ZERO);
  const used: number[] = [];
  for (const relay of circuit.parts.filter((p) => RELAY.test(p.type) && p.name)) {
    const own = contacts.filter((c) => c.name === relay.name);
    if (own.length === 0) continue;
    const list = (kind: Kind): (number | string)[] =>
      own
        .filter((c) => kindsOf(c.type).includes(kind))
        .map(placeOf)
        .toSorted((a, b) => a.order - b.order)
        .map((p) => p.value);
    const [breaks, makes] = [list('break'), list('make')];
    const rows = Math.max(breaks.length, makes.length);
    const { x } = relay;
    if (!here(x)) continue;
    // under the 0 V line the relay hangs on
    const keys = new Set(portsOf(relay).map((q) => portKey(relay.id, q.id)));
    const floor = Math.max(
      -1,
      ...zero.filter((n) => n.ends.some((e) => keys.has(e))).flatMap((n) => heights(circuit, n, sheetAt(circuit, x))),
    );
    // relays one above another share a column: their tables stand one under another
    const start = Math.max(floor, relay.y + 7.5, ...used.filter((_, i) => i % 2 === 1 && used[i - 1] === x)) + 2.5;
    const height = 4.6 + rows * 3.4;
    used.push(x, start + height);
    out.push(
      thin(`M${x} ${start}V${start + height}M${x - 4.5} ${start + 4.2}H${x + 4.5}`),
      thin(`M${x - 2.6} ${start}v1h1.1M${x - 2.6} ${start + 3.6}v-.8l1.4 -2.1`),
      thin(`M${x + 2.8} ${start}v1M${x + 2.8} ${start + 3.6}v-.8l-1.3 -1.9`),
    );
    breaks.forEach((v, i) => {
      out.push(number(x - 2.3, start + 7.2 + i * 3.4, v, 2.6));
    });
    makes.forEach((v, i) => {
      out.push(number(x + 2.3, start + 7.2 + i * 3.4, v, 2.6));
    });
  }
  return out;
};
