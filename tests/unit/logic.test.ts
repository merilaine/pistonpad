import type { Draft } from 'immer';
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { BLOCKS, type BlockType, blockDef, matchesBlock, type ParamId } from '../../src/catalog/blocks.ts';
import { MODULE } from '../../src/catalog/module.ts';
import { addPart, connect, deleteItems } from '../../src/circuit/edit.ts';
import {
  addBlock,
  addWire,
  blockBox,
  canAdd,
  emptyProgram,
  heldTerminal,
  nameOfBlock,
  outPlace,
  pastePiece,
  pieceOf,
  pinPlaces,
  refusal,
  resizeModule,
  setParam,
} from '../../src/circuit/logic.ts';
import { drawProgram, terminalNames } from '../../src/circuit/logicDraw.ts';
import { routeProgram } from '../../src/circuit/logicRoute.ts';
import { portsOf } from '../../src/circuit/parts.ts';
import type { Circuit, LogicBlock, LogicProgram } from '../../src/circuit/types.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { LogicRunner, logicKey } from '../../src/simulation/logic.ts';
import { findProblems } from '../../src/simulation/problems.ts';
import { pressKey, type Signals } from '../../src/simulation/types.ts';
import { buttonsOf } from '../../src/study/bench.ts';
import { build, rename } from './build.ts';

const block = (id: string, type: BlockType, n = 1, params: Partial<Record<ParamId, number>> = {}): LogicBlock => ({
  id,
  type,
  x: 0,
  y: 0,
  n,
  params,
});

/** No button is pressed */
const NOBODY = {
  held: new Set<string>(),
  latched: new Set<string>(),
  clock: { ms: 0 },
  byHand: new Map(),
  network: new Map(),
} as unknown as Signals;

/** One block whose inputs are the terminals I1, I2, I3 in their order */
const bench = (type: BlockType, params: Partial<Record<ParamId, number>> = {}, more: Partial<LogicBlock> = {}) => {
  const tested = { ...block('b', type, 1, params), ...more };
  const pins = blockDef(type).pins.slice(0, 3);
  const program: LogicProgram = {
    ...emptyProgram(),
    blocks: [...pins.map((_, i) => block(`i${i}`, 'I', i + 1)), tested],
    wires: pins.map((p, i) => ({ id: `w${i}`, from: `i${i}`, to: 'b', pin: p.id })),
  };
  const signals = {
    held: new Set<string>(),
    latched: new Set<string>(),
    clock: { ms: 0 },
    byHand: new Map(),
    network: new Map(),
  } as unknown as Signals;
  const runner = new LogicRunner('m', program, signals);
  let on: readonly number[] = [];
  let was = false;
  let pulses = 0;
  const wait = (seconds: number): boolean => {
    for (let i = 0; i < Math.round(seconds * 100); i++) {
      runner.cycle(0.01, (n) => on.includes(n));
      const now = runner.isOn('b');
      if (now && !was) pulses++;
      was = now;
    }
    return runner.isOn('b');
  };
  return {
    runner,
    signals,
    wait,
    /** Puts 1 on these terminals, 0 on the others, and works through one cycle */
    put: (...inputs: number[]): boolean => {
      on = inputs;
      return wait(0.01);
    },
    pulses: () => pulses,
    reading: () => runner.reading('b'),
  };
};

describe('blocks of the program', () => {
  it('AND, OR and the others follow their tables', () => {
    const tables: [BlockType, boolean[]][] = [
      ['AND', [false, false, false, true]],
      ['NAND', [true, true, true, false]],
      ['OR', [false, true, true, true]],
      ['NOR', [true, false, false, false]],
      ['XOR', [false, true, true, false]],
    ];
    for (const [type, results] of tables) {
      const b = bench(type, { pins: 2 });
      expect(
        [[], [1], [2], [1, 2]].map((on) => b.put(...on)),
        type,
      ).toEqual(results);
    }
    const not = bench('NOT');
    expect([not.put(), not.put(1)]).toEqual([true, false]);
  });

  it('a message is shown while En is 1, with a confirmation until a click after that', () => {
    const plain = bench('TEXT');
    expect([plain.put(1), plain.put()]).toEqual([true, false]);
    const asks = bench('TEXT', { ack: 1 });
    const key = pressKey('m:b', 'main');
    asks.signals.held.add(key);
    expect(asks.put(1)).toBe(true);
    asks.signals.held.delete(key);
    expect(asks.put()).toBe(true);
    asks.signals.held.add(key);
    expect(asks.put()).toBe(false);
  });

  it('the signal of an output goes on into the program: a motor holds itself', () => {
    const program: LogicProgram = {
      ...emptyProgram(),
      blocks: [block('i', 'I'), block('stop', 'I', 2), block('or', 'OR'), block('and', 'AND', 2), block('q', 'Q')],
      wires: [
        { id: '1', from: 'i', to: 'or', pin: '1' },
        { id: '2', from: 'q', to: 'or', pin: '2' },
        { id: '3', from: 'or', to: 'and', pin: '1' },
        { id: '4', from: 'stop', to: 'and', pin: '2' },
        { id: '5', from: 'and', to: 'q', pin: '1' },
      ],
    };
    const r = new LogicRunner('m', program, NOBODY);
    const given = (on: number[]): boolean => {
      for (let i = 0; i < 3; i++) r.cycle(0.01, (n) => on.includes(n));
      return r.output(1);
    };
    expect([given([2]), given([1, 2]), given([2]), given([]), given([2])]).toEqual([false, true, true, false, false]);
  });

  it('an input without a line does not disturb AND and OR, a turned one counts the other way round', () => {
    const program = (type: BlockType): LogicProgram => ({
      ...emptyProgram(),
      blocks: [block('i', 'I'), block('b', type)],
      wires: [{ id: 'w', from: 'i', to: 'b', pin: '1' }],
    });
    for (const type of ['AND', 'OR'] as const) {
      const r = new LogicRunner('m', program(type), NOBODY);
      r.cycle(0.01, () => true);
      expect(r.isOn('b'), type).toBe(true);
      r.cycle(0.01, () => false);
      expect(r.isOn('b'), type).toBe(false);
    }
    const turned = bench('AND', { pins: 2 }, { not: ['2'] });
    expect([turned.put(1), turned.put(1, 2)]).toEqual([true, false]);
  });

  it('edges give one short pulse', () => {
    const and = bench('AND_EDGE', { pins: 2 });
    expect([and.put(1), and.put(1, 2), and.put(1, 2), and.put(2), and.put(1, 2)]).toEqual([
      false,
      true,
      false,
      false,
      true,
    ]);
    const nand = bench('NAND_EDGE', { pins: 2 });
    expect([nand.put(), nand.put(1, 2), nand.put(1), nand.put(1), nand.put()]).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
  });

  it('TON waits, TOF holds, TON/TOF does both', () => {
    const ton = bench('TON', { T: 2 });
    ton.put(1);
    expect(ton.wait(1.9)).toBe(false);
    expect(ton.reading()).toBeCloseTo(1.9);
    expect(ton.wait(0.1)).toBe(true);
    expect(ton.put()).toBe(false);

    const tof = bench('TOF', { T: 2 });
    expect(tof.put(1)).toBe(true);
    tof.put();
    expect(tof.wait(1.9)).toBe(true);
    expect(tof.wait(0.2)).toBe(false);
    tof.put(1);
    expect(tof.put(2)).toBe(false);

    const both = bench('TONOF', { TH: 1, TL: 0.5 });
    both.put(1);
    expect([both.wait(0.95), both.wait(0.1)]).toEqual([false, true]);
    both.put();
    expect([both.wait(0.45), both.wait(0.1)]).toEqual([true, false]);
  });

  it('TONR needs one pulse and remembers, WIPE and TP give a pulse of a set length', () => {
    const tonr = bench('TONR', { T: 1 });
    tonr.put(1);
    tonr.put();
    expect([tonr.wait(0.9), tonr.wait(0.2), tonr.wait(5)]).toEqual([false, true, true]);
    expect(tonr.put(2)).toBe(false);
    // another pulse does not start the time again
    tonr.put(1);
    tonr.put();
    tonr.wait(0.6);
    tonr.put(1);
    expect(tonr.wait(0.5)).toBe(true);

    const wipe = bench('WIPE', { T: 1 });
    expect(wipe.put(1)).toBe(true);
    expect([wipe.wait(0.9), wipe.wait(0.2)]).toEqual([true, false]);
    wipe.put();
    wipe.put(1);
    expect(wipe.put()).toBe(false);

    const tp = bench('TP', { TH: 1, TL: 0.5, N: 3 });
    tp.put(1);
    tp.put();
    expect([tp.wait(0.4), tp.wait(0.2), tp.wait(1)]).toEqual([false, true, false]);
    tp.wait(10);
    expect(tp.pulses()).toBe(3);
  });

  it('CLK blinks, RANDOM stays inside its limits', () => {
    const clk = bench('CLK', { TH: 0.5, TL: 0.25 });
    expect(clk.wait(1)).toBe(false);
    clk.put(1);
    clk.wait(2.98);
    expect(clk.pulses()).toBe(4);
    expect(clk.put(2)).toBe(false);

    const random = bench('RANDOM', { TH: 1, TL: 1 });
    random.put(1);
    expect(random.wait(1.05)).toBe(true);
    random.put();
    expect(random.wait(1.05)).toBe(false);
  });

  it('STAIR warns before the end, MULTI knows a long press', () => {
    const stair = bench('STAIR', { T: 5, TW: 2, TWL: 0.5 });
    expect(stair.put(1)).toBe(true);
    stair.put();
    expect([stair.wait(2.9), stair.wait(0.3), stair.wait(0.5), stair.wait(1.5)]).toEqual([true, false, true, false]);

    const multi = bench('MULTI', { T: 3, TL: 1, TW: 0 });
    multi.put(1);
    multi.put();
    expect([multi.wait(2.8), multi.wait(0.4)]).toEqual([true, false]);
    multi.put(1);
    multi.wait(1.2);
    multi.put();
    expect(multi.wait(60)).toBe(true);
    expect(multi.put(1)).toBe(false);
  });

  it('counters count, the stopwatch and the hours add time up', () => {
    const count = bench('CTUD', { on: 3, off: 2 });
    const pulse = (...with_: number[]): boolean => {
      count.put(2, ...with_);
      return count.put(...with_);
    };
    expect([pulse(), pulse(), pulse()]).toEqual([false, false, true]);
    expect([pulse(3), pulse(3)]).toEqual([true, false]);
    expect(count.reading()).toBe(1);
    count.put(1);
    expect(count.reading()).toBe(0);

    const hours = bench('HOURS', { T: 1 });
    hours.put(2);
    hours.wait(0.5);
    hours.put();
    hours.wait(5);
    expect(hours.reading()).toBeCloseTo(0.51);
    hours.put(2);
    expect(hours.wait(0.6)).toBe(true);
    expect(hours.put(1)).toBe(false);

    const watch = bench('STOPW');
    watch.put(1);
    watch.wait(1);
    watch.put(1, 2);
    watch.wait(1);
    expect(watch.reading()).toBeCloseTo(1.01);
    watch.put(1);
    expect(watch.reading()).toBeCloseTo(2.03);
  });

  it('FREQ sees how often the signal comes', () => {
    const freq = bench('FREQ', { on: 5, off: 3, T: 1 });
    const beat = (times: number): void => {
      for (let i = 0; i < times; i++) {
        freq.put(1);
        freq.wait(0.04);
        freq.put();
        freq.wait(1 / times - 0.06);
      }
    };
    beat(8);
    beat(8);
    expect(freq.runner.isOn('b')).toBe(true);
    beat(2);
    beat(2);
    expect(freq.runner.isOn('b')).toBe(false);
  });

  it('RS remembers and R wins, TOGGLE changes over', () => {
    const rs = bench('RS');
    expect([rs.put(1), rs.put(), rs.put(1, 2), rs.put()]).toEqual([true, true, false, false]);
    const toggle = bench('TOGGLE');
    expect([toggle.put(1), toggle.put(), toggle.put(1), toggle.put(2), toggle.put(2, 3)]).toEqual([
      true,
      true,
      false,
      true,
      false,
    ]);
  });

  it('SHIFT moves its bits, S shows them', () => {
    const program: LogicProgram = {
      ...emptyProgram(),
      blocks: [
        block('s2', 'S', 2),
        block('in', 'I', 1),
        block('trg', 'I', 2),
        block('dir', 'I', 3),
        block('r', 'SHIFT', 1, { bit: 1 }),
      ],
      wires: [
        { id: 'a', from: 'in', to: 'r', pin: 'In' },
        { id: 'b', from: 'trg', to: 'r', pin: 'Trg' },
        { id: 'c', from: 'dir', to: 'r', pin: 'Dir' },
      ],
    };
    const r = new LogicRunner('m', program, NOBODY);
    const put = (...on: number[]): boolean[] => {
      r.cycle(0.01, (n) => on.includes(n));
      r.cycle(0.01, () => false);
      return [r.isOn('r'), r.isOn('s2')];
    };
    expect(put(1, 2)).toEqual([true, false]);
    expect(put(2)).toEqual([false, true]);
    expect(put(2, 3)).toEqual([true, false]);
  });

  it('a flag works in several places, and a loop does not stop the program', () => {
    const program: LogicProgram = {
      ...emptyProgram(),
      // the output holds itself through the flag
      blocks: [block('read', 'M', 1), block('i', 'I'), block('or', 'OR'), block('write', 'M', 1)],
      wires: [
        { id: 'a', from: 'i', to: 'or', pin: '1' },
        { id: 'b', from: 'read', to: 'or', pin: '2' },
        { id: 'c', from: 'or', to: 'write', pin: '1' },
      ],
    };
    const r = new LogicRunner('m', program, NOBODY);
    r.cycle(0.01, () => true);
    for (let i = 0; i < 3; i++) r.cycle(0.01, () => false);
    expect([r.isOn('or'), r.isOn('read'), r.isOn('write')]).toEqual([true, true, true]);
  });

  it('C, F and SOFTKEY work when they are pressed', () => {
    for (const type of ['C', 'F'] as const) {
      const b = bench(type);
      const key = `${logicKey('m', block('b', type))}/main`;
      expect(key).toBe(`m:${type}1/main`);
      b.signals.held.add(key);
      expect(b.put()).toBe(true);
      b.signals.held.delete(key);
      expect(b.put()).toBe(false);
    }
    const soft = bench('SOFTKEY');
    soft.signals.latched.add('m:b/main');
    expect([soft.put(), soft.put(1)]).toEqual([false, true]);
  });

  /** The rules below were read in the LOGO! System Manual, chapter "LOGO! functions" */
  it('small rules of the manual: thresholds, reset, one cycle', () => {
    // while R is there the output is off, even when the counter starts above the limit
    const count = bench('CTUD', { on: 3, off: 3, start: 5 });
    expect([count.put(), count.put(1), count.wait(1), count.put()]).toEqual([true, false, false, true]);
    // on when there are more pulses than "On", not as many
    const freq = bench('FREQ', { on: 5, off: 3, T: 1 });
    const beat = (times: number): boolean => {
      for (let i = 0; i < 100; i++) freq.put(...(i < times * 2 && i % 2 === 0 ? [1] : []));
      return freq.runner.isOn('b');
    };
    expect([beat(5), beat(6), beat(4), beat(3)]).toEqual([false, true, true, false]);
    // the button of a softkey gives one cycle, and nothing without En
    const soft = bench('SOFTKEY', { way: 0 });
    soft.signals.held.add('m:b/main');
    expect([soft.put(1), soft.put(1)]).toEqual([true, false]);
    // the hours counter can switch its output off together with En
    const hours = bench('HOURS', { T: 1, way: 1 });
    hours.put(2);
    expect([hours.wait(1), hours.put(), hours.put(2)]).toEqual([true, false, true]);
    // INV turns the generator round only while it works
    const clk = bench('CLK', { TH: 1, TL: 1 });
    expect([clk.put(2), clk.put(1, 2), clk.put(1)]).toEqual([false, false, true]);
  });

  it('a flag is one cycle late, M8 is 1 in the first cycle, R clears the shift register', () => {
    const program: LogicProgram = {
      ...emptyProgram(),
      blocks: [block('i', 'I'), block('m', 'M', 1), block('q', 'Q', 1), block('start', 'M', 8)],
      wires: [
        { id: 'a', from: 'i', to: 'm', pin: '1' },
        { id: 'b', from: 'm', to: 'q', pin: '1' },
      ],
    };
    const r = new LogicRunner('m', program, NOBODY);
    const cycle = (): boolean[] => {
      r.cycle(0.01, () => true);
      return [r.isOn('q'), r.isOn('start')];
    };
    expect([cycle(), cycle(), cycle()]).toEqual([
      [false, true],
      [true, false],
      [true, false],
    ]);
    const shift: LogicProgram = {
      ...emptyProgram(),
      blocks: [block('in', 'HI'), block('trg', 'I', 1), block('r', 'I', 2), block('b', 'SHIFT', 1, { bit: 1 })],
      wires: [
        { id: 'a', from: 'in', to: 'b', pin: 'In' },
        { id: 'b', from: 'trg', to: 'b', pin: 'Trg' },
        { id: 'c', from: 'r', to: 'b', pin: 'R' },
      ],
    };
    const s = new LogicRunner('m', shift, NOBODY);
    s.cycle(0.01, (n) => n === 1);
    const before = s.isOn('b');
    s.cycle(0.01, (n) => n === 2);
    expect([before, s.isOn('b')]).toEqual([true, false]);
  });

  it('every block has its names, its hint and a way to work', () => {
    for (const b of BLOCKS)
      for (const lang of ['en', 'ru', 'et'] as const) {
        expect(b.names[lang], b.type).toBeTruthy();
        expect(b.hint[lang], b.type).toBeTruthy();
      }
    const found = (words: string): string[] => BLOCKS.filter((b) => matchesBlock(b, words)).map((b) => b.type);
    expect(found('ton')).toContain('TON');
    expect(found('задержка вкл')).toEqual(['TON', 'TONOF', 'TONR']);
    expect(found('on-delay')).toContain('TON');
  });
});

/** S1 → I1, 1B → I2, C1: Q1 lights a lamp */
const machine = (program: (s: Draft<Circuit>, id: string) => void = () => undefined) =>
  build(
    {
      plus: 'el.electrical-connection-plus24-v',
      zero: 'el.electrical-connection-0-v',
      a: MODULE,
      s1: 'el.pushbutton-make',
      lamp: 'el.indicator-light',
    },
    ['plus.1 a.+', 'zero.1 a.-', 'plus.1 s1.3', 's1.4 a.I1', 'a.Q1 lamp.1', 'lamp.2 zero.1'],
    (s, ids) => {
      rename(s, ids.lamp, 'P1');
      program(s, ids.a ?? '');
    },
  );
const programIn = (s: Draft<Circuit>, id: string): Draft<LogicProgram> => {
  const p = s.parts.find((q) => q.id === id)?.program;
  if (!p) throw new Error('no program');
  return p;
};
const holding = (s: Draft<Circuit>, id: string): void => {
  const i = addBlock(s, id, 'I', { x: 10, y: 20 });
  const c = addBlock(s, id, 'C', { x: 10, y: 45 });
  const rs = addBlock(s, id, 'RS', { x: 50, y: 20 });
  const q = addBlock(s, id, 'Q', { x: 90, y: 25 });
  const p = programIn(s, id);
  addWire(p, i, rs, 'S');
  addWire(p, c, rs, 'R');
  addWire(p, rs, q, '1');
};

describe('module in a circuit', () => {
  it('reads its inputs, switches its outputs and hears its own buttons', () => {
    const m = machine(holding);
    const lit = (): boolean => (m.state('lamp').on ?? 0) > 0.5;
    m.sim.advance(0.2);
    expect(lit()).toBe(false);
    m.press('s1', true);
    m.sim.advance(0.2);
    expect(m.state('a').lit).toBe('I1 Q1');
    m.press('s1', false);
    m.sim.advance(0.2);
    expect(lit()).toBe(true);
    const [button] = buttonsOf(m.circuit).filter((b) => b.part.name === 'C1');
    m.sim.press(button?.part.id ?? '', 'main', true);
    m.sim.advance(0.2);
    expect(lit()).toBe(false);
    expect(m.sim.short).toBeUndefined();
  });

  it('does nothing without its supply and forgets its program state', () => {
    const m = machine((s, id) => {
      holding(s, id);
      const line = s.lines.find((l) => [l.a, l.b].some((e) => 'part' in e && e.part === id && e.port === '-'));
      deleteItems(s, new Set([line?.id ?? '']));
    });
    m.press('s1', true);
    m.sim.advance(0.3);
    expect(m.state('a').lit).toBe('');
    expect(m.state('a').program?.works).toBe(false);
  });

  it('new settings work at once', () => {
    let id = '';
    const m = machine((s, module) => {
      const i = addBlock(s, module, 'I', { x: 10, y: 20 });
      id = addBlock(s, module, 'TON', { x: 50, y: 20 });
      const q = addBlock(s, module, 'Q', { x: 90, y: 20 });
      setParam(programIn(s, module), id, 'T', 60);
      addWire(programIn(s, module), i, id, 'Trg');
      addWire(programIn(s, module), id, q, '1');
    });
    m.press('s1', true);
    m.sim.advance(1);
    expect(m.state('a').program?.reading(id)).toBeCloseTo(1, 0);
    m.sim.update(produce(m.circuit, (d) => setParam(programIn(d, m.ids.a ?? ''), id, 'T', 0.5)));
    m.sim.advance(0.1);
    expect(m.state('a').lit).toBe('I1 Q1');
  });

  it('tells what is forgotten', () => {
    const kinds = (c: Circuit): string[] => findProblems(c, (p) => p.name).map((p) => p.kind);
    expect(kinds(machine().circuit)).toEqual(['moduleEmpty']);
    expect(kinds(machine(holding).circuit)).toEqual([]);
    const more = machine((s, id) => {
      holding(s, id);
      addBlock(s, id, 'I', { x: 10, y: 70 });
      addBlock(s, id, 'Q', { x: 90, y: 70 });
    });
    expect(kinds(more.circuit)).toEqual(['moduleInput', 'moduleOutput']);
  });

  it('gets up to 32 terminals, keeps its wires, and does not lose a terminal that is used', () => {
    const m = machine(holding);
    const id = m.ids.a ?? '';
    const places = (c: Circuit): Map<string, string> => {
      const part = c.parts.find((p) => p.id === id);
      return new Map(part && portsOf(part).map((p) => [p.id, `${p.x}/${p.y}`]));
    };
    const large = produce(m.circuit, (d) => {
      resizeModule(d, id, 'inputs', 99);
      resizeModule(d, id, 'outputs', 32);
    });
    expect(large.parts.find((p) => p.id === id)?.fields).toEqual({ inputs: 32, outputs: 32 });
    expect(places(large).size).toBe(66);
    for (const [port, at] of places(m.circuit)) expect(places(large).get(port), port).toBe(at);

    const used = produce(large, (d) => {
      const lamp = addPart(d, 'el.indicator-light', { x: 200, y: 150 });
      connect(d, { part: id, port: 'Q5' }, { part: lamp, port: '1' });
      const p = programIn(d, id);
      p.blocks.push({ id: 'x', type: 'I', x: 0, y: 0, n: 7 });
    });
    const part = used.parts.find((p) => p.id === id);
    if (!part) throw new Error('part');
    expect(heldTerminal(used, part, 'inputs')).toEqual({ n: 7, by: 'program' });
    expect(heldTerminal(used, part, 'outputs')).toEqual({ n: 5, by: 'wire' });
    const small = produce(used, (d) => {
      resizeModule(d, id, 'inputs', 1);
      resizeModule(d, id, 'outputs', 1);
    });
    expect(small.parts.find((p) => p.id === id)?.fields).toEqual({ inputs: 7, outputs: 5 });
    expect(small.lines).toHaveLength(used.lines.length);
  });

  it('is written into the file and read again', () => {
    const { circuit } = machine(holding);
    const result = readText(writeCircuit(circuit));
    expect(result.ok && result.circuits[0]).toEqual(circuit);
  });

  it('shows at I1 and Q1 what is wired to them', () => {
    const { circuit, ids } = machine(holding);
    const module = circuit.parts.find((p) => p.id === ids.a);
    expect(module && Object.fromEntries(terminalNames(circuit, module))).toEqual({ I1: 'S1', Q1: 'P1' });
  });
});

describe('sheet of the program', () => {
  it('all inputs, outputs and lines are on the grid', () => {
    for (const { type } of BLOCKS) {
      const b = block('b', type);
      const places = [...pinPlaces(b), ...(outPlace(b) ? [outPlace(b)] : [])];
      for (const p of places) expect([(p?.x ?? 1) % 5, (p?.y ?? 1) % 5], type).toEqual([0, 0]);
      expect(blockBox(b).y1 % 5).toBe(0);
    }
    const { circuit } = machine(holding);
    const program = circuit.parts.find((p) => p.program)?.program;
    if (!program) throw new Error('program');
    for (const way of routeProgram(program).values())
      way.slice(1).forEach((p, i) => {
        const q = way[i];
        expect(q && (q.x === p.x || q.y === p.y)).toBe(true);
        expect(p.x % 2.5).toBe(0);
      });
    expect(drawProgram(program, new Map([['I1', 'S1']]), 'ru').some((i) => i.kind === 'text' && i.text === 'S1')).toBe(
      true,
    );
  });

  it('gives free numbers, copies, and refuses what cannot be', () => {
    const { circuit, ids } = machine(holding);
    const id = ids.a ?? '';
    const next = produce(circuit, (d) => {
      const p = programIn(d, id);
      pastePiece(d, id, pieceOf(p, new Set(p.blocks.map((b) => b.id))), { x: 0, y: 60 });
    });
    const program = next.parts.find((p) => p.id === id)?.program;
    if (!program) throw new Error('program');
    expect(program.blocks.map(nameOfBlock)).toEqual(['I1', 'C1', 'B1', 'Q1', 'I1', 'C1', 'B2', 'Q2']);
    expect(program.wires).toHaveLength(6);

    const full = produce(circuit, (d) => {
      for (let i = 0; i < 12; i++) addBlock(d, id, 'Q', { x: 0, y: i * 10 });
    });
    const part = full.parts.find((p) => p.id === id);
    expect(part?.program?.blocks.filter((b) => b.type === 'Q')).toHaveLength(8);
    expect(part?.program && canAdd(part.program, 'Q', part)).toBe(false);

    const p: LogicProgram = {
      ...emptyProgram(),
      blocks: [block('w', 'STOPW'), block('a', 'M', 1), block('b', 'M', 1), block('i', 'I')],
      wires: [{ id: '1', from: 'i', to: 'a', pin: '1' }],
    };
    expect([refusal(p, 'w', 'a', '1'), refusal(p, 'i', 'b', '1'), refusal(p, 'i', 'a', '1')]).toEqual([
      'logicNumber',
      'logicFlagTwice',
      undefined,
    ]);
  });
});
