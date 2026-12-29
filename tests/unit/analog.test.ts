import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { ANALOG } from '../../src/catalog/analogBlocks.ts';
import { type BlockType, blockDef, type ParamId } from '../../src/catalog/blocks.ts';
import { MODULE } from '../../src/catalog/module.ts';
import { connect } from '../../src/circuit/edit.ts';
import {
  addBlock,
  addWire,
  emptyProgram,
  pastePiece,
  pieceOf,
  refusal,
  removeFromProgram,
  resizeModule,
  setParam,
  setRef,
} from '../../src/circuit/logic.ts';
import { settingsLines } from '../../src/circuit/logicText.ts';
import { portsOf } from '../../src/circuit/parts.ts';
import type { LogicBlock, LogicProgram, PlacedPart } from '../../src/circuit/types.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { LogicRunner } from '../../src/simulation/logic.ts';
import { Simulation } from '../../src/simulation/simulation.ts';
import type { Signals } from '../../src/simulation/types.ts';
import { build } from './build.ts';

type Params = Partial<Record<ParamId, number>>;
const NOBODY = {
  held: new Set<string>(),
  latched: new Set<string>(),
  clock: { ms: 0 },
  byHand: new Map(),
  network: new Map(),
} as unknown as Signals;
const block = (id: string, type: BlockType, n = 1, params: Params = {}, refs = {}): LogicBlock => ({
  id,
  type,
  x: 0,
  y: 0,
  n,
  params,
  refs,
});

/** One block: its signals come from I1…, its numbers from AI1…, each in the order of the pins */
const bench = (type: BlockType, params: Params = {}, refs = {}, more: readonly LogicBlock[] = []) => {
  const { pins } = blockDef(type);
  const signals = pins.filter((p) => !p.isNumber);
  const numbers = pins.filter((p) => p.isNumber);
  const program: LogicProgram = {
    ...emptyProgram(),
    blocks: [
      ...signals.map((_, i) => block(`i${i}`, 'I', i + 1)),
      ...numbers.map((_, i) => block(`a${i}`, 'AI', i + 1)),
      ...more,
      block('b', type, 1, params, refs),
    ],
    wires: [
      ...signals.map((p, i) => ({ id: `w${i}`, from: `i${i}`, to: 'b', pin: p.id })),
      ...numbers.map((p, i) => ({ id: `v${i}`, from: `a${i}`, to: 'b', pin: p.id })),
    ],
  };
  const runner = new LogicRunner('m', program, NOBODY);
  let on: readonly number[] = [];
  let levels: readonly number[] = [];
  /** Sets the signals and the numbers, waits and tells what the block gives */
  const at = (now: readonly number[], amounts: readonly number[] = levels, seconds = 0.01): number | boolean => {
    [on, levels] = [now, amounts];
    for (let i = 0; i < Math.round(seconds * 100); i++)
      runner.cycle(
        0.01,
        (n) => (on[n - 1] ?? 0) > 0,
        (n) => levels[n - 1] ?? 0,
      );
    return blockDef(type).out === 'number' ? (runner.reading('b') ?? Number.NaN) : runner.isOn('b');
  };
  return { at, runner };
};

describe('blocks that compare', () => {
  it('TRIG: on above "On", off at "Off" or less, or on between them', () => {
    const { at } = bench('TRIG', { on: 500, off: 400 });
    expect([500, 501, 401, 400, 450].map((v) => at([], [v]))).toEqual([false, true, true, false, false]);
    const between = bench('TRIG', { on: 300, off: 600 });
    expect([299, 300, 599, 600].map((v) => between.at([], [v]))).toEqual([false, true, true, false]);
    // 0…1000 as 0…10 bar in tenths
    const bars = bench('TRIG', { on: 60, off: 50, A: 0.1 });
    expect([600, 611, 490].map((v) => bars.at([], [v]))).toEqual([false, true, false]);
  });

  it('DIFF: the second threshold is a difference', () => {
    const { at } = bench('DIFF', { on: 500, delta: -100 });
    expect([500, 501, 401, 400].map((v) => at([], [v]))).toEqual([false, true, true, false]);
    const up = bench('DIFF', { on: 500, delta: 100 });
    expect([499, 500, 599, 600].map((v) => up.at([], [v]))).toEqual([false, true, true, false]);
  });

  it('CMP looks at the difference of its two values', () => {
    const { at } = bench('CMP', { on: 15, off: 5 });
    expect(
      [
        [315, 300],
        [316, 300],
        [306, 300],
        [305, 300],
      ].map((v) => at([], v)),
    ).toEqual([false, true, true, false]);
  });

  it('WATCH remembers the value at En', () => {
    const { at } = bench('WATCH', { above: 50, below: 20 });
    expect(at([0], [400])).toBe(false);
    expect(at([1], [400])).toBe(false);
    expect([450, 451, 380, 379, 400].map((v) => at([1], [v]))).toEqual([false, true, false, true, false]);
    expect(at([0], [900])).toBe(false);
    expect(at([1], [900])).toBe(false);
  });
});

describe('blocks that count', () => {
  it('AMP: gain and offset, and never more than 16 bits', () => {
    expect(bench('AMP', { A: 0.1, B: -20 }).at([], [555])).toBe(36);
    expect(bench('AMP', { A: -10, B: 0 }).at([], [1000])).toBe(-10_000);
  });

  it('MATH: signs, brackets, rounding', () => {
    // 12 + 6 / 3 − 1 out of the manual
    const v = { V1: 12, op1: 0, V2: 6, op2: 3, V3: 3, op3: 1, V4: 1 };
    const results = [0, 1, 2, 3, 4].map((order) => bench('MATH', { ...v, order }).at([1]));
    expect(results).toEqual([(12 + 6) / 3 - 1, (12 + 6) / (3 - 1), 12 + 6 / 3 - 1, 12 + (6 / 3 - 1), 12 + 6 / (3 - 1)]);
    expect(bench('MATH', { V1: 10, op1: 3, V2: 4 }).at([1])).toBe(3);
  });

  it('MATH without En gives 0 or holds, too great numbers stop at the end', () => {
    const { at } = bench('MATH', { V1: 7 });
    expect([at([0]), at([1]), at([0])]).toEqual([0, 7, 0]);
    const holds = bench('MATH', { V1: 7, hold: 1 });
    expect([holds.at([1]), holds.at([0])]).toEqual([7, 7]);
    expect(bench('MATH', { V1: 30_000, op1: 2, V2: 30_000 }).at([1])).toBe(32_767);
    expect(bench('MATH', { V1: 30_000, op1: 2, V2: -30_000 }).at([1])).toBe(-32_768);
    expect(bench('MATH', { V1: 5, op1: 3, V2: 0 }).at([1])).toBe(32_767);
  });

  it('a value can come from another block', () => {
    const amp = block('amp', 'AMP', 2, { A: 1, B: 5 });
    const program = {
      ...emptyProgram(),
      blocks: [block('a', 'AI'), block('hi', 'HI'), block('m', 'MATH', 1, { op1: 2, V2: 3 }, { V1: 'amp' }), amp],
      wires: [
        { id: '1', from: 'a', to: 'amp', pin: 'Ax' },
        { id: '2', from: 'hi', to: 'm', pin: 'En' },
      ],
    };
    const runner = new LogicRunner('m', program, NOBODY);
    runner.cycle(
      0.01,
      () => false,
      () => 100,
    );
    expect(runner.reading('m')).toBe(315);
    expect(settingsLines(program.blocks[2] as LogicBlock, 'en', () => 'B2')).toEqual(['B2 × 3']);
  });

  it('ERROR names what went wrong', () => {
    const math = (params: Params) => [block('hi', 'HI'), block('m', 'MATH', 2, params)];
    const run = (params: Params, mode: number): boolean => {
      const error = block('e', 'ERROR', 1, { mode }, { math: 'm' });
      const runner = new LogicRunner(
        'm',
        {
          ...emptyProgram(),
          blocks: [error, ...math(params)],
          wires: [
            { id: '1', from: 'hi', to: 'm', pin: 'En' },
            { id: '2', from: 'hi', to: 'e', pin: 'En' },
          ],
        },
        NOBODY,
      );
      runner.cycle(0.01, () => false);
      return runner.isOn('e');
    };
    const byZero = { V1: 1, op1: 3, V2: 0 };
    const tooGreat = { V1: 9999, op1: 2, V2: 9999 };
    expect([0, 1, 2].map((mode) => run(byZero, mode))).toEqual([true, false, true]);
    expect([0, 1, 2].map((mode) => run(tooGreat, mode))).toEqual([false, true, true]);
    expect(run({ V1: 1 }, 2)).toBe(false);
  });

  it('MUX: two signals choose one of four', () => {
    const { at } = bench('MUX', { V1: 1, V2: 2, V3: 3, V4: 4 });
    expect([at([1, 0, 0]), at([1, 0, 1]), at([1, 1, 0]), at([1, 1, 1]), at([0, 1, 1])]).toEqual([1, 2, 3, 4, 0]);
  });

  it('MAX/MIN: remembers while En is 1', () => {
    const most = bench('MAXMIN', { mode: 1, erase: 0 });
    expect([10, 50, 20].map((v) => most.at([1, 0], [v]))).toEqual([10, 50, 50]);
    expect(most.at([0, 0], [90])).toBe(50);
    const both = bench('MAXMIN', { mode: 2, erase: 1 });
    for (const v of [30, 10, 70]) both.at([1, 0], [v]);
    expect([both.at([1, 0], [40]), both.at([1, 1], [40]), both.at([0, 1], [40]), both.at([1, 1], [40])]).toEqual([
      10, 70, 0, 40,
    ]);
    expect(bench('MAXMIN', { mode: 3 }).at([1, 0], [33])).toBe(33);
  });

  it('the converters meet in the memory of the module', () => {
    const program = {
      ...emptyProgram(),
      blocks: [
        block('x', 'AI'),
        block('f', 'I_TO_F', 1, { address: 4, Res: 0.1 }),
        block('i', 'F_TO_I', 2, { address: 4, Res: 0.5 }),
      ],
      wires: [{ id: '1', from: 'x', to: 'f', pin: 'Ax' }],
    };
    const both = new LogicRunner('m', program, NOBODY);
    both.cycle(
      0.01,
      () => false,
      () => 123,
    );
    expect([both.reading('f'), both.reading('i')]).toEqual([123, 25]);
  });
});

describe('blocks that need time', () => {
  it('RAMP goes evenly up, to the second level and slowly down', () => {
    const { at } = bench('RAMP', { L1: 1000, L2: 400, rate: 1000, StSp: 100 });
    at([0, 0, 0], [], 0.1);
    expect(at([1, 0, 0], [], 0.05)).toBe(100);
    const half = at([1, 0, 0], [], 0.45);
    expect(half).toBeGreaterThan(400);
    expect(half).toBeLessThan(700);
    expect(at([1, 0, 0], [], 1)).toBe(1000);
    expect(at([1, 1, 0], [], 1)).toBe(400);
    expect(at([1, 1, 1], [], 0.35)).toBe(100);
    expect(at([1, 1, 1], [], 0.3)).toBe(0);
    // it begins again only after En has gone
    expect(at([1, 0, 0], [], 1)).toBe(0);
    at([0, 0, 0], [], 0.02);
    expect(at([1, 0, 0], [], 2)).toBe(1000);
    expect(at([0, 0, 0], [], 0.01)).toBe(0);
  });

  it('PWM: on for a share of the period', () => {
    const { at } = bench('PWM', { T: 4 });
    const share = (value: number): number => {
      at([0], [value], 0.02);
      let on = 0;
      for (let i = 0; i < 800; i++) if (at([1], [value]) === true) on++;
      return on / 800;
    };
    expect(share(0)).toBe(0);
    expect(share(500)).toBeCloseTo(0.5, 2);
    expect(share(800)).toBeCloseTo(0.8, 2);
    expect(share(1000)).toBe(1);
    expect(at([0], [1000])).toBe(false);
  });

  it('FILTER and AVG give an average', () => {
    const filter = bench('FILTER', { Sn: 0 });
    expect(filter.at([], [100])).toBe(100);
    expect(filter.at([], [900], 0.04)).toBe(500);
    expect(filter.at([], [900], 0.04)).toBe(900);
    const { at } = bench('AVG', { T: 1, Sn: 100 });
    at([0, 0], [200]);
    at([1, 0], [200], 0.5);
    expect(at([1, 0], [600], 0.49)).toBe(0);
    expect(at([1, 0], [600], 0.02)).toBeCloseTo(400, -1);
    expect(at([0, 0], [600], 1)).toBeCloseTo(400, -1);
    expect(at([1, 1], [600])).toBe(0);
  });

  it('PI: by hand, reset, and it holds the value of a tank', () => {
    const { at } = bench('PI', { SP: 500, KC: 2, TI: 2, Mq: 300 });
    expect(at([0, 0], [0])).toBe(300);
    expect(at([1, 1], [0])).toBe(0);
    let level = 0;
    let out = 0;
    for (let i = 0; i < 6000; i++) {
      out = Number(at([1, 0], [Math.round(level)]));
      // the tank fills with the output and runs empty by itself
      level += (out - level) * 0.01 * 0.5;
    }
    expect(level).toBeCloseTo(500, -1);
    // the other way round: too much of the value needs more
    const cools = bench('PI', { SP: 500, KC: 1, TI: 5999, way: 1 });
    expect([cools.at([1, 0], [700], 0.5), cools.at([1, 0], [400], 1)]).toEqual([200, 0]);
  });
});

describe('the module', () => {
  it('a voltage comes to AI, the number goes out at AQ, and the wires follow the terminals', () => {
    const { circuit } = build(
      {
        p: 'el.electrical-connection-plus24-v',
        n: 'el.electrical-connection-0-v',
        a: MODULE,
        g: 'el.function-generator',
        l: 'el.voltmeter',
      },
      ['p.1 a.+', 'n.1 a.-', 'n.1 l.2'],
      (s, ids) => {
        for (const p of s.parts) if (p.id === ids.g) Object.assign(p.fields, { ampV: 0, offsetV: 4 });
        const id = ids.a ?? '';
        expect(portsOf(s.parts.find((p) => p.id === id) as PlacedPart).some((p) => p.id === 'AI1')).toBe(false);
        resizeModule(s, id, 'analogInputs', 2);
        resizeModule(s, id, 'analogOutputs', 1);
        expect(connect(s, { part: ids.g ?? '', port: '1' }, { part: id, port: 'AI2' })).toBe('ok');
        expect(connect(s, { part: id, port: 'AQ1' }, { part: ids.l ?? '', port: '1' })).toBe('ok');
        const [input, amp, output] = (['AI', 'AMP', 'AQ'] as const).map((t, i) =>
          addBlock(s, id, t, { x: 40 * i, y: 20 }),
        );
        const program = s.parts.find((p) => p.id === id)?.program;
        if (!program || !input || !amp || !output) throw new Error('no program');
        for (const b of program.blocks) if (b.id === input) b.n = 2;
        setParam(program, amp, 'A', -0.5);
        setParam(program, amp, 'B', 1000);
        addWire(program, input, amp, 'Ax');
        addWire(program, amp, output, '1');
        // one input more: AI2 moves on, its wire goes with it
        resizeModule(s, id, 'inputs', 12);
        const module = s.parts.find((p) => p.id === id) as PlacedPart;
        const port = portsOf(module).find((p) => p.id === 'AI2');
        const wire = s.lines.find((l) => 'part' in l.b && l.b.port === 'AI2');
        const last = wire?.points.at(-1);
        expect(last && port && (last.x === port.x || last.y === port.y)).toBe(true);
      },
    );
    const sim = new Simulation(circuit);
    sim.advance(0.2);
    const meter = circuit.parts.find((p) => p.type === 'el.voltmeter');
    // 4 V is 400, 1000 − 200 is 800, and that is 8 V
    expect(sim.frame().parts.get(meter?.id ?? '')?.value?.amount).toBeCloseTo(8, 1);
  });

  it('a flag passes a number on, a stopwatch gives its time as a number', () => {
    const program: LogicProgram = {
      ...emptyProgram(),
      blocks: [
        block('hi', 'HI'),
        block('w', 'STOPW', 1, { way: 0 }),
        block('m', 'AM', 3),
        block('n', 'AM', 3),
        block('t', 'TRIG', 2, { on: 49, off: 49 }),
      ],
      wires: [
        { id: '1', from: 'hi', to: 'w', pin: 'En' },
        { id: '2', from: 'w', to: 'm', pin: '1' },
        { id: '3', from: 'n', to: 't', pin: 'Ax' },
      ],
    };
    const runner = new LogicRunner('m', program, NOBODY);
    const run = (cycles: number): void => {
      for (let i = 0; i < cycles; i++) runner.cycle(0.01, () => false);
    };
    run(45);
    expect(runner.isOn('t')).toBe(false);
    run(10);
    expect(runner.isOn('t')).toBe(true);
  });

  it('a line joins a number only with a number', () => {
    const p: LogicProgram = {
      ...emptyProgram(),
      blocks: [block('i', 'I'), block('a', 'AI'), block('q', 'Q'), block('o', 'AQ'), block('t', 'TRIG')],
      wires: [],
    };
    expect([
      refusal(p, 'a', 'q', '1'),
      refusal(p, 'i', 'o', '1'),
      refusal(p, 'a', 'o', '1'),
      refusal(p, 'a', 't', 'Ax'),
      refusal(p, 't', 'q', '1'),
    ]).toEqual(['logicNumber', 'logicSignal', undefined, undefined, undefined]);
  });

  it('settings from another block are kept in the file, copied and forgotten with the block', () => {
    let [amp, math] = ['', ''];
    const { circuit } = build({ a: MODULE }, [], (s, ids) => {
      const id = ids.a ?? '';
      amp = addBlock(s, id, 'AMP', { x: 20, y: 20 });
      math = addBlock(s, id, 'MATH', { x: 60, y: 20 });
      const program = s.parts.find((p) => p.id === id)?.program;
      if (!program) throw new Error('no program');
      setParam(program, amp, 'B', -20);
      setRef(program, math, 'V1', amp);
      expect(addBlock(s, id, 'AI', { x: 0, y: 0 })).toBe('');
      addWire(program, amp, math, 'En');
    });
    const read = readText(writeCircuit(circuit));
    const program = read.ok ? read.circuits[0]?.parts[0]?.program : undefined;
    if (!program) throw new Error('not read');
    expect(program.blocks.find((b) => b.id === amp)?.params?.B).toBe(-20);
    expect(program.blocks.find((b) => b.id === math)?.refs).toEqual({ V1: amp });
    // a line from a number to a signal is not a good one
    expect(program.wires).toEqual([]);
    const twice = produce(circuit, (s) => {
      const id = s.parts[0]?.id ?? '';
      const ids = pastePiece(s, id, pieceOf(program, new Set([amp, math])), { x: 0, y: 40 });
      const own = s.parts[0]?.program;
      expect(own?.blocks.find((b) => b.id === ids[1])?.refs).toEqual({ V1: ids[0] });
      if (own) removeFromProgram(own, new Set([amp]));
    });
    expect(twice.parts[0]?.program?.blocks.find((b) => b.id === math)?.refs).toBeUndefined();
  });

  it('every analog block has its words in three languages', () => {
    for (const b of ANALOG)
      for (const words of [b.names, b.hint, ...b.params.map((p) => p.names)])
        expect(Object.values(words).every(Boolean), b.type).toBe(true);
  });
});
