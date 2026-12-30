import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BLOCK_GROUPS, BLOCK_TYPES, blockDef } from '../src/blocks/index.ts';

/*
 * A new block for the programs of logic modules: its file, its place in the list and its test.
 *
 *   npm run new:block FREQ2 counters
 *
 * After that "npm run check:short" tells what is still missing.
 */

const [name = '', group = 'other'] = process.argv.slice(2);
const groups = BLOCK_GROUPS.map((g) => g.id).filter((g) => g !== 'io');
const stop = (words: string): never => {
  console.error(words);
  process.exit(1);
};

if (!/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/.test(name))
  stop('Usage: npm run new:block NAME group. NAME in capitals: FREQ2, AND_EDGE');
if (BLOCK_TYPES.some((t) => t === name)) stop(`${name} is there already`);
const known = groups.find((g) => g === group) ?? stop(`The group is one of: ${groups.join(', ')}`);

const file = name.toLowerCase().replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
const path = `src/blocks/${known}/${file}.ts`;
const test = `tests/unit/blocks/${file}.test.ts`;
if (existsSync(path) || existsSync(test)) stop(`${path} or ${test} is there already`);

// ---- the block -----------------------------------------------------------------------
const base = known === 'logic' ? 'TWO' : 'ONE';
writeFileSync(
  path,
  `import { block, ${base}, T, TRG, tr } from '../kit.ts';
import { type BlockWork, ENOUGH } from '../work.ts';

/** TODO: what it does in one cycle, dt seconds after the last one */
const work = (): BlockWork => {
  let passed = 0;
  return {
    step: ({ on, param, dt }) => {
      passed = on('Trg') ? passed + dt : 0;
      return passed >= param('T') - ENOUGH;
    },
    reading: () => (passed > 0 ? passed : undefined),
  };
};

export const ${name} = block({
  type: '${name}',
  code: '${name.replaceAll('_', ' ')}',
  group: '${known}',
  names: tr('TODO', 'TODO', 'TODO'),
  hint: tr('TODO', 'TODO', 'TODO'),
  pins: [TRG],
  params: [T(2)],
  mark: '${name.slice(0, 3)}',
  picture: { d: ${base}, mark: '${name.slice(0, 4)}', size: 9 },
  reads: 'time',
  words: ({ time }) => [time('T')],
  work,
  // LOGO! has no such block. If it has one: { name: 'OnDelayBlock', times: { fTimer: 'T' } }
  logo: undefined,
});
`,
);

// ---- its test ------------------------------------------------------------------------
mkdirSync('tests/unit/blocks', { recursive: true });
writeFileSync(
  test,
  `import { expect, it } from 'vitest';
import { signalsOf } from '../playBlock.ts';

it('${name}: TODO', () => {
  // one sign is one cycle of dt seconds
  expect(signalsOf('${name}', { Trg: '0111110' }, { params: { T: 0.3 }, dt: 0.1 })).toBe('0001110');
});
`,
);

// ---- the list: at the end of its group -----------------------------------------------
const LIST = 'src/blocks/list.ts';
const last = BLOCK_TYPES.filter((t) => t !== 'OTHER' && blockDef(t).group === known).at(-1);
if (!last) throw new Error(`the group ${known} is empty`);
const list = readFileSync(LIST, 'utf8');
const after = (text: string, line: RegExp, added: string): string => {
  const [found] = line.exec(text) ?? [];
  if (!found) throw new Error(`${line} is not in ${LIST}`);
  return text.replace(found, () => found + added);
};
const steps: readonly [RegExp, string][] = [
  [new RegExp(`^import \\{ ${last} \\} .*\\n`, 'm'), `import { ${name} } from './${known}/${file}.ts';\n`],
  [new RegExp(`^ {2}'${last}',\\n`, 'm'), `  '${name}',\n`],
  [new RegExp(`^ {2}${last},\\n`, 'm'), `  ${name},\n`],
];
writeFileSync(
  LIST,
  steps.reduce((text, [line, added]) => after(text, line, added), list),
);

console.log(`Written:\n  ${path}\n  ${test}\n  ${LIST}\nNext: fill in every TODO, then npm run check:short`);
