/* Writes objects the way a Java program saves them, for the tests of files from LOGO!Soft Comfort */

export type Value = null | string | number | boolean | Made | readonly Value[];
export interface Made {
  readonly name: string;
  readonly fields: Record<string, Value>;
  /** Pairs of a table, written after the fields */
  readonly pairs?: readonly (readonly [string, Value])[];
}
export const made = (name: string, fields: Record<string, Value> = {}, pairs?: Made['pairs']): Made => ({
  name,
  fields,
  ...(pairs ? { pairs } : {}),
});

export const javaFile = (head: readonly number[], objects: readonly Value[]): Uint8Array => {
  const out: number[] = [0xac, 0xed, 0, 5, 0x77, head.length, ...head];
  const handles = new Map<unknown, number>();
  const short = (n: number): number => out.push((n >> 8) & 255, n & 255);
  const int = (n: number): number => out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const words = (s: string): void => {
    const bytes = new TextEncoder().encode(s);
    short(bytes.length);
    out.push(...bytes);
  };
  const again = (key: unknown): boolean => {
    const handle = handles.get(key);
    if (handle === undefined) return false;
    out.push(0x71);
    int(0x7e0000 + handle);
    return true;
  };
  let next = 0;
  const keep = (key: unknown): void => {
    handles.set(key, next++);
  };
  const string = (s: string): void => {
    if (again(`s:${s}`)) return;
    out.push(0x74);
    keep(`s:${s}`);
    words(s);
  };
  const typeOf = (v: Value): string => (typeof v === 'number' ? 'I' : typeof v === 'boolean' ? 'Z' : 'L');
  const info = (name: string, fields: Record<string, Value>, flags: number): void => {
    const key = `c:${name}:${Object.entries(fields).map(([k, v]) => k + typeOf(v))}`;
    if (again(key)) return;
    out.push(0x72);
    words(name);
    out.push(0, 0, 0, 0, 0, 0, 0, 1);
    keep(key);
    out.push(flags);
    short(Object.keys(fields).length);
    for (const [k, v] of Object.entries(fields)) {
      out.push(typeOf(v).charCodeAt(0));
      words(k);
      if (typeOf(v) === 'L') string('Ljava/lang/Object;');
    }
    out.push(0x78, 0x70);
  };
  // objects lie deep in each other, so the work waits in a list
  const waiting: (() => void)[] = [];
  const later = (steps: readonly (() => void)[]): void => {
    waiting.push(...steps.toReversed());
  };
  const write = (v: Value): void => {
    if (v === null) out.push(0x70);
    else if (typeof v === 'string') string(v);
    else if (typeof v === 'number') int(v);
    else if (typeof v === 'boolean') out.push(v ? 1 : 0);
    else if (again(v)) return;
    else if ('fields' in v) {
      out.push(0x73);
      info(v.name, v.fields, v.pairs ? 3 : 2);
      keep(v);
      const { pairs } = v;
      later([
        ...Object.values(v.fields).map((f) => () => write(f)),
        ...(pairs
          ? [
              () => {
                out.push(0x77, 8);
                int(11);
                int(pairs.length);
              },
              ...pairs.flatMap(([k, p]) => [() => write(k), () => write(p)]),
              () => {
                out.push(0x78);
              },
            ]
          : []),
      ]);
    } else {
      out.push(0x75);
      info(v.length > 0 && v.every((i) => typeof i === 'number') ? '[I' : '[Ljava.lang.Object;', {}, 2);
      keep(v);
      int(v.length);
      later(v.map((i) => () => write(i)));
    }
  };
  for (const o of objects) {
    write(o);
    for (let step = waiting.pop(); step; step = waiting.pop()) step();
  }
  return Uint8Array.from(out);
};
