import { describe, expect, it } from 'vitest';
import { selectivityOf } from '../../src/circuit/protection.ts';
import { findProblems } from '../../src/simulation/problems.ts';
import type { EventKind } from '../../src/simulation/types.ts';
import { build as make } from './build.ts';

type Fields = Readonly<Record<string, Readonly<Record<string, number>>>>;
type Names = Readonly<Record<string, string>>;

const build = (parts: Names, lines: readonly string[], fields: Fields = {}, names: Names = {}) => {
  const c = make(
    parts,
    lines,
    (s, ids) => {
      for (const p of s.parts) {
        const key = Object.keys(ids).find((k) => ids[k] === p.id) ?? '';
        Object.assign(p.fields, fields[key]);
        if (names[key]) p.name = names[key];
      }
    },
    'electric',
  );
  return {
    ...c,
    amps: (key: string, port: string): number => {
      const line = c.circuit.lines.find((l) =>
        [l.a, l.b].some((e) => 'part' in e && e.part === c.ids[key] && e.port === port),
      );
      return c.sim.frame().lines.get(line?.id ?? '')?.flow ?? Number.NaN;
    },
    rpm: (key: string): number => c.state(key).value?.amount ?? Number.NaN,
    /** Seconds until something happens, or undefined */
    until: (kind: EventKind, limitS: number): number | undefined => {
      for (let t = 0; t < limitS; t += 0.05) {
        c.sim.advance(0.05);
        const found = c.sim.frame().events.find((e) => e.kind === kind);
        if (found) return found.timeS;
      }
      return undefined;
    },
    kinds: (): string[] => c.sim.frame().events.map((e) => e.kind),
  };
};

const NET = 'el.mains-three-phase';
const MOTOR = 'el.motor-three-phase';
const LAMP = 'el.lamp-mains';
const HEATER = 'el.heater-single-phase';
const FAULT = 'el.fault-to-case';

describe('mains 230/400 V', () => {
  it('has 230 V between a phase and N and 400 V between two phases', () => {
    const c = build({ X: NET, A: 'el.voltmeter', B: 'el.voltmeter', P: LAMP }, [
      'X.L1 A.1',
      'X.N A.2',
      'X.L1 B.1',
      'X.L2 B.2',
      'X.L1 P.L',
      'X.N P.N',
    ]);
    c.sim.advance(0.1);
    expect(c.state('A').value).toMatchObject({ unit: 'V', ac: true });
    expect(c.state('A').value?.amount).toBeCloseTo(230, 0);
    expect(c.state('B').value?.amount).toBeCloseTo(398.4, 0);
    expect(c.state('P').on).toBeGreaterThan(0.98);
    expect(c.amps('P', 'L')).toBeCloseTo(60 / 230, 2);
  });

  it('gives the current of a load from its power, and a third of it for every phase', () => {
    const c = build(
      { X: NET, E: HEATER, F: 'el.heater-three-phase' },
      ['X.L1 E.L', 'X.N E.N', 'X.L1 F.U', 'X.L2 F.V', 'X.L3 F.W'],
      { E: { powerW: 2300 }, F: { powerW: 6000 } },
    );
    c.sim.advance(0.1);
    expect(c.amps('E', 'L')).toBeCloseTo(10, 0);
    // 6000 W / (√3 · 400 V) = 8,7 A
    expect(c.amps('F', 'V')).toBeCloseTo(8.66, 0);
  });
});

describe('circuit breaker', () => {
  const loaded = (powerW: number, breakerA: number, curve = 10) =>
    build({ X: NET, Q: 'el.breaker-1-pole', E: HEATER }, ['X.L1 Q.1', 'Q.2 E.L', 'E.N X.N'], {
      Q: { breakerA, curve },
      E: { powerW },
    });

  it('holds its rated current and 1,13 of it for an hour', () => {
    // 1,13 · 16 A
    const c = loaded(230 * 16 * 1.13, 16);
    expect(c.until('tripOverload', 3600)).toBeUndefined();
  }, 60_000);

  it('trips at 1,45 of the rated current within an hour and at 2,55 between 1 and 60 seconds', () => {
    const slow = loaded(230 * 10 * 1.48, 10).until('tripOverload', 3600);
    expect(slow).toBeGreaterThan(20);
    const quick = loaded(230 * 10 * 2.6, 10).until('tripOverload', 100);
    expect(quick).toBeGreaterThan(1);
    expect(quick).toBeLessThan(60);
  });

  it('trips at once inside the band of its curve: A 2–3, B 3–5, C 5–10, D 10–20', () => {
    for (const [curve, low, high] of [
      [3, 2, 3],
      [5, 3, 5],
      [10, 5, 10],
      [20, 10, 20],
    ] as const) {
      const holds = loaded(230 * 6 * low * 1.0, 6, curve);
      holds.sim.advance(0.1);
      expect(holds.kinds(), `curve ${curve}`).toEqual([]);
      const trips = loaded(230 * 6 * high * 1.15, 6, curve);
      trips.sim.advance(0.1);
      expect(trips.kinds(), `curve ${curve}`).toEqual(['tripShort']);
    }
  });

  it('switches a short circuit off before the simulation stops, a click switches it on again', () => {
    const c = build({ X: NET, Q: 'el.breaker-3-pole', S: 'el.main-switch-1-pole' }, [
      'X.L1 Q.1',
      'X.L2 Q.3',
      'X.L3 Q.5',
      'Q.2 S.1',
      'S.2 Q.4',
    ]);
    c.sim.advance(1);
    expect(c.kinds()).toEqual([]);
    c.sim.toggle(c.ids.S ?? '', 'main');
    c.sim.advance(1);
    expect(c.kinds()).toEqual(['tripShort']);
    expect(c.sim.short).toBeUndefined();
    expect(c.state('Q').on).toBe(0);
    c.sim.toggle(c.ids.S ?? '', 'main');
    c.sim.toggle(c.ids.Q ?? '', 'main');
    c.sim.advance(1);
    expect(c.state('Q').on).toBe(1);
  });

  it('is missed when it is not there: the simulation stops', () => {
    const c = build({ X: NET, S: 'el.main-switch-1-pole' }, ['X.L1 S.1', 'S.2 X.N']);
    expect(c.sim.short).toBeUndefined();
    c.sim.toggle(c.ids.S ?? '', 'main');
    c.sim.advance(1);
    expect(c.sim.short).toBe('mains');
  });
});

describe('selectivity', () => {
  /** Two breakers one after another, a heater, and a switch that makes a short circuit behind a long wire */
  const two = (upper: Record<string, number>, lower: Record<string, number>, powerW = 1000) =>
    build(
      { X: NET, A: 'el.breaker-1-pole', S: 'el.main-switch-1-pole', B: 'el.breaker-1-pole', E: HEATER },
      ['X.L1 A.1', 'A.2 S.1', 'S.2 B.1', 'B.2 E.L', 'E.N X.N'],
      { A: upper, B: lower, E: { powerW } },
    );

  it('finds the breaker above through a switch and says up to which current only the lower one opens', () => {
    const c = two({ breakerA: 32, curve: 10 }, { breakerA: 16, curve: 5 });
    const lower = c.circuit.parts.find((p) => p.id === c.ids.B);
    expect(lower && selectivityOf(c.circuit, lower).map((s) => [s.upper.id, s.upToA])).toEqual([[c.ids.A, 160]]);
    expect(findProblems(c.circuit, (p) => p.name).map((p) => p.kind)).not.toContain('notSelective');
    const equal = two({ breakerA: 16, curve: 10 }, { breakerA: 16, curve: 5 });
    expect(findProblems(equal.circuit, (p) => p.name).map((p) => p.kind)).toContain('notSelective');
  });

  it('opens only the lower one below that current, and both in a hard short circuit', () => {
    const trips = (powerW: number): string[] => {
      const c = two({ breakerA: 32, curve: 10 }, { breakerA: 16, curve: 5 }, powerW);
      c.sim.toggle(c.ids.S ?? '', 'main');
      c.sim.advance(0.2);
      return c.sim
        .frame()
        .events.map((e) => (e.part === c.ids.A ? 'A' : 'B'))
        .sort();
    };
    expect(trips(230 * 150)).toEqual(['B']);
    expect(trips(230 * 700)).toEqual(['A', 'B']);
  });

  it('a residual current device of type S waits for the one below it', () => {
    const c = build(
      { X: NET, A: 'el.rcd-2-pole', B: 'el.rcd-2-pole', E: HEATER, R: FAULT },
      ['X.L1 A.1', 'X.N A.3', 'A.2 B.1', 'A.4 B.3', 'B.2 E.L', 'B.4 E.N', 'B.2 R.1', 'R.2 X.PE'],
      { A: { leakMA: 100, leakDelay: 1 }, B: { leakMA: 30 }, R: { faultOhm: 230 / 0.4 } },
    );
    c.sim.toggle(c.ids.R ?? '', 'main');
    c.sim.advance(1);
    expect(c.sim.frame().events.map((e) => e.part)).toEqual([c.ids.B]);
  });
});

describe('fuse', () => {
  it('melts in a short circuit and holds its rated current', () => {
    const c = build(
      { X: NET, F: 'el.fuse-1-pole', E: HEATER, S: 'el.main-switch-1-pole' },
      ['X.L1 F.1', 'F.2 E.L', 'E.N X.N', 'F.2 S.1', 'S.2 X.N'],
      { F: { breakerA: 16 }, E: { powerW: 230 * 16 } },
    );
    expect(c.until('fuseBlown', 300)).toBeUndefined();
    c.sim.toggle(c.ids.S ?? '', 'main');
    c.sim.advance(0.2);
    expect(c.kinds()).toEqual(['fuseBlown']);
    expect(c.amps('E', 'N')).toBeLessThan(0.001);
  });
});

describe('residual current device', () => {
  const leaking = (faultOhm: number) => {
    const c = build(
      { X: NET, F: 'el.rcd-2-pole', E: HEATER, R: FAULT },
      ['X.L1 F.1', 'X.N F.3', 'F.2 E.L', 'F.4 E.N', 'F.2 R.1', 'R.2 X.PE', 'E.PE X.PE'],
      { R: { faultOhm } },
    );
    c.sim.advance(1);
    expect(c.kinds()).toEqual([]);
    c.sim.toggle(c.ids.R ?? '', 'main');
    return c;
  };

  it('does not see an ordinary load, holds a half of 30 mA and trips at 30 mA within 0,3 s', () => {
    const half = leaking(230 / 0.0148);
    half.sim.advance(5);
    expect(half.kinds()).toEqual([]);
    const whole = leaking(230 / 0.0305);
    whole.sim.advance(0.3);
    expect(whole.kinds()).toEqual(['tripLeak']);
    expect(whole.state('F').on).toBeLessThan(1);
  });

  it('trips within 0,04 s at five times the residual current', () => {
    const c = leaking(230 / 0.155);
    c.sim.advance(0.04);
    expect(c.kinds()).toEqual(['tripLeak']);
  });

  it('is tested with its button only when it has voltage', () => {
    const c = build({ X: NET, F: 'el.rcd-4-pole', G: 'el.rcd-4-pole', E: HEATER }, [
      'X.L1 F.1',
      'X.L2 F.3',
      'X.L3 F.5',
      'X.N F.7',
      'F.2 E.L',
      'F.8 E.N',
    ]);
    for (const key of ['F', 'G']) c.press(key, true, 'right');
    c.sim.advance(0.1);
    expect(c.sim.frame().events.map((e) => e.part)).toEqual([c.ids.F]);
  });

  it('warns when the case is live and PE is missing: nothing trips then', () => {
    const c = build({ X: NET, F: 'el.rcd-2-pole', E: HEATER, R: FAULT }, [
      'X.L1 F.1',
      'X.N F.3',
      'F.2 E.L',
      'F.4 E.N',
      'F.2 R.1',
      'R.2 E.PE',
    ]);
    expect(findProblems(c.circuit, (p) => p.name).map((p) => p.kind)).not.toContain('noPlus');
    c.sim.toggle(c.ids.R ?? '', 'main');
    c.sim.advance(1);
    expect(c.kinds()).toEqual(['caseLive']);
    expect(c.sim.frame().events[0]?.amount).toBeGreaterThan(220);
  });
});

const PHASES = ['X.L1 M.U', 'X.L2 M.V', 'X.L3 M.W'];

describe('three-phase motor', () => {
  it('takes its rated current at full load and turns a little slower than the field', () => {
    const c = build({ X: NET, M: MOTOR }, PHASES, { M: { loadPct: 100, motorA: 3.4 } });
    c.sim.advance(3);
    expect(c.amps('M', 'U')).toBeCloseTo(3.4, 1);
    expect(c.rpm('M')).toBeGreaterThan(1380);
    expect(c.rpm('M')).toBeLessThan(1480);
  });

  it('starts with five to seven times the rated current', () => {
    const c = build({ X: NET, M: MOTOR }, PHASES, { M: { loadPct: 50, motorA: 3.4 } });
    c.sim.advance(0.02);
    const share = c.amps('M', 'V') / 3.4;
    expect(share).toBeGreaterThan(5);
    expect(share).toBeLessThan(7);
  });

  it('turns the other way when two phases change places', () => {
    const turns = (lines: string[]): number => {
      const c = build({ X: NET, M: MOTOR }, lines);
      c.sim.advance(2);
      return c.state('M').turn ?? 0;
    };
    expect(turns(PHASES)).toBeGreaterThan(300);
    expect(turns(['X.L2 M.U', 'X.L1 M.V', 'X.L3 M.W'])).toBeLessThan(-300);
  });

  it('does not start with two phases, and burns without protection', () => {
    const c = build({ X: NET, M: MOTOR }, PHASES.slice(0, 2));
    c.sim.advance(2);
    expect(c.rpm('M')).toBe(0);
    expect(c.until('motorBurnt', 120)).toBeGreaterThan(5);
  });

  it('goes on with two phases when it already turns, with more current', () => {
    const c = build({ X: NET, S: 'el.main-switch-1-pole', M: MOTOR }, ['X.L1 S.1', 'S.2 M.U', 'X.L2 M.V', 'X.L3 M.W'], {
      M: { loadPct: 40 },
    });
    c.sim.toggle(c.ids.S ?? '', 'main');
    c.sim.advance(3);
    const before = c.amps('M', 'V');
    c.sim.toggle(c.ids.S ?? '', 'main');
    c.sim.advance(2);
    expect(c.rpm('M')).toBeGreaterThan(1300);
    expect(c.amps('M', 'V')).toBeGreaterThan(before * 1.3);
  });

  it('is saved by the thermal relay when it is overloaded or stands still', () => {
    const motor = (loadPct: number) =>
      build(
        {
          X: NET,
          K: 'el.main-contacts-3-pole',
          R: 'el.overload-relay',
          M: MOTOR,
          C: 'el.contactor-coil',
          B: 'el.overload-contact-break',
          P: 'el.electrical-connection-plus24-v',
          Z: 'el.electrical-connection-0-v',
        },
        [
          'X.L1 K.1',
          'X.L2 K.3',
          'X.L3 K.5',
          'K.2 R.1',
          'K.4 R.3',
          'K.6 R.5',
          'R.2 M.U',
          'R.4 M.V',
          'R.6 M.W',
          'P.1 B.95',
          'B.96 C.A1',
          'C.A2 Z.1',
        ],
        { M: { loadPct, motorA: 3.4 }, R: { setA: 3.4 } },
        { K: 'KM1', C: 'KM1', R: 'FR1', B: 'FR1' },
      );
    const normal = motor(100);
    expect(normal.until('tripOverload', 600)).toBeUndefined();
    expect(normal.rpm('M')).toBeGreaterThan(1380);
    // class 10: a motor that cannot start is switched off after 4 to 10 seconds of 7,2 times the current
    const stuck = motor(300);
    const time = stuck.until('tripOverload', 60);
    expect(time).toBeGreaterThan(4);
    expect(time).toBeLessThan(20);
    stuck.sim.advance(0.5);
    expect(stuck.state('C').on).toBe(0);
    expect(stuck.amps('M', 'U')).toBeLessThan(0.001);
    expect(stuck.kinds()).toEqual(['tripOverload']);
  }, 60_000);

  it('takes a third of the current in star, and starts more weakly', () => {
    const six = (ends: string[]) =>
      build({ X: NET, M: 'el.motor-three-phase-6-leads' }, ['X.L1 M.U1', 'X.L2 M.V1', 'X.L3 M.W1', ...ends], {
        M: { motorA: 8.5, loadPct: 100 },
      });
    const star = six(['M.W2 M.U2', 'M.U2 M.V2']);
    const delta = six(['M.U1 M.W2', 'M.V1 M.U2', 'M.W1 M.V2']);
    for (const c of [star, delta]) c.sim.advance(0.02);
    expect(delta.amps('M', 'U1')).toBeGreaterThan(0);
    const line = (c: ReturnType<typeof six>): number => {
      const [re, im] = [0, 0];
      return (
        c.sim.frame().lines.get(c.circuit.lines.find((l) => 'part' in l.a && l.a.port === 'L2')?.id ?? '')?.flow ??
        re + im
      );
    };
    expect(line(star) / line(delta)).toBeCloseTo(1 / 3, 1);
    for (const c of [star, delta]) c.sim.advance(3);
    expect(star.rpm('M')).toBe(0);
    expect(delta.rpm('M')).toBeGreaterThan(1380);
  });
});

describe('supply of the control circuit', () => {
  it('turns 230 V into 24 V and feeds a relay', () => {
    const c = build({ X: NET, G: 'el.power-supply-24-v', K: 'el.relay', V: 'el.voltmeter' }, [
      'X.L1 G.L',
      'X.N G.N',
      'G.+ K.A1',
      'K.A2 G.-',
      'V.1 G.+',
      'V.2 G.-',
    ]);
    c.sim.advance(0.2);
    expect(c.state('K').on).toBe(1);
    expect(c.state('V').value).toMatchObject({ unit: 'V', ac: false });
    expect(c.state('V').value?.amount).toBeCloseTo(24, 0);
  });

  it('switches off when its output is shorted, the simulation goes on', () => {
    const c = build({ X: NET, G: 'el.power-supply-24-v', S: 'el.detent-switch-make' }, [
      'X.L1 G.L',
      'X.N G.N',
      'G.+ S.3',
      'S.4 G.-',
    ]);
    c.sim.toggle(c.ids.S ?? '', 'main');
    c.sim.advance(2);
    expect(c.sim.short).toBeUndefined();
    expect(c.kinds()).toContain('supplyOverload');
  });

  it('has a transformer: 400 V becomes 230 V', () => {
    const c = build(
      { X: NET, T: 'el.control-transformer', C: 'el.contactor-coil' },
      ['X.L1 T.1', 'X.L2 T.2', 'T.3 C.A1', 'T.4 C.A2'],
      { C: { coilV: 230 } },
    );
    c.sim.advance(0.2);
    expect(c.state('C').on).toBe(1);
  });

  it('burns a coil for 24 V that gets 230 V, a coil for 230 V works', () => {
    const c = build({ X: NET, K: 'el.relay', L: 'el.relay' }, ['X.L1 K.A1', 'X.N K.A2', 'X.L1 L.A1', 'X.N L.A2'], {
      L: { coilV: 230 },
    });
    c.sim.advance(2);
    expect(c.kinds()).toEqual(['burnt']);
    expect(c.state('K').on).toBe(0);
    expect(c.state('L').on).toBe(1);
  });

  it('knows whether all phases are there and in the right order', () => {
    const good = (lines: string[]): boolean => {
      const c = build({ X: NET, K: 'el.phase-monitor-relay' }, lines);
      c.sim.advance(1);
      return c.state('K').on === 1;
    };
    expect(good(['X.L1 K.L1', 'X.L2 K.L2', 'X.L3 K.L3'])).toBe(true);
    expect(good(['X.L2 K.L1', 'X.L1 K.L2', 'X.L3 K.L3'])).toBe(false);
    expect(good(['X.L1 K.L1', 'X.L2 K.L2'])).toBe(false);
  });
});
