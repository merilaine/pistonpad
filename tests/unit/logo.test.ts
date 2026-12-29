import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ladderOf, powered } from '../../src/circuit/ladder.ts';
import { blockBox, nameOfBlock, outPlace } from '../../src/circuit/logic.ts';
import { routeProgram } from '../../src/circuit/logicRoute.ts';
import { crossesBox, segmentsOf } from '../../src/circuit/route.ts';
import type { LogicBlock, LogicProgram } from '../../src/circuit/types.ts';
import { JavaObject, readJavaStream } from '../../src/files/javaStream.ts';
import { writeJavaStream } from '../../src/files/javaWriter.ts';
import { type LogoResult, readLogo } from '../../src/files/logo.ts';
import PACKED from '../../src/files/logoParts.json';
import { writeLogo } from '../../src/files/logoSave.ts';
import { timeWords } from '../../src/files/logoWrite.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { logicKey } from '../../src/simulation/logic.ts';
import { findProblems } from '../../src/simulation/problems.ts';
import { Simulation } from '../../src/simulation/simulation.ts';
import { javaFile, type Made, made, type Value } from './javaFile.ts';
import { amount, holding, ladder, OPEN, ownBlock, Program, signals, time } from './logoFile.ts';

const PARTS = new Uint8Array(inflateRawSync(Buffer.from(PACKED.data, 'base64')));

const opened = (result: LogoResult) => {
  if (!result.ok) throw new Error(result.problem);
  const program = result.circuit.parts.find((p) => p.program)?.program as LogicProgram;
  const block = (name: string) => {
    const [, letter = '', n = ''] = /^([A-Z]+)(\d+)$/.exec(name) ?? [];
    const isIo = letter !== 'B';
    const found = program.blocks.find(
      (b) => b.n === Number(n) && (isIo ? b.type === letter : !/^(A?[IQM])$/.test(b.type)),
    );
    if (!found) throw new Error(name);
    return found;
  };
  const lines = program.wires.map((w) => {
    const [a, b] = [w.from, w.to].map((id) => program.blocks.find((q) => q.id === id));
    return `${a?.type}${a?.n} ${b?.type}${b?.n}.${w.pin}`;
  });
  return { ...result, program, block, lines };
};

describe('a stream of Java objects', () => {
  it('keeps references, tables and fields of every kind', () => {
    const inner = made('a.b.Inner', { n: -7, yes: true, words: 'дача', none: null });
    const table = made('java.util.Hashtable', {}, [['key', inner]]);
    const [head, outer] = readJavaStream(javaFile(OPEN, [made('a.Outer', { inner, list: [inner, 'x'], table })]));
    expect(head).toBeInstanceOf(Uint8Array);
    if (!(outer instanceof JavaObject)) throw new Error();
    const found = outer.get('inner') as JavaObject;
    expect(found.name).toBe('Inner');
    expect(Object.fromEntries(found.fields)).toEqual({ n: -7, yes: true, words: 'дача', none: null });
    expect(outer.get('list')).toEqual([found, 'x']);
    expect((outer.get('table') as JavaObject).extra.slice(1)).toEqual(['key', found]);
  });

  it('reads objects that lie very deep in each other', () => {
    let chain: Value = null;
    for (let i = 0; i < 30_000; i++) chain = made('a.Link', { next: chain });
    let [, link] = readJavaStream(javaFile(OPEN, [chain]));
    let depth = 0;
    for (; link instanceof JavaObject; link = link.get('next')) depth++;
    expect(depth).toBe(30_000);
  });
});

describe('a program from LOGO!Soft Comfort', () => {
  it('comes over with its lines, turned inputs, times and comments', () => {
    const { block, lines, report } = opened(readLogo(holding().bytes(), 'Motor', 'en'));
    expect(lines.toSorted()).toEqual([
      'AND2 Q1.1',
      'I1 OR1.1',
      'I2 AND2.2',
      'OR1 AND2.1',
      'Q1 OR1.4',
      'Q1 TON3.Trg',
      'TON3 AND2.3',
    ]);
    expect(block('B2')).toMatchObject({ type: 'AND', not: ['2', '3'], params: { pins: 3 } });
    expect(block('B1')).toMatchObject({ type: 'OR', params: { pins: 4 }, comment: { text: 'holds itself' } });
    expect(block('B3').params).toEqual({ T: 5 });
    expect(report).toEqual({
      blocks: 6,
      wires: 7,
      inputs: 2,
      outputs: 1,
      foreign: [],
      unread: [],
      kept: [],
      opened: [],
      isLadder: false,
      lost: 0,
    });
  });

  it('can be tried out at once on its stand', () => {
    const { circuit } = opened(readLogo(holding().bytes(), 'Motor', 'en'));
    expect(circuit.parts.map((p) => p.name).filter(Boolean)).toEqual(
      expect.arrayContaining(['A1', 'S1 Start (NO)', 'S2', 'H1']),
    );
    expect(findProblems(circuit, (p) => p.name)).toEqual([]);
    const sim = new Simulation(circuit);
    const id = (name: string): string => circuit.parts.find((p) => p.name === name)?.id ?? '';
    const isLit = (): boolean => (sim.states().get(id('H1'))?.on ?? 0) > 0.5;
    const tap = (name: string): void => {
      sim.press(id(name), 'main', true);
      sim.advance(0.3);
      sim.press(id(name), 'main', false);
      sim.advance(0.3);
    };
    sim.advance(0.5);
    expect(isLit()).toBe(false);
    tap('S1 Start (NO)');
    expect(isLit()).toBe(true);
    sim.advance(4);
    expect(isLit()).toBe(true);
    sim.advance(1);
    expect(isLit()).toBe(false);
    tap('S1 Start (NO)');
    tap('S2');
    expect(isLit()).toBe(false);
  });

  it('brings settings of counters, long times, amplifiers and messages', () => {
    const row = (words: string, codes: readonly number[] = []): Made =>
      made('x.MessageLineRTF', { fContents: [...codes, ...[...words].map((c) => c.charCodeAt(0)), 0, 0] });
    const sensor = made('x.Sensor0to10V', {
      fMinInternalValue: 0,
      fMaxInternalValue: 1000,
      fMinMeasuredValue: -50,
      fMaxMeasuredValue: 450,
    });
    const rows = [row('   '), row('  Oil\0low'), row(' min', [21, 13, 0, 0])];
    const bytes = new Program()
      .add('B1', 'CounterBlock', [30, 30], 'R Cnt Dir', { fOn: amount(8), fOff: amount(3), fStartValue: 2 })
      .add('B2', 'OnOffDelayBlock', [130, 30], 'Trg', { fHTimer: time(90_000, 'Minutes'), fLTimer: time(250) })
      .add('B3', 'AnalogTriggerBlock', [230, 30], 'Ax', {
        fOnTrigger: amount(300),
        fOffTrigger: amount(-200),
        fMeasurement: made('x.Measurement', { fSensor: sensor }),
      })
      .add('B4', 'MessageBlock', [330, 30], 'En', {
        fMessageRTFs: [made('x.MessageText', { fMessageLineRTF: rows })],
        fReceipt: true,
        fRemanence: made('x.Remanence', { fRemanence: true }),
      })
      .bytes();
    const { block, report } = opened(readLogo(bytes, 'x', 'en'));
    expect(block('B1').params).toEqual({ on: 8, off: 3, start: 2 });
    expect(block('B2')).toMatchObject({ params: { TH: 90, TL: 0.25 }, units: { TH: 'min' } });
    expect(block('B3').params).toEqual({ on: 300, off: -200, A: 0.5, B: -50 });
    expect(block('B4')).toMatchObject({ text: 'Oil low\n[B4] min', params: { ack: 1 } });
    expect(report.kept).toEqual(['B4, TEXT']);
  });

  it('brings the times of a weekly timer, arithmetic, a PI controller and the network', () => {
    const mode = (days: readonly number[]): Made => made('x.ModeUniversal', { fDays: days });
    const hour = (h: number, isNone = false): Made => made('x.ClockHours', { fTime: h * 3_600_000, fInactive: isNone });
    const cam = (days: readonly number[], on: Made, off: Made): Made =>
      made('x.CamParameter', { fAvailableModes: [mode([2]), mode(days)], fCurrentMode: 1, fOnTime: on, fOffTime: off });
    const whole = (n: number): Made => made('x.IntValueProperties', { currentValue: n });
    const p = new Program()
      .add('B1', 'ClockBlock', [30, 30], '', [
        cam([2, 3, 4, 5, 6], hour(7.5), hour(16.75)),
        cam([1, 7], hour(9), hour(0, true)),
        cam([], hour(0, true), hour(0, true)),
      ])
      .add('B2', 'AnalogMathsBlock', [130, 30], 'En<B1', {
        fP1: amount(4),
        fP2: amount(5),
        fP3: amount(6),
        fP4: amount(7),
        operator: [1, 2, 3],
        opPRI: [1, 3, 2],
        enOutputOptionID: 0,
      })
      .add('B3', 'PIDBlock', [230, 30], 'A/M<B1 R', {
        fSetpoint: amount(700),
        fManualOutput: amount(90),
        fLoopGain: whole(3),
        fIntegralTimer: time(120_000, 'Minutes'),
        fDirection: 45,
        fMeasurement: made('x.Measurement', {
          fSensor: made('x.Sensor0to10V', {
            fMinInternalValue: 0,
            fMaxInternalValue: 1000,
            fMinMeasuredValue: 0,
            fMaxMeasuredValue: 1000,
          }),
        }),
      })
      .add('B4', 'YearClockBlock', [30, 130], '', {
        fStartYear: 2025,
        fEndYear: 2030,
        fYearly: true,
        fOnTime: made('x.Months', { fTime: 5 * 256 + 20 }),
        fOffTime: made('x.Months', { fTime: 9 * 256 + 3 }),
      })
      .add('N3', 'NetworkNodeBlock', [30, 230], '')
      .add('N5', 'SOutputBlock', [330, 230], '1<N3');
    const { block, program, report } = opened(readLogo(p.bytes(), 'x', 'en'));
    expect(block('B1').params).toEqual({
      days1: 31,
      from1: 450,
      to1: 1005,
      days2: 96,
      from2: 540,
      to2: -1,
      days3: 0,
      from3: -1,
      to3: -1,
      pulse: 0,
    });
    expect(block('B2').params).toEqual({ V1: 4, V2: 5, V3: 6, V4: 7, op1: 1, op2: 2, op3: 3, order: 3, hold: 0 });
    expect(block('B3').params).toMatchObject({ SP: 700, Mq: 90, KC: 3, TI: 120, way: 1, A: 1, B: 0 });
    expect(block('B4').params).toMatchObject({ from: 520, to: 903, every: 0, year1: 2025, year2: 2030 });
    expect(program.blocks.filter((b) => b.type.startsWith('N')).map(nameOfBlock)).toEqual(['NI3', 'NQ5']);
    expect(report.unread).toEqual([]);
  });

  it('opens own blocks of the user: the blocks inside them work in the program', () => {
    const { lines, block, circuit, report, program } = opened(readLogo(ownBlock(), 'x', 'en'));
    expect(report).toMatchObject({ opened: ['B1, Slow'], lost: 0, foreign: [], unread: [] });
    expect(lines.toSorted()).toEqual(['AND4 Q1.1', 'I1 NOT2.1', 'LO0 AND4.2', 'NOT2 TON3.Trg', 'TON3 AND4.1']);
    expect(block('B4').not).toEqual(['2']);
    expect(program.blocks.map((b) => b.comment?.text).filter(Boolean)).toEqual(['UDF B1, Slow']);
    const sim = new Simulation(circuit);
    const lamp = circuit.parts.find((p) => p.name === 'H1')?.id ?? '';
    sim.advance(1.5);
    expect(sim.states().get(lamp)?.on ?? 0).toBeLessThan(0.5);
    sim.advance(1);
    expect(sim.states().get(lamp)?.on ?? 0).toBeGreaterThan(0.5);
  });

  it('makes blocks out of a ladder diagram', () => {
    const { lines, program, circuit, report } = opened(readLogo(ladder(), 'x', 'en'));
    expect(report).toMatchObject({ isLadder: true, lost: 0, inputs: 2, outputs: 2 });
    expect(lines.toSorted()).toEqual([
      'AND3 Q1.1',
      'I1 OR2.1',
      'I2 AND3.2',
      'OR2 AND3.1',
      'Q1 OR2.2',
      'Q1 TON1.Trg',
      'TON1 Q2.1',
    ]);
    expect(program.blocks.find((b) => b.type === 'TON')).toMatchObject({ n: 1, params: { T: 2 } });
    const sim = new Simulation(circuit);
    const id = (name: string): string => circuit.parts.find((p) => p.name === name)?.id ?? '';
    const lit = (): string => ['H1', 'H2'].map((h) => Number((sim.states().get(id(h))?.on ?? 0) > 0.5)).join('');
    const tap = (name: string): void => {
      sim.toggle(id(name), 'main');
      sim.advance(0.3);
      sim.toggle(id(name), 'main');
      sim.advance(0.3);
    };
    sim.advance(0.3);
    expect(lit()).toBe('01');
    tap('S1');
    expect(lit()).toBe('11');
    sim.advance(2);
    expect(lit()).toBe('10');
    tap('S2');
    expect(lit()).toBe('01');
  });

  it('shows the ladder diagram as it was, with the current that flows through it', () => {
    const { program } = opened(readLogo(ladder(), 'x', 'en'));
    const diagram = ladderOf(program);
    if (!diagram) throw new Error('no diagram');
    expect(diagram.elements.map((e) => `${e.kind}${e.not ? '!' : ''} ${e.name}`)).toEqual([
      'contact I1',
      'contact Q1',
      'contact! I2',
      'coil Q1',
      'contact Q1',
      'box T1',
      'contact T1',
      'coil! Q2',
    ]);
    const flows = (on: readonly string[]): string => {
      const names = new Map(program.blocks.map((b) => [b.id, nameOfBlock(b)]));
      const { into } = powered(diagram, (id) => on.includes(names.get(id) ?? ''), true);
      return diagram.elements
        .filter((e) => into.has(e.id) && e.kind !== 'contact')
        .map((e) => e.name)
        .join();
    };
    expect([flows([]), flows(['I1']), flows(['I1', 'I2']), flows(['Q1', 'B1'])]).toEqual(['', 'Q1', '', 'Q1,T1,Q2']);
    // the diagram is true only as long as the blocks are the same
    expect(ladderOf({ ...program, wires: program.wires.slice(1) })).toBeUndefined();
    expect(ladderOf({ ...program, blocks: program.blocks.map((b) => ({ ...b, params: {} })) })).toBeDefined();
  });

  it('puts changed settings back into the file, everything else stays byte for byte', () => {
    for (const bytes of [signals().bytes(), holding().bytes(), ladder(), ownBlock()])
      expect(writeJavaStream(readJavaStream(bytes))).toEqual(bytes);
    const bytes = signals().bytes();
    const { program } = opened(readLogo(bytes, 'x', 'en'));
    const change = (type: string, params: object) => (b: LogicBlock) =>
      b.type === type ? { ...b, params: { ...b.params, ...params } } : b;
    expect(writeLogo(bytes, program, PARTS)).toMatchObject({ bytes, written: [], missed: [], drawn: [] });
    const now = {
      ...program,
      blocks: program.blocks
        .map(change('TRIG', { on: 640, A: 2 }))
        .map(change('WEEK', { from1: 455, days1: 33, pulse: 1 })),
    };
    const saved = writeLogo(bytes, now, PARTS);
    if (!saved) throw new Error('not saved');
    expect(saved.written.map((c) => `${c.block}.${c.param} ${c.from}>${c.to}`)).toEqual([
      'B1.on 600>640',
      'B1.A 1>2',
      'B2.days1 31>33',
      'B2.from1 480>455',
    ]);
    expect(saved.missed.map((c) => `${c.block}.${c.param}`)).toEqual(['B2.pulse']);
    const again = opened(readLogo(saved.bytes, 'x', 'en'));
    expect(again.block('B1').params).toMatchObject({ on: 640, off: 500, A: 2 });
    expect(again.block('B2').params).toMatchObject({ days1: 33, from1: 455, to1: 960 });
    expect([
      timeWords(5000, 'HighResolutionSeconds'),
      timeWords(150_000, 'Minutes'),
      timeWords(120_000, 'HighResolutionSeconds'),
    ]).toEqual(['05:00s', '02:30m', undefined]);
  });

  it('draws new blocks and lines into a file, and takes others away', () => {
    const made = (p: LogicProgram, original?: Uint8Array) => {
      const saved = writeLogo(original, p, PARTS);
      if (!saved) throw new Error('not saved');
      return { saved, again: opened(readLogo(saved.bytes, 'x', 'en')) };
    };
    const at = { x: 20, y: 20 };
    const first: LogicProgram = {
      sheet: opened(readLogo(ladder(), 'x', 'en')).program.sheet,
      blocks: [
        { ...at, id: 'a', type: 'I', n: 1 },
        { ...at, id: 'b', type: 'I', n: 2, y: 60, comment: { text: 'Stop' } },
        { ...at, id: 'c', type: 'AND', n: 1, x: 60, not: ['2'] },
        { ...at, id: 'd', type: 'Q', n: 1, x: 100 },
      ],
      wires: [
        { id: '1', from: 'a', to: 'c', pin: '1' },
        { id: '2', from: 'b', to: 'c', pin: '2' },
        { id: '3', from: 'c', to: 'd', pin: '1' },
      ],
    };
    // a program that was drawn here
    const one = made(first);
    expect(one.saved).toMatchObject({ isNew: true, drawn: [], missed: [] });
    expect(one.again.lines.toSorted()).toEqual(['AND1 Q1.1', 'I1 AND1.1', 'I2 AND1.2']);
    expect(one.again.block('B1').not).toEqual(['2']);
    expect(one.again.block('I2').comment?.text).toBe('Stop');
    // a timer comes between the two, and the second button goes
    const { program } = one.again;
    const id = (name: string): string => one.again.block(name).id;
    const two = made(
      {
        ...program,
        blocks: [
          ...program.blocks.filter((b) => b.id !== id('I2')).map((b) => (b.not ? { ...b, not: [] } : b)),
          { ...at, id: 'new', type: 'TON', n: 2, x: 80, y: 40, note: 'Pump', params: { T: 90 }, units: { T: 'min' } },
        ],
        wires: [
          ...program.wires.filter((w) => w.from === id('I1')),
          { id: 'x', from: id('B1'), to: 'new', pin: 'Trg' },
          { id: 'y', from: 'new', to: id('Q1'), pin: '1' },
        ],
      },
      one.saved.bytes,
    );
    expect(two.saved).toMatchObject({ isNew: false, added: ['B2'], removed: ['I2'], drawn: [], missed: [] });
    expect(two.again.lines.toSorted()).toEqual(['AND1 TON2.Trg', 'I1 AND1.1', 'TON2 Q1.1']);
    expect(two.again.block('B2')).toMatchObject({ note: 'Pump', params: { T: 90 }, units: { T: 'min' } });
    // an output far away is joined by two arrows, and the line is the same
    const far = { ...at, id: 'far', type: 'Q', n: 2, x: 800, y: 900 } as const;
    const wire = { id: 'z', from: two.again.block('B2').id, to: 'far', pin: '1' };
    const three = made(
      { ...two.again.program, blocks: [...two.again.program.blocks, far], wires: [...two.again.program.wires, wire] },
      two.saved.bytes,
    );
    expect(three.saved).toMatchObject({ isNew: false, added: ['Q2'], drawn: [] });
    expect(three.again.lines).toContain('TON2 Q2.1');
    const names = readJavaStream(three.saved.bytes).flatMap((o) => (o instanceof JavaObject ? [o.name] : []));
    expect(names.filter((n) => /CutConnect/.test(n)).toSorted()).toEqual([
      'InputCutConnectFigure',
      'OutputCutConnectFigure',
    ]);
    // the same program again changes nothing
    expect(made(two.again.program, two.saved.bytes).saved.bytes).toEqual(two.saved.bytes);
  });

  it('writes and reads the hours counter and the threshold switch', () => {
    const at = { x: 20, y: 20 };
    const { sheet } = opened(readLogo(ladder(), 'x', 'en')).program;
    const blocks: LogicProgram['blocks'] = [
      { ...at, id: 'a', type: 'HOURS', n: 1, params: { T: 1500 * 3600 + 30 * 60, way: 0 }, units: { T: 'h' } },
      { ...at, id: 'b', type: 'FREQ', n: 2, y: 90, params: { on: 12, off: 4, T: 2 } },
    ];
    const saved = writeLogo(undefined, { sheet, blocks, wires: [] }, PARTS);
    expect(saved).toMatchObject({ missed: [], drawn: [] });
    const again = opened(readLogo(saved?.bytes ?? new Uint8Array(), 'x', 'en'));
    expect(again.block('B1').params).toEqual({ T: 1500 * 3600 + 30 * 60, way: 0 });
    expect(again.block('B2').params).toEqual({ on: 12, off: 4, T: 2 });
  });

  it('says what it does not count, and leaves the output to the hand', () => {
    const bytes = new Program()
      .add('B1', 'DataLogBlock', [30, 30], '')
      .add('B2', 'SomethingNewBlock', [30, 130], 'En<B1')
      .add('B3', 'PIDBlock', [30, 230], 'A/M<B2 R')
      .add('Q1', 'OutputBlock', [200, 30], '1<B1')
      .bytes();
    const { block, circuit, report, lines } = opened(readLogo(bytes, 'x', 'en'));
    expect(report.foreign).toEqual(['B1, Data log', 'B2, SomethingNewBlock']);
    expect(report.unread).toEqual(['B3, PI']);
    expect(lines).toContain('OTHER2 PI3.AM');
    const sim = new Simulation(circuit);
    const module = circuit.parts.find((p) => p.program)?.id ?? '';
    const lamp = circuit.parts.find((p) => p.name === 'H1')?.id ?? '';
    sim.advance(0.3);
    expect(sim.states().get(lamp)?.on ?? 0).toBeLessThan(0.5);
    sim.toggle(logicKey(module, block('B1')), 'main');
    sim.advance(0.5);
    expect(sim.states().get(lamp)?.on ?? 0).toBeGreaterThan(0.5);
  });

  it('puts the blocks where they were, without one lying on another or a line through them', () => {
    const p = new Program().add('I1', 'InputBlock', [10, 10], '');
    // closer together than our blocks can stand
    for (let i = 1; i <= 24; i++)
      p.add(
        `B${i}`,
        'AndBlock',
        [60 + ((i - 1) % 6) * 34, 10 + Math.floor((i - 1) / 6) * 44],
        `1<${i === 1 ? 'I1' : `B${i - 1}`} 4<I1`,
      );
    const { program } = opened(readLogo(p.bytes(), 'x', 'en'));
    const boxes = program.blocks.map(blockBox);
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0).toBe(true);
    const ways = routeProgram(program);
    const hits = program.wires.flatMap((w) =>
      segmentsOf(ways.get(w.id) ?? []).filter((s) => boxes.some((b) => crossesBox(s, b))),
    );
    expect(hits).toEqual([]);
    for (const b of program.blocks) {
      expect(b.x % 5).toBe(0);
      expect(outPlace(b)?.x).toBeLessThan(program.sheet.widthMm);
      expect(blockBox(b).y1).toBeLessThan(program.sheet.heightMm);
    }
  });

  it('is saved and opened again without a loss', () => {
    const { circuit } = opened(readLogo(holding().bytes(), 'Motor', 'et'));
    const again = readText(writeCircuit(circuit));
    expect(again.ok && again.circuits[0]).toEqual(circuit);
  });

  it('tells why a file cannot be opened', () => {
    const problem = (bytes: Uint8Array): string => {
      const result = readLogo(bytes, 'x', 'en');
      return result.ok ? 'ok' : result.problem;
    };
    const good = holding().bytes();
    expect(
      problem(
        javaFile(
          Array.from({ length: 0x71 }, () => 9),
          [],
        ),
      ),
    ).toBe('locked');
    expect(problem(new Program().bytes())).toBe('empty');
    expect(problem(new TextEncoder().encode('hello'))).toBe('broken');
    for (let n = 24; n < good.length; n += 97) expect(problem(good.slice(0, n))).toBe('broken');
  });
});
