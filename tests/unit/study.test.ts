import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allParts } from '../../src/catalog/index.ts';
import { emptyCircuit } from '../../src/circuit/sheet.ts';
import type { Circuit } from '../../src/circuit/types.ts';
import { readText } from '../../src/files/pstn.ts';
import { breakSomething, isRightGuess } from '../../src/study/faults.ts';
import { hintOf } from '../../src/study/hints.ts';
import { TASKS } from '../../src/study/tasks.ts';
import { build } from './build.ts';

const S = 'air.compressed-air-supply';
const B32 = 'air.3-2-way-valve-pushbutton-normally-closed';
const SINGLE = 'air.single-acting-cylinder-spring-return';
const DOUBLE = 'air.double-acting-cylinder';
const SOL = 'air.5-2-way-solenoid-valve-spring-return';
const PILOT = 'air.5-2-way-valve-pneumatic-spring-return';
const PLUS = 'el.electrical-connection-plus24-v';
const ZERO = 'el.electrical-connection-0-v';
const COIL = 'el.valve-solenoid';

const example = (name: string): Circuit => {
  const read = readText(readFileSync(`examples/${name}.pstn`, 'utf8'));
  const circuit = read.ok ? read.circuits[0] : undefined;
  if (!circuit) throw new Error(name);
  return circuit;
};

const piloted = { s: S, v: PILOT, z: DOUBLE };
const toCylinder = ['s.1 v.1', 'v.4 z.cap', 'v.2 z.rod'];

const ANSWERS: Readonly<Record<string, () => Circuit>> = {
  single: () => build({ s: S, v: B32, z: SINGLE }, ['s.1 v.1', 'v.2 z.cap']).circuit,
  double: () => build({ ...piloted, b: B32 }, [...toCylinder, 's.1 b.1', 'b.2 v.L']).circuit,
  and: () =>
    build({ ...piloted, a: B32, b: B32, x: 'air.two-pressure-valve-and' }, [
      ...toCylinder,
      's.1 a.1',
      's.1 b.1',
      'a.2 x.1',
      'b.2 x.1b',
      'x.2 v.L',
    ]).circuit,
  or: () =>
    build({ ...piloted, a: B32, b: B32, x: 'air.shuttle-valve-or' }, [
      ...toCylinder,
      's.1 a.1',
      's.1 b.1',
      'a.2 x.1',
      'b.2 x.1b',
      'x.2 v.L',
    ]).circuit,
  speed: () =>
    build(
      { ...piloted, b: B32, d: 'air.one-way-flow-control-valve' },
      ['s.1 v.1', 's.1 b.1', 'b.2 v.L', 'v.4 z.cap', 'v.2 d.1', 'd.2 z.rod'],
      (s, ids) => {
        for (const p of s.parts) if (p.id === ids.d) p.fields.openingPct = 6;
      },
    ).circuit,
  solenoid: () =>
    build({ s: S, v: SOL, z: DOUBLE, p: PLUS, b: 'el.pushbutton-make', m: COIL, n: ZERO }, [
      ...toCylinder,
      'p.1 b.3',
      'b.4 m.A1',
      'm.A2 n.1',
    ]).circuit,
  hold: () => example('self-holding-relay'),
  'auto-return': () =>
    build(
      {
        s: S,
        v: 'air.5-2-way-solenoid-impulse-valve',
        z: DOUBLE,
        p: PLUS,
        b: 'el.pushbutton-make',
        m: COIL,
        l: 'el.limit-switch-with-roller-make',
        k: COIL,
        n: ZERO,
      },
      [...toCylinder, 'p.1 b.3', 'b.4 m.A1', 'm.A2 n.1', 'p.1 l.3', 'l.4 k.A1', 'k.A2 n.1'],
    ).circuit,
  sequence: () => example('two-cylinders'),
  lift: () => example('hydraulic-lift'),
  motor: () => example('motor-starter'),
};

describe('tasks', () => {
  for (const task of TASKS) {
    it(`${task.id}: a right circuit passes, an empty one does not`, () => {
      expect(task.goals.length).toBe(3);
      const answer = ANSWERS[task.id];
      if (!answer) throw new Error('no answer');
      expect(task.check(answer())).toEqual([true, true, true]);
      expect(task.check(emptyCircuit(task.domain, '', 'en')).every(Boolean)).toBe(false);
    });
  }

  it('a circuit that does something else does not pass', () => {
    const task = (id: string) => TASKS.find((t) => t.id === id);
    const [single, and, or] = [ANSWERS.single?.(), ANSWERS.and?.(), ANSWERS.or?.()];
    if (!single || !and || !or) throw new Error('no answers');
    expect(task('double')?.check(single)).toEqual([false, true, true]);
    expect(task('and')?.check(or)).toEqual([true, false, true]);
    expect(task('or')?.check(and)).toEqual([true, false, false]);
    expect(task('hold')?.check(single)).toEqual([false, false, false]);
    expect(task('speed')?.check(single)?.[1]).toBe(false);
  });
});

describe('faults', () => {
  for (const file of readdirSync('examples'))
    it(`${file}: something breaks that can be noticed`, () => {
      const circuit = example(file.replace('.pstn', ''));
      let seed = 7;
      const random = (): number => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const fault = breakSomething(circuit, random);
      expect(fault).toBeDefined();
      if (!fault) return;
      expect(isRightGuess(circuit, fault, fault.id)).toBe(true);
      const other = circuit.parts.find((p) => p.id !== fault.id);
      expect(isRightGuess(circuit, fault, other?.id ?? '')).toBe(false);
    });
});

it('every part of the catalog has a hint, valves are told by their ports', () => {
  expect(allParts.filter((p) => !p.valve && !hintOf(p.id)).map((p) => p.id)).toEqual([]);
  expect(hintOf('el.heater-single-phase')?.en).not.toContain('oil');
});
