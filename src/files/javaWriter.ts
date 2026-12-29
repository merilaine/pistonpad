import {
  arrayOf,
  type ClassInfo,
  FIRST_HANDLE,
  HAS_OWN_WRITER,
  IS_EXTERNAL,
  IS_SERIALIZABLE,
  type Item,
  isInfo,
  JavaObject,
  JavaStreamError,
  JavaText,
  MAGIC,
  TAG,
} from './javaStream.ts';

/*
 * The way back of javaStream.ts: writes the objects as a Java program would. An unchanged file comes out byte for byte
 * the same, the tests prove it.
 */

type Task = () => Generator<Task, void, void>;

export const writeJavaStream = (objects: readonly Item[]): Uint8Array => {
  let out = new Uint8Array(1 << 16);
  let view = new DataView(out.buffer);
  let at = 0;
  const encoder = new TextEncoder();
  const known = new Map<object, number>();

  /** Makes room and returns the place before */
  const room = (length: number): number => {
    if (at + length > out.length) {
      const more = new Uint8Array(Math.max(out.length * 2, at + length));
      more.set(out);
      out = more;
      view = new DataView(out.buffer);
    }
    at += length;
    return at - length;
  };
  // the place comes first: "view" can be a new one after it
  const byte = (n: number): void => {
    const p = room(1);
    view.setUint8(p, n);
  };
  const short = (n: number): void => {
    const p = room(2);
    view.setUint16(p, n);
  };
  const int = (n: number): void => {
    const p = room(4);
    view.setInt32(p, n);
  };
  const long = (n: bigint): void => {
    const p = room(8);
    view.setBigInt64(p, n);
  };
  const raw = (bytes: Uint8Array): void => {
    const p = room(bytes.length);
    out.set(bytes, p);
  };
  const words = (text: string): void => {
    const bytes = encoder.encode(text);
    if (bytes.length > 0xff_ff) throw new JavaStreamError('a name is too long');
    short(bytes.length);
    raw(bytes);
  };
  const plain = (type: string, value: Item): void => {
    if (type === 'Z') return byte(value === true ? 1 : 0);
    if (type === 'J') return long(value as bigint);
    const n = value as number;
    switch (type) {
      case 'B':
        return byte(n & 255);
      case 'C':
      case 'S':
        return short(n & 0xff_ff);
      case 'I':
        return int(n);
      case 'F': {
        const p = room(4);
        return view.setFloat32(p, n);
      }
      case 'D': {
        const p = room(8);
        return view.setFloat64(p, n);
      }
      default:
        throw new JavaStreamError(`unknown type ${type}`);
    }
  };
  const isPlain = (type: string): boolean => type !== 'L' && type !== '[';
  const keep = (o: object): void => {
    known.set(o, known.size);
  };

  function* classInfo(info: ClassInfo): Generator<Task, void, void> {
    byte(TAG.classInfo);
    words(info.name);
    long(info.uid);
    keep(info);
    byte(info.flags);
    short(info.fields.length);
    for (const f of info.fields) {
      byte(f.type.charCodeAt(0));
      words(f.name);
      if (!isPlain(f.type)) yield () => item(f.of);
    }
    yield () => all(info.notes);
    yield () => item(info.parent);
  }

  function* all(items: readonly Item[]): Generator<Task, void, void> {
    for (const i of items) yield () => item(i);
    byte(TAG.end);
  }

  function* object(o: JavaObject): Generator<Task, void, void> {
    byte(o.kind === 'object' ? TAG.object : TAG[o.kind]);
    yield () => item(o.info);
    keep(o);
    if (o.kind === 'class') return;
    if (o.kind === 'enum') {
      yield () => item(o.parts[0]?.values[0] ?? null);
      return;
    }
    for (const { info, values, notes } of o.parts) {
      if (info.flags & IS_SERIALIZABLE)
        for (const [i, f] of info.fields.entries()) {
          const value = values[i] ?? null;
          if (isPlain(f.type)) plain(f.type, value);
          else yield () => item(value);
        }
      if (info.flags & (info.flags & IS_SERIALIZABLE ? HAS_OWN_WRITER : IS_EXTERNAL)) yield () => all(notes ?? []);
    }
  }

  function* item(o: Item): Generator<Task, void, void> {
    if (o === null) return byte(TAG.null);
    if (typeof o !== 'object') throw new JavaStreamError(`a ${typeof o} stands alone`);
    if (o instanceof Uint8Array) {
      if (o.length < 256) {
        byte(TAG.block);
        byte(o.length);
      } else {
        byte(TAG.longBlock);
        int(o.length);
      }
      return raw(o);
    }
    const handle = known.get(o);
    if (handle !== undefined) {
      byte(TAG.reference);
      return int(FIRST_HANDLE + handle);
    }
    if (o instanceof JavaText) {
      const bytes = encoder.encode(o.text);
      const isLong = bytes.length > 0xff_ff;
      byte(isLong ? TAG.longString : TAG.string);
      keep(o);
      if (isLong) long(BigInt(bytes.length));
      else short(bytes.length);
      return raw(bytes);
    }
    if (o instanceof JavaObject) return yield () => object(o);
    if (isInfo(o)) return yield () => classInfo(o);
    const array = arrayOf(o);
    if (!array) throw new JavaStreamError('an array without a class');
    byte(TAG.array);
    yield () => item(array.info);
    keep(o);
    int(array.items.length);
    const type = array.info.name[1] ?? '';
    for (const i of array.items) {
      if (isPlain(type)) plain(type, i);
      else yield () => item(i);
    }
  }

  short(MAGIC);
  short(5);
  for (const o of objects) {
    // objects lie thousands of levels deep in each other, so the steps wait in a list and not on the call stack
    const waiting = [item(o)];
    for (let step = waiting.at(-1); step; step = waiting.at(-1)) {
      const next = step.next();
      if (next.done) waiting.pop();
      else waiting.push(next.value());
    }
  }
  return out.slice(0, at);
};
