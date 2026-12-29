import { type JavaObject, setNumbers } from './javaStream.ts';
import { at, listOf, numberOf } from './javaValues.ts';

/* The rows of a message text, as codes in the file */

const rowsOf = (blocks: readonly JavaObject[]): JavaObject[] =>
  blocks
    .flatMap((b) => listOf(b.get('fInConnectors')))
    .flatMap((c) => listOf(at(c, 'fParameter', 'fMessageRTFs')))
    .flatMap((m) => listOf(m.get('fMessageLineRTF')));

/** A message shows a value of the block 7 with the code 7 + 9 */
export const renumberMessages = (blocks: readonly JavaObject[], numbers: ReadonlyMap<number, number>): void => {
  if (numbers.size === 0) return;
  for (const row of rowsOf(blocks)) {
    const codes = row.get('fContents');
    if (!Array.isArray(codes)) continue;
    const now = codes.map((c) => numberOf(c) ?? 0);
    for (let i = 0; i < now.length; i++) {
      if (now[i] === 20) i += 7;
      else if (now[i] === 21) {
        const next = numbers.get((now[i + 1] ?? 0) - 9);
        if (next !== undefined && next + 9 < 256) now[i + 1] = next + 9;
        i += 3;
      }
    }
    setNumbers(codes, now);
  }
};

/** Letters a message can hold: those of Western Europe. The rest is not written */
const rowCodes = (text: string): number[] | undefined => {
  const codes = [...text].map((c) => (c === '°' ? 143 : (c.codePointAt(0) ?? 0)));
  return codes.length <= 32 && codes.every((c) => c === 143 || (c >= 32 && c < 127) || (c >= 160 && c < 256))
    ? codes
    : undefined;
};

/** Puts new words into the rows of a message. A row with values of other blocks stays as it is */
export const writeMessage = (block: JavaObject, now: string, before: string): void => {
  const own = rowsOf([block]).slice(0, 6);
  const [rows, was] = [now, before].map((t) => t.split('\n'));
  for (const [i, row] of own.entries()) {
    const text = rows?.[i] ?? '';
    const codes = row.get('fContents');
    if (text === (was?.[i] ?? '') || text.includes('[') || !Array.isArray(codes)) continue;
    const letters = rowCodes(text);
    if (!letters) continue;
    setNumbers(
      codes,
      codes.map((_, k) => letters[k] ?? (k < 32 ? 32 : 0)),
    );
  }
};
