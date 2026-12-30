import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { type BlockInput, type BlockType, blockDef, type ParamId } from '../../src/blocks/index.ts';
import { sunTimes } from '../../src/blocks/timers/astro.ts';
import { clockText, dateText, daysText } from '../../src/blocks/words.ts';
import { MODULE } from '../../src/catalog/module.ts';
import { emptyProgram, paramOf } from '../../src/circuit/logic.ts';
import { settingsLines } from '../../src/circuit/logicText.ts';
import type { LogicBlock } from '../../src/circuit/types.ts';
import { nextSwitch, wallClock } from '../../src/simulation/clock.ts';
import { clockBlocksOf, handLevels, logicKey } from '../../src/simulation/logic.ts';
import { Simulation } from '../../src/simulation/simulation.ts';
import { build } from './build.ts';

type Params = Partial<Record<ParamId, number>>;
const block = (id: string, type: BlockType, n = 1, params: Params = {}): LogicBlock => ({
  id,
  type,
  x: 0,
  y: 0,
  n,
  params,
});
const at = (text: string): number => Date.parse(`${text}Z`);

/** The states of a clock block at some moments, one after another */
const states = (type: 'WEEK' | 'YEAR' | 'ASTRO', params: Params, moments: readonly string[]): string => {
  const b = block('b', type, 1, params);
  const work = blockDef(type).work?.();
  return moments
    .map((m) => Number(work?.step({ param: (id: ParamId) => paramOf(b, id), clockMs: at(m) } as BlockInput)))
    .join('');
};

describe('blocks with a clock', () => {
  it('switches by days of the week, the last switching counts', () => {
    // 2026-12-28 is a Monday
    const day = ['2026-12-28T07:59', '2026-12-28T08:00', '2026-12-28T15:59', '2026-12-28T16:00', '2027-01-02T10:00'];
    expect(states('WEEK', {}, day)).toBe('01100');
    // on from Friday evening, off on Monday morning
    const weekend: Params = { days1: 16, from1: 1200, to1: -1, days2: 1, from2: -1, to2: 360 };
    expect(
      states('WEEK', weekend, ['2026-12-25T19:59', '2026-12-25T20:00', '2026-12-27T12:00', '2026-12-28T06:00']),
    ).toBe('0110');
    // two in the same minute: the pair with the higher number wins
    expect(states('WEEK', { days2: 31, from2: -1, to2: 480 }, ['2026-12-28T09:00'])).toBe('0');
    expect(states('WEEK', { pulse: 1 }, ['2026-12-28T07:59', '2026-12-28T08:00', '2026-12-28T08:00:01'])).toBe('010');
    expect(states('WEEK', { days1: 0 }, day)).toBe('00000');
  });

  it('switches by dates: every year, every month, once', () => {
    const summer: Params = { from: 501, to: 901 };
    expect(
      states('YEAR', summer, ['2026-04-30T23:59', '2026-05-01T00:00', '2026-08-31T23:59', '2026-09-01T00:00']),
    ).toBe('0110');
    expect(
      states('YEAR', { from: 1115, to: 215 }, [
        '2026-11-14T12:00',
        '2026-12-31T12:00',
        '2027-01-20T12:00',
        '2027-02-15T00:00',
      ]),
    ).toBe('0110');
    expect(
      states('YEAR', { from: 110, to: 120, every: 1 }, [
        '2026-03-09T12:00',
        '2026-03-10T00:00',
        '2026-07-19T12:00',
        '2026-07-20T00:00',
      ]),
    ).toBe('0110');
    const once: Params = { ...summer, every: 2, year1: 2026, year2: 2027 };
    expect(states('YEAR', once, ['2026-04-30T12:00', '2026-12-31T12:00', '2027-08-31T12:00', '2027-09-01T12:00'])).toBe(
      '0110',
    );
    expect(states('YEAR', { ...summer, year1: 2027 }, ['2026-06-01T12:00', '2027-06-01T12:00'])).toBe('01');
  });

  it('knows when the sun rises in Tallinn', () => {
    const times = (day: string, zone: number): string => {
      const sun = sunTimes(at(`${day}T00:00`), 59.44, 24.75, zone);
      return typeof sun === 'string' ? sun : [sun.rise, sun.set].map((m) => clockText(Math.round(m))).join(' ');
    };
    // a calendar says 4:03 and 22:42, 9:17 and 15:20
    expect(times('2026-06-21', 3)).toBe('04:02 22:42');
    expect(times('2026-12-21', 2)).toBe('09:17 15:20');
    expect(sunTimes(at('2026-06-21T00:00'), 70, 25, 3)).toBe('up');
    expect(sunTimes(at('2026-12-21T00:00'), 70, 25, 2)).toBe('down');
    const winter = ['2026-12-21T09:10', '2026-12-21T09:20', '2026-12-21T15:15', '2026-12-21T15:25'];
    expect(states('ASTRO', {}, winter)).toBe('0110');
    expect(states('ASTRO', { rise: 30, set: -30 }, winter)).toBe('0000');
  });

  it('writes the times under the block', () => {
    expect([clockText(450), clockText(-1), dateText(501)]).toEqual(['07:30', '--:--', '01.05']);
    expect([daysText(31, 'en'), daysText(96, 'ru'), daysText(21, 'et'), daysText(127, 'en')]).toEqual([
      'Mo–Fr',
      'Сб, Вс',
      'E, K, R',
      'Mo–Su',
    ]);
    expect(settingsLines(block('b', 'WEEK'), 'en', () => '')).toEqual(['Mo–Fr', '08:00–16:00']);
  });

  it('goes to the next switching', () => {
    const find = (type: BlockType, params: Params, from: string): string | undefined => {
      const b = block('b', type, 1, params);
      const next = nextSwitch([{ type, param: (id) => paramOf(b, id) }], at(from));
      return next === undefined ? undefined : new Date(next).toISOString().slice(0, 16);
    };
    expect(find('WEEK', {}, '2026-12-25T17:00')).toBe('2026-12-28T08:00');
    expect(find('YEAR', {}, '2026-12-25T17:00')).toBe('2027-05-01T00:00');
    expect(find('WEEK', { days1: 0 }, '2026-12-25T17:00')).toBeUndefined();
    expect(wallClock(new Date(2026, 5, 1, 7, 30))).toBe(at('2026-06-01T07:30'));
  });
});

describe('a program that is changed while it works', () => {
  const lampOf = (blocks: readonly LogicBlock[], wires: readonly [string, string, string][]) =>
    build(
      { plus: 'el.electrical-connection-plus24-v', zero: 'el.electrical-connection-0-v', a: MODULE },
      ['plus.1 a.+', 'zero.1 a.-'],
      (s, ids) => {
        const part = s.parts.find((p) => p.id === ids.a);
        if (part)
          part.program = {
            ...emptyProgram(),
            blocks: [...blocks],
            wires: wires.map(([from, to, pin], i) => ({ id: `w${i}`, from, to, pin })),
          } as unknown as NonNullable<typeof part.program>;
      },
      'electric',
    );

  it('takes a new time at once, and a clock can be set', () => {
    const c = lampOf(
      [block('hi', 'HI', 0), block('t', 'TON', 1, { T: 60 }), block('w', 'WEEK', 2)],
      [['hi', 't', 'Trg']],
    );
    const sim = new Simulation(c.circuit, at('2026-12-28T07:00'));
    const on = (id: string): boolean =>
      sim
        .frame()
        .parts.get(c.ids.a ?? '')
        ?.program?.isOn(id) ?? false;
    sim.advance(2);
    expect([on('t'), on('w')]).toEqual([false, false]);
    sim.update(
      produce(c.circuit, (d) => {
        const t = d.parts.flatMap((p) => p.program?.blocks ?? []).find((b) => b.id === 't');
        if (t) t.params = { T: 1 };
      }),
    );
    sim.setClock(at('2026-12-28T08:00'));
    sim.advance(0.2);
    expect([on('t'), on('w')]).toEqual([true, true]);
    expect(sim.clockMs).toBeCloseTo(at('2026-12-28T08:00') + 200, -1);
    expect(clockBlocksOf(c.circuit).map((b) => b.type)).toEqual(['WEEK']);
  });

  it('takes numbers set by hand for analog inputs without a wire', () => {
    const c = lampOf([block('ai', 'AI', 1), block('n', 'NAI', 3), block('t', 'TRIG', 1)], [['ai', 't', 'Ax']]);
    const [ai, nai] = handLevels(c.circuit);
    expect([ai?.name, nai?.name]).toEqual(['AI1', 'NAI3']);
    const now = () => c.state('a').program;
    c.sim.setLevel(ai?.key ?? '', 650);
    c.sim.setLevel(nai?.key ?? '', 20);
    c.sim.advance(0.2);
    expect([now()?.reading('ai'), now()?.reading('n'), now()?.isOn('t')]).toEqual([650, 20, true]);
  });
});

describe('modules in one network', () => {
  it('gives signals and numbers from one module to the other', () => {
    const c = build(
      { plus: 'el.electrical-connection-plus24-v', zero: 'el.electrical-connection-0-v', a: MODULE, b: MODULE },
      ['plus.1 a.+', 'zero.1 a.-', 'plus.1 b.+', 'zero.1 b.-'],
      (s, ids) => {
        const give = (key: string, blocks: LogicBlock[], wires: [string, string, string][]): void => {
          const part = s.parts.find((p) => p.id === ids[key]);
          if (part)
            part.program = {
              ...emptyProgram(),
              blocks,
              wires: wires.map(([from, to, pin], i) => ({ id: `w${i}`, from, to, pin })),
            } as unknown as NonNullable<typeof part.program>;
        };
        give(
          'a',
          [block('k', 'C', 1), block('q', 'NQ', 3), block('ai', 'AI', 1), block('aq', 'NAQ', 2)],
          [
            ['k', 'q', '1'],
            ['ai', 'aq', '1'],
          ],
        );
        give('b', [block('i', 'NI', 3), block('other', 'NI', 4), block('ai', 'NAI', 2)], []);
      },
      'electric',
    );
    const b = () => c.state('b').program;
    c.sim.setLevel(`${c.ids.a}:AI1`, 300);
    c.sim.advance(0.2);
    expect([b()?.isOn('i'), b()?.reading('ai')]).toEqual([false, 300]);
    c.sim.press(logicKey(c.ids.a ?? '', block('k', 'C', 1)), 'main', true);
    c.sim.advance(0.2);
    expect([b()?.isOn('i'), b()?.isOn('other')]).toEqual([true, false]);
    // nobody sends NQ4, so the hand can
    c.sim.press(logicKey(c.ids.b ?? '', block('other', 'NI', 4)), 'main', true);
    c.sim.advance(0.2);
    expect(b()?.isOn('other')).toBe(true);
    expect(handLevels(c.circuit).map((l) => l.name)).toHaveLength(1);
  });
});
