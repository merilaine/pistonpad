import { existsSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BLOCK_TYPES, type BlockDef, blockDef } from '../../src/blocks/index.ts';
import { allParts, groups } from '../../src/catalog/index.ts';
import type { PartDef } from '../../src/catalog/types.ts';
import type { PlacedPart } from '../../src/circuit/types.ts';
import { LANGS, type Translated } from '../../src/i18n/lang.ts';
import { isUnknownToAir } from '../../src/simulation/air.ts';
import { isUnknownToElectric } from '../../src/simulation/electric.ts';
import { isUnknownToOil } from '../../src/simulation/oil.ts';
import { hintOf } from '../../src/study/hints.ts';
import { playBlock } from './playBlock.ts';

/* Is everything there that a block or a part needs? Every line of the answer says what is missing and in which file */

const nothing = (gaps: readonly string[]): void => expect(gaps, `\n${gaps.join('\n')}\n`).toEqual([]);

const untranslated = (what: string, words: Translated): string[] =>
  LANGS.filter((l) => !words[l]?.trim() || words[l].includes('TODO')).map((l) => `${what}: no text in "${l}"`);

/** AND_EDGE → andEdge.ts */
const fileOf = (def: BlockDef): string =>
  `src/blocks/${def.group}/${def.type.toLowerCase().replace(/_(\w)/g, (_, c: string) => c.toUpperCase())}.ts`;

const blockGaps = (def: BlockDef): string[] => {
  const ids = [...def.pins.map((p) => p.id), ...def.params.map((p) => p.id)];
  const params = new Set<string>(def.params.map((p) => p.id));
  const { logo } = def;
  const known = Object.values({ ...logo?.times, ...logo?.amounts, ...logo?.counts });
  return [
    ...(existsSync(fileOf(def)) ? [] : ['the file has another name or lies in the folder of another group']),
    ...untranslated('names', def.names),
    ...untranslated('hint', def.hint),
    ...def.pins.flatMap((p) => untranslated(`input ${p.id}`, p.names)),
    ...def.params.flatMap((p) => untranslated(`setting ${p.id}`, p.names)),
    ...def.params.flatMap((p) => (p.choices ?? []).flatMap((c, i) => untranslated(`setting ${p.id}, choice ${i}`, c))),
    ...(new Set(ids).size === ids.length ? [] : ['two inputs or settings have the same id']),
    ...def.params
      .filter((p) => p.usual < p.least || p.usual > p.most)
      .map((p) => `setting ${p.id}: ${p.usual} is not between ${p.least} and ${p.most}`),
    ...(def.thumb.d.includes('M') ? [] : ['picture: nothing is drawn for the library']),
    ...(def.group === 'io' || def.mark || def.icon ? [] : ['mark or icon: the block is empty on the sheet']),
    ...(def.group === 'io' || def.work ? [] : ['work: the block does nothing in the simulation']),
    ...known.filter((id) => !params.has(id)).map((id) => `logo: there is no setting ${id}`),
    ...(logo?.hasScale && !(params.has('A') && params.has('B')) ? ['logo: hasScale needs the settings A and B'] : []),
  ];
};

/** Does it run without a mistake, and does it give what it says? */
const workGaps = (def: BlockDef): string[] => {
  if (!def.work) return [];
  const inputs = Object.fromEntries(def.pins.map((p) => [p.id, p.isNumber ? [0, 500, 1000, -20] : '01101001']));
  const wanted = def.out === 'number' ? 'number' : 'boolean';
  const wrong = playBlock(def.type, inputs, { cycles: 60 }).find((v) => typeof v !== wanted || Number.isNaN(v));
  return wrong === undefined ? [] : [`work: gives ${wrong}, but "out" says ${def.out}`];
};

const partGaps = (part: PartDef): string[] => {
  const placed = { id: 'x', type: part.id, x: 0, y: 0, rotation: 0, mirrored: false, name: '', fields: part.fields };
  const isUnknown = [isUnknownToAir, isUnknownToOil, isUnknownToElectric].some((f) => f(placed as PlacedPart));
  const folder = part.id.startsWith('air.')
    ? 'air.ts'
    : part.id.startsWith('oil.')
      ? 'oil.ts'
      : 'electric.ts or power.ts';
  return [
    ...untranslated(`names in src/catalog/${folder}`, part.names),
    ...(part.short.trim() ? [] : [`short in src/catalog/${folder}: no Russian name for the library`]),
    ...(groups.some((g) => g.id === part.group) ? [] : [`group: "${part.group}" is not in src/catalog/groups.ts`]),
    ...(part.thumb.shape.d || part.thumb.shape.solid ? [] : ['no picture for the library']),
    ...(isUnknown ? [`no row in MAKERS of src/simulation/${folder}`] : []),
    ...(part.valve || hintOf(part.id) ? [] : ['no hint in src/study/hints.ts']),
  ];
};

it('every block of a program has all it needs', () => {
  const gaps = BLOCK_TYPES.map(blockDef).flatMap((b) =>
    [...blockGaps(b), ...workGaps(b)].map((gap) => `${fileOf(b)}: ${gap}`),
  );
  nothing(gaps);
});

it('every file of a block is in the list', () => {
  const folders = readdirSync('src/blocks', { withFileTypes: true }).filter((d) => d.isDirectory());
  const files = folders.flatMap((d) => readdirSync(`src/blocks/${d.name}`).map((f) => `src/blocks/${d.name}/${f}`));
  const listed = new Set(BLOCK_TYPES.map((t) => fileOf(blockDef(t))));
  nothing(files.filter((f) => !listed.has(f)).map((f) => `${f} is not in src/blocks/list.ts`));
});

it('every part of a circuit has all it needs', () => {
  nothing(allParts.flatMap((p) => partGaps(p).map((gap) => `${p.id}: ${gap}`)));
});
