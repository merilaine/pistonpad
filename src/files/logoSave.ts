import { blockDef, type ParamId } from '../catalog/blocks.ts';
import { nameOfBlock, paramOf } from '../circuit/logic.ts';
import type { LogicBlock, LogicProgram } from '../circuit/types.ts';
import { type JavaObject, type JavaValue, readJavaStream } from './javaStream.ts';
import { at, objectOf } from './javaValues.ts';
import { writeJavaStream } from './javaWriter.ts';
import { programFrom } from './logo.ts';
import { LOGO_CLASSES } from './logoBlocks.ts';
import { countRegisters, drawProgram, isDrawnOver } from './logoDraw.ts';
import { fitted } from './logoFit.ts';
import { writeMessage } from './logoMessage.ts';
import { parametersOf } from './logoSettings.ts';
import { formulaOf, putWords, type Target, wordsUnder, write, writeReference } from './logoWrite.ts';

/*
 * Makes a file for LOGO!Soft Comfort. Settings go back into the file they came from, new blocks and lines are drawn into
 * it (logoDraw.ts), and what was not changed stays byte for byte. What cannot be written for sure is not written, and the
 * user is told what it is.
 */

/** One setting that is different now */
export interface LogoChange {
  readonly block: string;
  readonly param: ParamId;
  readonly from: number;
  readonly to: number;
}
export interface LogoSaved {
  readonly bytes: Uint8Array;
  readonly written: readonly LogoChange[];
  /** Has to be set by hand in LOGO!Soft Comfort */
  readonly missed: readonly LogoChange[];
  /** Blocks that are new in the file, that are gone, and that have other lines, texts or names */
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly changed: readonly string[];
  /** Blocks whose lines, texts or names are not in the file as they are here */
  readonly drawn: readonly string[];
  /** The program was drawn anew as a block diagram: a new one, or a ladder diagram with other blocks */
  readonly isNew: boolean;
}

/** Which settings of a block are different. "same" says whether two of them take their value from the same block */
const changesOf = (now: LogicBlock, before: LogicBlock, same: (id: ParamId) => boolean): LogoChange[] =>
  blockDef(now.type)
    .params.filter((d) => d.id !== 'pins')
    .flatMap(({ id }) => {
      const [from, to] = [paramOf(before, id), paramOf(now, id)];
      // the number behind a value of another block does not matter
      const isSame = same(id) && (Math.abs(from - to) < 1e-9 || now.refs?.[id] !== undefined);
      return isSame ? [] : [{ block: nameOfBlock(now), param: id, from, to }];
    });

/** What the blocks with one name have in common: lines, turned inputs, texts */
const signatures = (p: LogicProgram): Map<string, string> => {
  const names = new Map(p.blocks.map((b) => [b.id, nameOfBlock(b) || b.type]));
  const out = new Map<string, string[]>();
  const add = (id: string, word: string): void => {
    const name = names.get(id) ?? '';
    out.set(name, [...(out.get(name) ?? []), word]);
  };
  for (const b of p.blocks) {
    add(b.id, `type ${b.type}`);
    for (const pin of b.not ?? []) add(b.id, `not ${pin}`);
    for (const [kind, text] of Object.entries({ text: b.text, note: b.note, comment: b.comment?.text }))
      if (text?.trim()) add(b.id, `${kind} ${text.trim()}`);
  }
  for (const w of p.wires) add(w.to, `${w.pin}<${names.get(w.from)}`);
  return new Map([...out].map(([name, all]) => [name, [...new Set(all)].toSorted().join('\n')]));
};

const titleOf = (b: LogicBlock): string => nameOfBlock(b) || blockDef(b.type).code;

/**
 * The program as a file for LOGO!Soft Comfort. "original" is the file it came from, "parts" holds examples of all blocks
 * (logoParts.json). Undefined when the file is not the one it came from.
 */
export const writeLogo = (
  original: Uint8Array | undefined,
  wanted: LogicProgram,
  parts: Uint8Array,
): LogoSaved | undefined => {
  const first = original && readJavaStream(original);
  const old = first && programFrom(first, 'en');
  if (typeof old === 'string') return undefined;
  const examples = readJavaStream(parts);
  const isDrawn = isDrawnOver(old, wanted);
  const program = isDrawn ? fitted(wanted) : wanted;
  const drawing = isDrawn ? drawProgram(first, old, program, examples) : undefined;
  const stream = drawing?.stream ?? first;
  if (!stream) return undefined;
  const base = drawing ? programFrom(stream as JavaValue[], 'en') : old;
  if (!base || typeof base === 'string') return undefined;
  const sources = drawing?.sources ?? base.sources;
  const idThere = new Map([...base.sources].map(([id, o]) => [o, id]));
  /** The same block in the file */
  const there = (id: string | undefined): string | undefined => idThere.get(sources.get(id ?? '') as JavaObject);
  const before = new Map(base.program.blocks.map((b) => [b.id, b]));
  const figures = new Map(
    base.figures.flatMap((f) => (f.name === 'BlockFigure' ? [[f.get('fBlock'), f] as const] : [])),
  );
  const oldIds = new Map(old?.program.blocks.map((b) => [b.id, b]));
  const written: { readonly change: LogoChange; readonly id: string }[] = [];
  const done = new Set<JavaObject>();
  for (const b of program.blocks) {
    const source = sources.get(b.id);
    const was = before.get(there(b.id) ?? '');
    if (!source || !was || done.has(source)) continue;
    done.add(source);
    if (b.type === 'TEXT' && (b.text ?? '') !== (was.text ?? '')) writeMessage(source, b.text ?? '', was.text ?? '');
    const isSame = (id: ParamId): boolean => there(b.refs?.[id]) === was.refs?.[id];
    const changes = changesOf(b, was, isSame);
    const known = LOGO_CLASSES[source.name];
    if (changes.length === 0) continue;
    written.push(...changes.map((change) => ({ change, id: b.id })));
    if (!known) continue;
    const place: Target = {
      known,
      settings: parametersOf(source),
      block: b,
      before: was,
      words: wordsUnder(figures.get(source)),
    };
    const oldFormula = b.type === 'MATH' ? formulaOf(place, was) : '';
    for (const { param } of changes) {
      const from = b.refs?.[param];
      if (!from) write(place, param);
      if (!isSame(param)) writeReference(place, param, from ? sources.get(from) : undefined, stream, examples);
    }
    if (oldFormula) place.words.text = place.words.text.replace(oldFormula, formulaOf(place, b));
    putWords(place.words);
  }

  if (drawing || written.some((w) => w.change.param === 'reg'))
    countRegisters(objectOf(at(objectOf(stream.at(-1) as JavaValue), 'fWiringDiagram')));
  const bytes = writeJavaStream(stream);
  // the proof: opened again, the file has to give the same program
  const again = programFrom(readJavaStream(bytes), 'en');
  const back = new Map(typeof again === 'string' ? [] : again.program.blocks.map((b) => [b.id, b]));
  const now = new Map(program.blocks.map((b) => [b.id, b]));
  const isThere = ({ change, id }: (typeof written)[number]): boolean => {
    const [here, b] = [now.get(id), back.get(there(id) ?? '')];
    const from = here?.refs?.[change.param];
    if (!b || there(from) !== b.refs?.[change.param]) return false;
    return from !== undefined || Math.abs(paramOf(b, change.param) - change.to) < 1e-9;
  };
  const [want, got] = [program, typeof again === 'string' ? undefined : again.program].map((p) => p && signatures(p));
  const different = drawing
    ? [...new Set([...(want?.keys() ?? []), ...(got?.keys() ?? [])])].filter((n) => want?.get(n) !== got?.get(n))
    : [];
  const isNewBlock = (b: LogicBlock | undefined): boolean => b !== undefined && oldIds.get(b.id)?.type !== b.type;
  const added = program.blocks.filter(isNewBlock);
  const touched = original
    ? program.blocks.filter((b) => {
        const was = oldIds.get(b.id);
        return was && old && !isNewBlock(b) && linesOf(program, b) !== linesOf(old.program, was);
      })
    : [];
  const unique = (list: readonly string[]): string[] => [...new Set(list)].filter((n) => !different.includes(n));
  return {
    bytes,
    // the settings of a new block are not listed one by one
    written: written.filter((w) => isThere(w) && !isNewBlock(now.get(w.id))).map((w) => w.change),
    missed: written.filter((w) => !isThere(w) && sources.has(w.id)).map((w) => w.change),
    added: unique(added.map(titleOf)),
    removed: [...oldIds.values()].filter((b) => now.get(b.id)?.type !== b.type).map(titleOf),
    changed: unique(touched.map(titleOf)),
    drawn: different,
    isNew: drawing?.isNew ?? false,
  };
};

const linesOf = (p: LogicProgram, b: LogicBlock): string =>
  JSON.stringify([
    p.wires
      .filter((w) => w.to === b.id)
      .map((w) => `${w.pin}<${w.from}`)
      .toSorted(),
    [...(b.not ?? [])].toSorted(),
    b.n,
    b.text ?? '',
    b.note ?? '',
    b.comment?.text ?? '',
    b.x,
    b.y,
  ]);
