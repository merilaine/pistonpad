import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BlockType, ParamId } from '../../src/catalog/blocks.ts';
import { allParts } from '../../src/catalog/index.ts';
import { MODULE } from '../../src/catalog/module.ts';
import { connect } from '../../src/circuit/edit.ts';
import { addBlock, addWire, resizeModule, setParam } from '../../src/circuit/logic.ts';
import { emptyCircuit } from '../../src/circuit/sheet.ts';
import type { Circuit } from '../../src/circuit/types.ts';
import { readText } from '../../src/files/pstn.ts';
import { Bench } from '../../src/study/bench.ts';
import { tap } from '../../src/study/checks.ts';
import { hintOf } from '../../src/study/hints.ts';
import { TASKS, TOPICS } from '../../src/study/tasks.ts';
import { build, rename } from './build.ts';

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

const CONTACT = 'el.make-contact';
const OIL = {
  u: 'oil.pump-unit-simplified',
  x: 'oil.pressure-relief-valve',
  t: 'oil.reservoir',
  v: 'oil.4-2-way-hand-lever-valve',
  z: 'oil.double-acting-cylinder',
};
const OIL_LINES = ['u.P v.1', 'u.P x.P', 'x.T t.1', 'v.3 u.T', 'v.4 z.cap', 'v.2 z.rod'];

const piloted = { s: S, v: PILOT, z: DOUBLE };
const toCylinder = ['s.1 v.1', 'v.4 z.cap', 'v.2 z.rod'];

type Blocks = Readonly<Record<string, BlockType | readonly [BlockType, Partial<Record<ParamId, number>>]>>;

/** A program from short notes: "i1 r.S" is a line from the block i1 to the pin S of the block r */
const programmed = (
  parts: Readonly<Record<string, string>>,
  lines: readonly string[],
  blocks: Blocks,
  wires: readonly string[],
  more: Parameters<typeof build>[2] = () => undefined,
): Circuit =>
  build({ p: PLUS, n: ZERO, a: MODULE, ...parts }, ['p.1 a.+', 'n.1 a.-', ...lines], (s, ids) => {
    const byKey: Record<string, string> = {};
    Object.entries(blocks).forEach(([key, what], i) => {
      const [type, params] = typeof what === 'string' ? [what, {}] : what;
      if (type === 'AI') resizeModule(s, ids.a ?? '', 'analogInputs', 1);
      if (type === 'AQ') resizeModule(s, ids.a ?? '', 'analogOutputs', 1);
      byKey[key] = addBlock(s, ids.a ?? '', type, { x: 40 + (i % 5) * 40, y: 40 + Math.floor(i / 5) * 40 });
      const program = s.parts.find((p) => p.id === ids.a)?.program;
      for (const [id, v] of Object.entries(params)) if (program) setParam(program, byKey[key], id as ParamId, v);
    });
    const program = s.parts.find((p) => p.id === ids.a)?.program;
    for (const w of wires) {
      const [from = '', to = ''] = w.split(' ');
      const [block = '', pin = ''] = to.split('.');
      if (program) addWire(program, byKey[from] ?? '', byKey[block] ?? '', pin);
    }
    more(s, ids);
  }).circuit;

const BUTTON = 'el.pushbutton-make';
const LAMP = 'el.indicator-light';
const REED = 'el.reed-contact';
/** Buttons at I1 and I2, a lamp at Q1 */
const lampProgram = (blocks: Blocks, wires: readonly string[], button = BUTTON): Circuit =>
  programmed(
    { b: button, c: BUTTON, h: LAMP },
    ['p.1 b.3', 'b.4 a.I1', 'p.1 c.3', 'c.4 a.I2', 'a.Q1 h.1', 'h.2 n.1'],
    { i1: 'I', i2: 'I', ...blocks, q1: 'Q' },
    wires,
  );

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
  'plc-lamp': () => lampProgram({}, ['i1 q1.1']),
  'plc-hold': () => lampProgram({ r: 'RS' }, ['i1 r.S', 'i2 r.R', 'r q1.1']),
  'plc-toggle': () => lampProgram({ t: 'TOGGLE' }, ['i1 t.Trg', 't q1.1']),
  'plc-delay': () => lampProgram({ t: ['TON', { T: 3 }] }, ['i1 t.Trg', 't q1.1']),
  'plc-blink': () => lampProgram({ t: 'CLK' }, ['i1 t.En', 't q1.1'], 'el.detent-switch-make'),
  'plc-count': () => lampProgram({ t: 'CTUD' }, ['i1 t.Cnt', 'i2 t.R', 't q1.1']),
  'plc-pressure': () =>
    programmed(
      { s: S, b: 'air.analog-pressure-sensor', h: LAMP },
      ['s.1 b.1', 'a.Q1 h.1', 'h.2 n.1'],
      { i: 'AI', t: ['TRIG', { on: 400, off: 300 }], q: 'Q' },
      ['i t.Ax', 't q.1'],
      (s, ids) => {
        expect(connect(s, { part: ids.b ?? '', port: '2' }, { part: ids.a ?? '', port: 'AI1' })).toBe('ok');
      },
    ),
  'plc-ramp': () =>
    programmed(
      { b: 'el.detent-switch-make', v: 'el.voltmeter' },
      ['p.1 b.3', 'b.4 a.I1', 'v.2 n.1'],
      { i: 'I', r: 'RAMP', q: 'AQ' },
      ['i r.En', 'r q.1'],
      (s, ids) => {
        expect(connect(s, { part: ids.a ?? '', port: 'AQ1' }, { part: ids.v ?? '', port: '1' })).toBe('ok');
      },
    ),
  'plc-cylinder': () => example('logic-module'),
  'plc-sequence': () =>
    programmed(
      { s: S, v: SOL, z: DOUBLE, w: SOL, y: DOUBLE, b: BUTTON, e: REED, f: REED, g: REED, m: COIL, k: COIL },
      [
        ...toCylinder,
        's.1 w.1',
        'w.4 y.cap',
        'w.2 y.rod',
        ...['b', 'e', 'f', 'g'].flatMap((x, i) => [`p.1 ${x}.3`, `${x}.4 a.I${i + 1}`]),
        'a.Q1 m.A1',
        'm.A2 n.1',
        'a.Q2 k.A1',
        'k.A2 n.1',
      ],
      // A goes out with the button, B when A is at the end; at the end of B it turns round
      { i1: 'I', i2: 'I', i3: 'I', i4: 'I', r: 'RS', t: 'RS', x: 'RS', o: 'AND', q1: 'Q', q2: 'Q', l: 'NOT', u: 'AND' },
      [
        'i1 r.S',
        'i2 o.1',
        'x l.1',
        'l o.2',
        'o t.S',
        'i3 x.S',
        'i3 t.R',
        'i4 u.1',
        'x u.2',
        'u r.R',
        'i1 x.R',
        'r q1.1',
        't q2.1',
      ],
      (s, ids) => {
        // e: A is out, f: B is out, g: B is back
        for (const [key, cylinder, positionPct] of [
          ['e', 'z', 100],
          ['f', 'y', 100],
          ['g', 'y', 0],
        ] as const) {
          const reed = s.parts.find((p) => p.id === ids[key]);
          if (reed) Object.assign(reed, { target: ids[cylinder] });
          if (reed) reed.fields.positionPct = positionPct;
        }
      },
    ),
  'oil-first': () => build(OIL, OIL_LINES).circuit,
  'oil-speed': () =>
    build(
      { ...OIL, d: 'oil.one-way-flow-control-valve' },
      [...OIL_LINES.filter((l) => l !== 'v.2 z.rod'), 'v.2 d.2', 'd.1 z.rod'],
      (s, ids) => {
        for (const p of s.parts) if (p.id === ids.d) p.fields.openingPct = 60;
      },
    ).circuit,
  'oil-solenoid': () =>
    build({ ...OIL, v: 'oil.4-2-way-solenoid-valve-spring-return', p: PLUS, b: BUTTON, m: COIL, n: ZERO }, [
      ...OIL_LINES,
      'p.1 b.3',
      'b.4 m.A1',
      'm.A2 n.1',
    ]).circuit,
  'el-lamp': () => build({ p: PLUS, b: BUTTON, h: LAMP, n: ZERO }, ['p.1 b.3', 'b.4 h.1', 'h.2 n.1']).circuit,
  'el-hold': () =>
    build(
      { p: PLUS, o: 'el.pushbutton-break', b: BUTTON, r: 'el.relay', c: CONTACT, e: CONTACT, h: LAMP, n: ZERO },
      ['p.1 o.1', 'o.2 b.3', 'o.2 c.3', 'b.4 r.A1', 'c.4 r.A1', 'r.A2 n.1', 'p.1 e.3', 'e.4 h.1', 'h.2 n.1'],
      (s, ids) => {
        for (const id of [ids.r, ids.c, ids.e]) rename(s, id, 'K1');
      },
    ).circuit,
  'el-two': () =>
    build({ p: PLUS, a: 'el.detent-switch-changeover', b: 'el.detent-switch-changeover', h: LAMP, n: ZERO }, [
      'p.1 a.1',
      'a.2 b.2',
      'a.4 b.4',
      'b.1 h.1',
      'h.2 n.1',
    ]).circuit,
  'el-off-delay': () =>
    build(
      { p: PLUS, b: BUTTON, r: 'el.relay-with-switch-off-delay', c: CONTACT, h: LAMP, n: ZERO },
      ['p.1 b.3', 'b.4 r.A1', 'r.A2 n.1', 'p.1 c.3', 'c.4 h.1', 'h.2 n.1'],
      (s, ids) => {
        for (const id of [ids.r, ids.c]) rename(s, id, 'K1');
        for (const p of s.parts) if (p.id === ids.r) p.fields.delayS = 3;
      },
    ).circuit,
  lift: () => example('hydraulic-lift'),
  motor: () => example('motor-starter'),
};

describe('tasks', () => {
  it('every topic has tasks, and no task is there twice', () => {
    expect(TOPICS.map((t) => t.id)).toEqual(['plc', 'pneumatic', 'hydraulic', 'electric']);
    expect(new Set(TASKS.map((t) => t.id)).size).toBe(TASKS.length);
    expect(Object.keys(ANSWERS).toSorted()).toEqual(TASKS.map((t) => t.id).toSorted());
  });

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
    const [lamp, button, held] = [ANSWERS['plc-lamp']?.(), ANSWERS['el-lamp']?.(), ANSWERS['plc-hold']?.()];
    if (!lamp || !button || !held) throw new Error('no answers');
    // a lamp that a wire switches is not a program
    expect(task('plc-lamp')?.check(button)).toEqual([false, true, true]);
    for (const id of ['plc-hold', 'plc-toggle', 'plc-delay', 'plc-blink', 'plc-count'])
      expect(task(id)?.check(lamp).every(Boolean), id).toBe(false);
    for (const id of ['plc-toggle', 'plc-count', 'plc-delay'])
      expect(task(id)?.check(held).every(Boolean), id).toBe(false);
    expect(task('el-two')?.check(button)).toEqual([false, false, false]);
    expect(task('el-off-delay')?.check(button)).toEqual([true, false, true]);
  });
});

it('the PI controller holds 3 bar, and 4.5 bar when S1 is on', () => {
  const circuit = example('pressure-control');
  const bench = new Bench(circuit);
  const gauge = circuit.parts.find((p) => p.type === 'air.pressure-gauge');
  const [s1] = bench.buttons.filter((b) => b.electric);
  if (!gauge || !s1) throw new Error('no parts');
  const bar = (): number => bench.state(gauge).value?.amount ?? 0;
  bench.wait(30);
  expect(bar()).toBeCloseTo(3, 0);
  bench.press(s1);
  bench.wait(30);
  expect(bar()).toBeCloseTo(4.5, 0);
});

it('the press goes down after a short press, comes back by itself, and Stop sends it back at once', () => {
  const circuit = example('electrohydraulic-press');
  const run = (stopAfter?: number): readonly number[] => {
    const bench = new Bench(circuit);
    const [stop, start] = [bench.buttons.find((b) => b.breaks), bench.buttons.find((b) => !b.breaks)];
    if (!stop || !start) throw new Error('no buttons');
    bench.wait(1);
    expect(bench.stroke()).toBeLessThan(0.02);
    tap(bench, start);
    const seen: number[] = [];
    for (let t = 0; t < 12; t += 0.1) {
      if (stopAfter !== undefined && Math.abs(t - stopAfter) < 0.05) tap(bench, stop);
      bench.wait(0.1);
      seen.push(bench.stroke());
    }
    expect(bench.isShort).toBe(false);
    return seen;
  };
  const whole = run();
  expect(Math.max(...whole)).toBeGreaterThan(0.95);
  expect(whole.at(-1)).toBeLessThan(0.02);
  const stopped = run(1);
  expect(Math.max(...stopped)).toBeLessThan(0.7);
  expect(stopped.at(-1)).toBeLessThan(0.02);
});

it('every part of the catalog has a hint, valves are told by their ports', () => {
  expect(allParts.filter((p) => !p.valve && !hintOf(p.id)).map((p) => p.id)).toEqual([]);
  expect(hintOf('el.heater-single-phase')?.en).not.toContain('oil');
});
