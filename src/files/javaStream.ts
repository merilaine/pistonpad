/*
 * Reads a file in which a Java program has saved its objects ("Java Object Serialization Stream Protocol").
 * Nothing in the file is run: objects become plain data. A file can be from a stranger, so every length is checked.
 */

/** A word of the file. Two objects can hold the same one, so it is more than its letters */
export class JavaText {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

/** Description of a class: it stands in the file once, before the first object */
export interface ClassInfo {
  readonly name: string;
  readonly uid: bigint;
  flags: number;
  readonly fields: { readonly type: string; readonly name: string; readonly of: Item }[];
  notes: readonly Item[];
  parent: ClassInfo | null;
}

/** What one class of an object has written: its fields one after another, and more after them */
export interface JavaPart {
  readonly info: ClassInfo;
  readonly values: Item[];
  readonly notes: Item[] | undefined;
}

export class JavaObject {
  readonly className: string;
  readonly info: ClassInfo;
  readonly kind: 'object' | 'class' | 'enum';
  readonly fields = new Map<string, JavaValue>();
  /** What the object has written besides its fields: the pairs of a table, the elements of a list */
  readonly extra: JavaValue[] = [];
  /** The same as it stands in the file, from the class at the top to its own */
  readonly parts: JavaPart[] = [];
  constructor(info: ClassInfo, kind: JavaObject['kind'] = 'object') {
    this.info = info;
    this.className = info.name;
    this.kind = kind;
  }
  /** "OnDelayBlock" without the package before it */
  get name(): string {
    return this.className.slice(Math.max(this.className.lastIndexOf('.'), this.className.lastIndexOf('$')) + 1);
  }
  get(field: string): JavaValue {
    return this.fields.get(field) ?? null;
  }
  /** Changes a field that is there. False when there is none with this name and kind */
  set(field: string, value: string | number | boolean | JavaObject): boolean {
    for (const part of this.parts.toReversed()) {
      const i = part.info.fields.findIndex((f) => f.name === field);
      const type = part.info.fields[i]?.type;
      if (type === undefined) continue;
      const kind = isPlain(type)
        ? type === 'Z'
          ? 'boolean'
          : 'number'
        : typeof value === 'string'
          ? 'string'
          : 'object';
      if (typeof value !== kind) return false;
      if (typeof value === 'number' && !'DF'.includes(type) && !Number.isInteger(value)) return false;
      part.values[i] = typeof value === 'string' ? new JavaText(value) : type === 'J' ? BigInt(Number(value)) : value;
      this.fields.set(field, value);
      return true;
    }
    return false;
  }
  /** Another object of the same class with the same values */
  copy(): JavaObject {
    const made = new JavaObject(this.info, this.kind);
    for (const [k, v] of this.fields) made.fields.set(k, v);
    made.extra.push(...this.extra);
    made.parts.push(
      ...this.parts.map((p) => ({ info: p.info, values: [...p.values], notes: p.notes && [...p.notes] })),
    );
    return made;
  }
}
export type JavaValue = null | string | number | boolean | Uint8Array | JavaObject | readonly JavaValue[];
/** As it stands in the file: with whole words, long numbers and descriptions of classes */
export type Item = JavaValue | bigint | JavaText | ClassInfo;

/** Class and elements of the arrays, as they stand in the file */
const arrays = new WeakMap<object, { readonly info: ClassInfo; readonly items: Item[] }>();
export const arrayOf = (list: object): { readonly info: ClassInfo; readonly items: Item[] } | undefined =>
  arrays.get(list);
/** A new array of the file */
export const makeArray = (info: ClassInfo, items: readonly Item[]): readonly JavaValue[] => {
  const list = items.map(plainValue);
  arrays.set(list, { info, items: [...items] });
  return list;
};
/** Puts other numbers into an array of numbers */
export const setNumbers = (list: JavaValue, values: readonly number[]): boolean => {
  const own = Array.isArray(list) ? arrays.get(list) : undefined;
  if (own?.items.length === 0 && values.length === 0) return true;
  if (!own || !'BCSI'.includes(own.info.name[1] ?? '?')) return false;
  own.items.splice(0, own.items.length, ...values);
  (list as JavaValue[]).splice(0, (list as JavaValue[]).length, ...values);
  return true;
};

export const isPlain = (type: string): boolean => type !== 'L' && type !== '[';
export const plainValue = (item: Item): JavaValue =>
  item instanceof JavaText ? item.text : typeof item === 'bigint' ? Number(item) : isInfo(item) ? null : item;

export class JavaStreamError extends Error {}

export const MAGIC = 0xac_ed;
export const FIRST_HANDLE = 0x7e_00_00;
const MOST_VALUES = 3_000_000;
export const TAG = {
  null: 0x70,
  reference: 0x71,
  classInfo: 0x72,
  object: 0x73,
  string: 0x74,
  array: 0x75,
  class: 0x76,
  block: 0x77,
  end: 0x78,
  longBlock: 0x7a,
  longString: 0x7c,
  enum: 0x7e,
} as const;
export const HAS_OWN_WRITER = 1;
export const IS_SERIALIZABLE = 2;
export const IS_EXTERNAL = 4;
const END = Symbol('end');

type Read = Item | typeof END;
/** One step of reading. Objects can lie thousands of levels deep, so the steps wait in a list and not on the call stack */
type Step = Generator<Step, Read, Read>;

export const isInfo = (v: unknown): v is ClassInfo =>
  typeof v === 'object' && v !== null && !(v instanceof JavaObject) && 'flags' in v;

/** true when the file begins as a Java stream does */
export const isJavaStream = (bytes: Uint8Array): boolean => bytes[0] === MAGIC >> 8 && bytes[1] === (MAGIC & 0xff);

/** The objects of the stream, one after another. Blocks of raw bytes come as Uint8Array */
export const readJavaStream = (bytes: Uint8Array): JavaValue[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder();
  const known: Item[] = [];
  let at = 0;
  let count = 0;

  const fail = (why: string): never => {
    throw new JavaStreamError(`${why} at ${at}`);
  };
  /** Moves on and returns the place before */
  const take = (length: number): number => {
    if (length < 0 || at + length > bytes.length) fail('the file ends too early');
    at += length;
    return at - length;
  };
  const byte = (): number => view.getUint8(take(1));
  const short = (): number => view.getUint16(take(2));
  const int = (): number => view.getInt32(take(4));
  const long = (): bigint => view.getBigInt64(take(8));
  const raw = (length: number): Uint8Array => {
    const from = take(length);
    return bytes.subarray(from, from + length);
  };
  const words = (length: number): string => text.decode(raw(length));
  const plain = (type: string): Item => {
    switch (type) {
      case 'B':
        return view.getInt8(take(1));
      case 'C':
        return short();
      case 'D':
        return view.getFloat64(take(8));
      case 'F':
        return view.getFloat32(take(4));
      case 'I':
        return int();
      case 'J':
        return long();
      case 'S':
        return view.getInt16(take(2));
      case 'Z':
        return byte() !== 0;
      default:
        return fail(`unknown type ${type}`);
    }
  };
  const keep = <T extends Item>(value: T): T => {
    known.push(value);
    return value;
  };
  const infoOf = (v: unknown): ClassInfo => (isInfo(v) ? v : fail('a class is missing'));

  /** Everything up to the mark at the end. It goes back as a list of its own, which is no array of the file */
  function* untilEnd(found: Item[]): Step {
    for (;;) {
      const next = (yield item()) as Read;
      if (next === END) return null;
      found.push(next);
    }
  }

  function* classInfo(): Step {
    const name = words(short());
    const info: ClassInfo = { name, uid: long(), flags: 0, fields: [], notes: [], parent: null };
    keep(info);
    info.flags = byte();
    const fields = short();
    for (let i = 0; i < fields; i++) {
      const type = String.fromCharCode(byte());
      const field = words(short());
      info.fields.push({ type, name: field, of: isPlain(type) ? null : ((yield item()) as Item) });
    }
    const notes: Item[] = [];
    yield untilEnd(notes);
    info.notes = notes;
    const parent = yield item();
    info.parent = parent === null ? null : infoOf(parent);
    return info;
  }

  function* object(): Step {
    const info = infoOf(yield item());
    const made = keep(new JavaObject(info));
    const chain: ClassInfo[] = [];
    for (let c: ClassInfo | null = info; c; c = c.parent) {
      if (chain.length > 100) fail('too many classes');
      chain.unshift(c);
    }
    for (const c of chain) {
      const values: Item[] = [];
      const hasMore = (c.flags & (c.flags & IS_SERIALIZABLE ? HAS_OWN_WRITER : IS_EXTERNAL)) !== 0;
      const part: JavaPart = { info: c, values, notes: hasMore ? [] : undefined };
      made.parts.push(part);
      if (c.flags & IS_SERIALIZABLE)
        for (const f of c.fields) {
          const own = isPlain(f.type) ? plain(f.type) : ((yield item()) as Item);
          values.push(own);
          const value = plainValue(own);
          // a field with the same name in a class above: the lower one counts, if it holds something
          if (!made.fields.has(f.name) || (value !== null && value !== '')) made.fields.set(f.name, value);
        }
      if (part.notes) {
        yield untilEnd(part.notes);
        for (const n of part.notes) if (!isInfo(n)) made.extra.push(plainValue(n));
      }
    }
    return made;
  }

  function* array(): Step {
    const info = infoOf(yield item());
    const list: JavaValue[] = [];
    const items: Item[] = [];
    keep(list);
    arrays.set(list, { info, items });
    const length = int();
    const type = info.name[1] ?? '';
    if (length < 0 || length > bytes.length) fail('a list is too long');
    for (let i = 0; i < length; i++) {
      const own = isPlain(type) ? plain(type) : ((yield item()) as Item);
      items.push(own);
      list.push(plainValue(own));
    }
    return list;
  }

  function* item(): Step {
    if (++count > MOST_VALUES) fail('too many values');
    const tag = byte();
    switch (tag) {
      case TAG.null:
        return null;
      case TAG.reference: {
        const value = known[int() - FIRST_HANDLE];
        return value === undefined ? fail('a reference leads nowhere') : value;
      }
      case TAG.end:
        return END;
      case TAG.block:
        return raw(byte());
      case TAG.longBlock:
        return raw(int());
      case TAG.string:
        return keep(new JavaText(words(short())));
      case TAG.longString:
        return keep(new JavaText(words(Number(long()))));
      case TAG.classInfo:
        return yield classInfo();
      case TAG.class: {
        const info = infoOf(yield item());
        return keep(new JavaObject(info, 'class'));
      }
      case TAG.enum: {
        const info = infoOf(yield item());
        const made = keep(new JavaObject(info, 'enum'));
        const own = (yield item()) as Item;
        made.parts.push({ info, values: [own], notes: undefined });
        made.fields.set('name', plainValue(own));
        return made;
      }
      case TAG.object:
        return yield object();
      case TAG.array:
        return yield array();
      default:
        return fail(`unknown mark ${tag}`);
    }
  }

  const run = (first: Step): Read => {
    const waiting: Step[] = [first];
    let result: Read = null;
    for (let step = waiting.at(-1); step; step = waiting.at(-1)) {
      const next = step.next(result);
      if (next.done) {
        waiting.pop();
        result = next.value;
      } else {
        waiting.push(next.value);
        result = null;
      }
    }
    return result;
  };

  if (!isJavaStream(bytes)) fail('not a Java stream');
  take(4);
  const found: JavaValue[] = [];
  while (at < bytes.length) {
    const next = run(item());
    if (next !== END && !isInfo(next)) found.push(plainValue(next));
  }
  return found;
};

/** Every object that can be reached from here, each one once */
export function* allObjects(from: readonly JavaValue[]): Generator<JavaObject> {
  const seen = new Set<object>();
  const waiting: JavaValue[] = [...from].toReversed();
  while (waiting.length > 0) {
    const next = waiting.pop();
    if (typeof next !== 'object' || next === null || next instanceof Uint8Array || seen.has(next)) continue;
    seen.add(next);
    if (next instanceof JavaObject) {
      yield next;
      for (const v of next.fields.values()) waiting.push(v);
      for (const v of next.extra) waiting.push(v);
    } else for (const v of next as readonly JavaValue[]) waiting.push(v);
  }
}
