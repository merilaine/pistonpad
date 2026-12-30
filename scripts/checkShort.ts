import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/*
 * The checks with a short answer: a line for what is right, the mistakes for what is not. Of the tests only those run
 * that have to do with files that are changed and not committed yet.
 *
 *   npm run check:short          code style, types, tests of what is changed
 *   npm run check:short all      the same with all tests
 *   npm run check:short logic complete    the same with the tests whose files have these words in their names
 */

const MOST_LINES = 30;
const words = process.argv.slice(2);
let isWrong = false;

const run = (script: string, ...args: string[]): { ok: boolean; text: string } => {
  const r = spawnSync(process.execPath, [join('node_modules', script), ...args], { encoding: 'utf8' });
  return { ok: r.status === 0, text: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};
const report = (name: string, mistakes: readonly string[]): void => {
  console.log(mistakes.length === 0 ? `ok     ${name}` : `WRONG  ${name}`);
  if (mistakes.length === 0) return;
  isWrong = true;
  for (const line of mistakes.slice(0, MOST_LINES)) console.log(`  ${line}`);
  if (mistakes.length > MOST_LINES) console.log(`  … and ${mistakes.length - MOST_LINES} more lines`);
};
const linesOf = (text: string): string[] => text.split('\n').filter((l) => l.trim());

const lint = run('@biomejs/biome/bin/biome', 'check', '.', '--reporter=concise', '--error-on-warnings');
report(
  'code style (npx biome check --write . puts most of it right)',
  lint.ok ? [] : linesOf(lint.text).filter((l) => /:\d+:\d+:|format/.test(l)),
);

const types = run('typescript/bin/tsc', '--noEmit');
report('types', types.ok ? [] : linesOf(types.text));

interface TestFile {
  readonly name: string;
  readonly message: string;
  readonly assertionResults: readonly {
    readonly fullName: string;
    readonly status: string;
    readonly failureMessages: readonly string[];
  }[];
}
const folder = mkdtempSync(join(tmpdir(), 'pistonpad-'));
const file = join(folder, 'tests.json');
const chosen = words[0] === 'all' ? [] : words.length > 0 ? words : ['--changed'];
const tests = run(
  'vitest/vitest.mjs',
  ...['run', ...chosen, '--passWithNoTests', '--reporter=json', `--outputFile=${file}`],
);
const mistakes: string[] = [];
let passed = 0;
try {
  const { testResults } = JSON.parse(readFileSync(file, 'utf8')) as { testResults: readonly TestFile[] };
  for (const f of testResults) {
    const name = f.name.replaceAll('\\', '/').replace(/^.*\/tests\//, 'tests/');
    if (f.assertionResults.length === 0) mistakes.push(`${name}: ${f.message.split('\n')[0]}`);
    for (const t of f.assertionResults) {
      if (t.status === 'passed') passed++;
      if (t.status !== 'failed') continue;
      const parts = (t.failureMessages[0] ?? '').split('\n    at ');
      const place = parts.find((l) => l.includes('/tests/') || l.includes('\\tests\\'))?.match(/:(\d+):\d+\)?$/)?.[1];
      mistakes.push(`${name}:${place ?? '?'} ${t.fullName}`, ...linesOf(parts[0] ?? '').map((l) => `  ${l}`));
    }
  }
} catch {
  if (!tests.ok) mistakes.push(...linesOf(tests.text));
}
rmSync(folder, { recursive: true, force: true });
report(`tests, ${passed} passed`, mistakes);

process.exit(isWrong ? 1 : 0);
