/*
 * Reads a file in which a Java program has saved its objects ("Java Object Serialization Stream Protocol").
 * Nothing in the file is run: objects become plain data. A file can be from a stranger, so every length is checked.
 */

export class JavaObject {
  readonly className: string;
  readonly fields = new Map<string, JavaValue>();
  /** What the object has written besides its fields: the pairs of a table, the elements of a list */
  readonly extra: JavaValue[] = [];
  constructor(className: string) {
    this.className = className;
  }
  /** "OnDelayBlock" without the package before it */
  get name(): string {
    return this.className.slice(Math.max(this.className.lastIndexOf('.'), this.className.lastIndexOf('$')) + 1);
  }
  get(field: string): JavaValue {
    return this.fields.get(field) ?? null;
  }
}
export type JavaValue = null | string | number | boolean | Uint8Array | JavaObject | readonly JavaValue[];

interface ClassInfo {
  readonly name: string;
  flags: number;
  readonly fields: { readonly type: string; readonly name: string }[];
  parent: ClassInfo | null;
}

export class JavaStreamError extends Error {}

const MAGIC = 0xac_ed;
const FIRST_HANDLE = 0x7e_00_00;
const MOST_VALUES = 3_000_000;
const TAG = {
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
const HAS_OWN_WRITER = 1;
const IS_SERIALIZABLE = 2;
const IS_EXTERNAL = 4;
const END = Symbol('end');

type Item = JavaValue | ClassInfo | typeof END;
/** One step of reading. Objects can lie thousands of levels deep, so the steps wait in a list and not on the call stack */
type Step = Generator<Step, Item, Item>;

const isInfo = (v: unknown): v is ClassInfo =>
  typeof v === 'object' && v !== null && !(v instanceof JavaObject) && 'flags' in v;

/** true when the file begins as a Java stream does */
export const isJavaStream = (bytes: Uint8Array): boolean => bytes[0] === MAGIC >> 8 && bytes[1] === (MAGIC & 0xff);

/** The objects of the stream, one after another. Blocks of raw bytes come as Uint8Array */
export const readJavaStream = (bytes: Uint8Array): JavaValue[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder();
  const known: (JavaValue | ClassInfo)[] = [];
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
  const long = (): number => Number(view.getBigInt64(take(8)));
  const raw = (length: number): Uint8Array => {
    const from = take(length);
    return bytes.subarray(from, from + length);
  };
  const words = (length: number): string => text.decode(raw(length));
  const plain = (type: string): JavaValue => {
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
  const keep = <T extends JavaValue | ClassInfo>(value: T): T => {
    known.push(value);
    return value;
  };
  const isPlain = (type: string): boolean => type !== 'L' && type !== '[';
  const infoOf = (v: Item): ClassInfo => (isInfo(v) ? v : fail('a class is missing'));

  function* untilEnd(): Step {
    const found: JavaValue[] = [];
    for (;;) {
      const next = yield item();
      if (next === END) return found;
      if (!isInfo(next)) found.push(next as JavaValue);
    }
  }

  function* classInfo(): Step {
    const info: ClassInfo = { name: words(short()), flags: 0, fields: [], parent: null };
    take(8);
    keep(info);
    info.flags = byte();
    const fields = short();
    for (let i = 0; i < fields; i++) {
      const type = String.fromCharCode(byte());
      const name = words(short());
      if (!isPlain(type)) yield item();
      info.fields.push({ type, name });
    }
    yield untilEnd();
    const parent = yield item();
    info.parent = parent === null ? null : infoOf(parent);
    return info;
  }

  function* object(): Step {
    const info = infoOf(yield item());
    const made = keep(new JavaObject(info.name));
    const chain: ClassInfo[] = [];
    for (let c: ClassInfo | null = info; c; c = c.parent) {
      if (chain.length > 100) fail('too many classes');
      chain.unshift(c);
    }
    for (const c of chain) {
      if (c.flags & IS_SERIALIZABLE) {
        for (const f of c.fields) {
          const value = isPlain(f.type) ? plain(f.type) : ((yield item()) as JavaValue);
          // a field with the same name in a class above: the lower one counts, if it holds something
          if (!made.fields.has(f.name) || (value !== null && value !== '')) made.fields.set(f.name, value);
        }
        if (c.flags & HAS_OWN_WRITER) for (const v of (yield untilEnd()) as JavaValue[]) made.extra.push(v);
      } else if (c.flags & IS_EXTERNAL) for (const v of (yield untilEnd()) as JavaValue[]) made.extra.push(v);
    }
    return made;
  }

  function* array(): Step {
    const info = infoOf(yield item());
    const list: JavaValue[] = [];
    keep(list);
    const length = int();
    const type = info.name[1] ?? '';
    if (length < 0 || length > bytes.length) fail('a list is too long');
    for (let i = 0; i < length; i++) list.push(isPlain(type) ? plain(type) : ((yield item()) as JavaValue));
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
        return keep(words(short()));
      case TAG.longString:
        return keep(words(long()));
      case TAG.classInfo:
        return yield classInfo();
      case TAG.class: {
        const info = infoOf(yield item());
        return keep(new JavaObject(info.name));
      }
      case TAG.enum: {
        const info = infoOf(yield item());
        const made = keep(new JavaObject(info.name));
        made.fields.set('name', (yield item()) as JavaValue);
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

  const run = (first: Step): Item => {
    const waiting: Step[] = [first];
    let result: Item = null;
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
    if (next !== END && !isInfo(next)) found.push(next as JavaValue);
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
