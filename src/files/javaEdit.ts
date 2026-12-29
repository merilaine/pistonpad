import {
  arrayOf,
  type ClassInfo,
  HAS_OWN_WRITER,
  IS_EXTERNAL,
  IS_SERIALIZABLE,
  type Item,
  isInfo,
  isPlain,
  JavaObject,
  type JavaPart,
  JavaText,
  type JavaValue,
  makeArray,
  plainValue,
} from './javaStream.ts';
import { objectOf } from './javaValues.ts';

/* Changes the objects of a Java stream: other values, longer lists, and copies of objects from another stream */

/** Puts anything into a field that holds an object: another object, a list, or nothing */
export const put = (o: JavaObject | undefined, field: string, item: Item): boolean => {
  for (const part of o?.parts.toReversed() ?? []) {
    const i = part.info.fields.findIndex((f) => f.name === field && !isPlain(f.type));
    if (i < 0) continue;
    part.values[i] = item;
    o?.fields.set(field, plainValue(item));
    return true;
  }
  return false;
};

/** The elements of a Vector as they are, without the free places behind them */
export const elementsOf = (vector: JavaValue | undefined): JavaValue[] => {
  const own = objectOf(vector);
  const list = own?.get('elementData');
  const count = own?.get('elementCount');
  return Array.isArray(list) && typeof count === 'number' ? list.slice(0, count) : [];
};
/** Gives a Vector other elements. It keeps its free places, and grows as Java would let it grow */
export const fill = (vector: JavaObject | undefined, items: readonly Item[]): boolean => {
  const old = vector?.get('elementData');
  const own = Array.isArray(old) ? arrayOf(old) : undefined;
  if (!vector || !own) return false;
  let room = Math.max(own.items.length, 1);
  while (room < items.length) room *= 2;
  const all = Array.from({ length: room }, (_, i): Item => items[i] ?? null);
  return put(vector, 'elementData', makeArray(own.info, all)) && vector.set('elementCount', items.length);
};

/** An empty Vector, made like another one, with the ten places Java begins with */
export const vectorLike = (other: JavaObject | undefined): JavaObject | undefined => {
  const list = other?.get('elementData');
  const own = Array.isArray(list) ? arrayOf(list) : undefined;
  if (!other || !own) return undefined;
  const made = other.copy();
  put(made, 'elementData', makeArray(own.info, new Array(10).fill(null)));
  made.set('elementCount', 0);
  return made;
};

/** Other words after the fields of an object: the pairs of a table */
const setNotes = (o: JavaObject, notes: readonly Item[]): boolean => {
  const part = o.parts.find((p) => p.notes?.some((n) => n instanceof Uint8Array));
  if (!part?.notes) return false;
  part.notes.splice(0, part.notes.length, ...notes);
  o.extra.splice(0, o.extra.length, ...o.parts.flatMap((p) => p.notes ?? []).map(plainValue));
  return true;
};
/** Changes the pairs of a Hashtable. The first eight bytes are its size and how many pairs follow */
export const editTable = (table: JavaObject | undefined, change: (pairs: Map<string, Item>) => void): boolean => {
  const notes = table?.parts.find((p) => p.notes?.some((n) => n instanceof Uint8Array))?.notes;
  const [head, ...rest] = notes ?? [];
  if (!table || !(head instanceof Uint8Array) || head.length !== 8) return false;
  const words = new Map<string, JavaText>();
  const pairs = new Map<string, Item>();
  for (let i = 0; i + 1 < rest.length; i += 2) {
    const key = rest[i];
    if (!(key instanceof JavaText)) return false;
    words.set(key.text, key);
    pairs.set(key.text, rest[i + 1] ?? null);
  }
  change(pairs);
  const size = new Uint8Array(8);
  const view = new DataView(size.buffer);
  const now = new DataView(head.buffer, head.byteOffset, 8).getInt32(0);
  view.setInt32(0, Math.max(now, 2 * pairs.size + 1));
  view.setInt32(4, pairs.size);
  return setNotes(table, [size, ...[...pairs].flatMap(([k, v]): Item[] => [words.get(k) ?? new JavaText(k), v])]);
};

const chainOf = (info: ClassInfo): ClassInfo[] => (info.parent ? [...chainOf(info.parent), info] : [info]);
const emptyValue = (type: string): Item => (!isPlain(type) ? null : type === 'Z' ? false : type === 'J' ? 0n : 0);

/** Every item that can be reached from here, classes and arrays as well */
export function* allItems(from: readonly Item[]): Generator<object> {
  const seen = new Set<object>();
  const waiting: Item[] = [...from];
  while (waiting.length > 0) {
    const next = waiting.pop();
    if (typeof next !== 'object' || next === null || next instanceof Uint8Array || seen.has(next)) continue;
    seen.add(next);
    yield next;
    if (next instanceof JavaObject) {
      waiting.push(next.info);
      for (const p of next.parts) waiting.push(...p.values, ...(p.notes ?? []));
    } else if (isInfo(next)) waiting.push(next.parent);
    else if (!(next instanceof JavaText)) {
      const own = arrayOf(next);
      if (own) waiting.push(own.info, ...own.items);
    }
  }
}

/** What stands in a copy in place of a field. Nothing: a copy of what was there */
export type Instead = (o: JavaObject, field: string) => Item | undefined;

/**
 * Copies objects into another stream. Both can have been written by different versions of the program, so a copy gets
 * the classes of the stream it goes to: fields that are new there are empty.
 */
export class Copier {
  /** Objects that are not copied, and what stands for them. The copies that were made come here as well */
  readonly known = new Map<object, Item>();
  private readonly classes = new Map<string, ClassInfo>();
  private readonly enums = new Map<string, JavaObject>();
  private readonly instead: Instead;

  constructor(target: readonly Item[], instead: Instead = () => undefined) {
    this.instead = instead;
    for (const o of allItems(target)) {
      if (isInfo(o)) this.classes.set(o.name, this.classes.get(o.name) ?? o);
      else if (o instanceof JavaObject && o.kind !== 'object') this.enums.set(nameOf(o), o);
    }
  }

  private classOf(info: ClassInfo): ClassInfo {
    const known = this.classes.get(info.name);
    if (known) return known;
    const made: ClassInfo = { ...info, parent: info.parent && this.classOf(info.parent) };
    this.classes.set(info.name, made);
    return made;
  }

  copy<T extends Item>(item: T): T;
  copy(item: Item): Item {
    if (typeof item !== 'object' || item === null || item instanceof Uint8Array || item instanceof JavaText)
      return item;
    const known = this.known.get(item);
    if (known !== undefined) return known;
    if (isInfo(item)) return this.classOf(item);
    if (item instanceof JavaObject) return item.kind === 'object' ? this.object(item) : this.single(item);
    const own = arrayOf(item);
    if (!own) return item;
    const made = makeArray(this.classOf(own.info), []);
    this.known.set(item, made);
    const now = arrayOf(made);
    for (const i of own.items) {
      const next = this.copy(i);
      now?.items.push(next);
      (made as JavaValue[]).push(plainValue(next));
    }
    return made;
  }

  /** A constant or a class stands in a stream once */
  private single(o: JavaObject): JavaObject {
    const known = this.enums.get(nameOf(o));
    if (known) return known;
    const made = new JavaObject(this.classOf(o.info), o.kind);
    made.parts.push(...o.parts.map((p) => ({ ...p, info: made.info })));
    for (const [k, v] of o.fields) made.fields.set(k, v);
    this.enums.set(nameOf(o), made);
    return made;
  }

  private object(o: JavaObject): JavaObject {
    const made = new JavaObject(this.classOf(o.info));
    this.known.set(o, made);
    for (const info of chainOf(made.info)) {
      const from = o.parts.find((p) => p.info.name === info.name);
      const values =
        info.flags & IS_SERIALIZABLE
          ? info.fields.map((f): Item => {
              const i = from?.info.fields.findIndex((g) => g.name === f.name && g.type === f.type) ?? -1;
              const other = isPlain(f.type) ? undefined : this.instead(o, f.name);
              return other !== undefined ? other : this.copy(from?.values[i] ?? emptyValue(f.type));
            })
          : [];
      const hasMore = (info.flags & (info.flags & IS_SERIALIZABLE ? HAS_OWN_WRITER : IS_EXTERNAL)) !== 0;
      const part: JavaPart = {
        info,
        values,
        notes: hasMore ? (from?.notes ?? []).map((n) => this.copy(n)) : undefined,
      };
      made.parts.push(part);
      for (const [i, f] of info.fields.entries()) {
        const value = plainValue(values[i] ?? null);
        if (!made.fields.has(f.name) || (value !== null && value !== '')) made.fields.set(f.name, value);
      }
      for (const n of part.notes ?? []) if (!isInfo(n)) made.extra.push(plainValue(n));
    }
    return made;
  }
}
const nameOf = (o: JavaObject): string => `${o.kind} ${o.className} ${o.get('name') ?? ''}`;
