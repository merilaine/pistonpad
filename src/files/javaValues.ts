import { JavaObject, type JavaValue } from './javaStream.ts';

/* Short ways to look into the objects of a Java stream, whatever stands there */

export const objectOf = (v: JavaValue | undefined): JavaObject | undefined => (v instanceof JavaObject ? v : undefined);
export const numberOf = (v: JavaValue | undefined): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;
export const wordsOf = (v: JavaValue | undefined): string => (typeof v === 'string' ? v.trim() : '');

/** The elements of an array, a Vector or an ArrayList */
export const listOf = (v: JavaValue | undefined): JavaObject[] => {
  const holder = objectOf(v);
  const items = Array.isArray(v) ? v : holder ? [holder.get('elementData'), ...holder.extra].flat() : [];
  return items.filter((i): i is JavaObject => i instanceof JavaObject);
};

/** The pairs of a Hashtable whose keys are words */
export const tableOf = (v: JavaValue | undefined): Map<string, JavaValue> => {
  const pairs = (objectOf(v)?.extra ?? []).filter((i) => !(i instanceof Uint8Array));
  const out = new Map<string, JavaValue>();
  for (let i = 0; i + 1 < pairs.length; i += 2) {
    const [key, value] = [pairs[i], pairs[i + 1]];
    if (typeof key === 'string' && value !== undefined) out.set(key, value);
  }
  return out;
};

/** Goes from field to field: at(o, 'fSensor', 'fMaxInternalValue') */
export const at = (from: JavaObject | undefined, ...fields: readonly string[]): JavaValue => {
  let now: JavaValue | undefined = from;
  for (const f of fields) now = objectOf(now)?.get(f);
  return now ?? null;
};
