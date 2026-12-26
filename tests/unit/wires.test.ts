import { describe, expect, it } from 'vitest';
import { setWires, WIRE_AMPS } from '../../src/circuit/wires.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { findProblems } from '../../src/simulation/problems.ts';
import { build } from './build.ts';

/** L1 → breaker → heater → N, every wire with the same cross-section and length */
const heated = (powerW: number, areaMm2: number, lengthM = 10, breakerA = 63) => {
  const c = build(
    { X: 'el.mains-three-phase', Q: 'el.breaker-1-pole', E: 'el.heater-single-phase' },
    ['X.L1 Q.1', 'Q.2 E.L', 'E.N X.N'],
    (s, ids) => {
      setWires(s, new Set(s.lines.map((l) => l.id)), { colour: '#8A5A2B', areaMm2, lengthM });
      for (const p of s.parts) {
        if (p.id === ids.E) p.fields.powerW = powerW;
        if (p.id === ids.Q) p.fields.breakerA = breakerA;
      }
    },
    'electric',
  );
  return {
    ...c,
    wire: () => c.sim.frame().lines.get(c.circuit.lines[1]?.id ?? ''),
    kinds: (): string[] => c.sim.frame().events.map((e) => e.kind),
  };
};

describe('wire with a cross-section', () => {
  it('loses voltage: 20 m of 1,5 mm² with 10 A lose 2,4 V', () => {
    const c = heated(2300, 1.5, 20);
    c.sim.advance(0.1);
    // 0,0178 · 1,04 · 20 / 1,5 = 0,247 Ω, and a little less than 10 A
    expect(c.wire()?.dropV).toBeCloseTo(2.4, 0);
    expect(c.wire()?.flow).toBeCloseTo(9.7, 0);
  });

  it('comes to 70 °C at the current it carries for ever', () => {
    const area = 2.5;
    const c = heated(230 * (WIRE_AMPS.get(area) ?? 0) * 1.012, area, 1);
    c.sim.advance(1200);
    expect(c.wire()?.tempC).toBeGreaterThan(66);
    expect(c.wire()?.tempC).toBeLessThan(73);
    expect(c.kinds()).toEqual([]);
  }, 60_000);

  it('gets too hot and burns through when the breaker is too large', () => {
    const c = heated(230 * 50, 1.5, 5);
    expect(findProblems(c.circuit, (p) => p.name).find((p) => p.kind === 'wireThin')?.names).toEqual([
      'QF1',
      '63',
      '1.5',
    ]);
    c.sim.advance(120);
    expect(c.kinds()[0]).toBe('wireHot');
    expect(c.kinds()).toContain('wireBurnt');
    expect(c.wire()?.flow).toBe(0);
  });

  it('is saved by a breaker that fits', () => {
    const c = heated(230 * 40, 1.5, 5, 10);
    expect(findProblems(c.circuit, (p) => p.name).map((p) => p.kind)).not.toContain('wireThin');
    c.sim.advance(120);
    expect(c.kinds()).toContain('tripOverload');
    expect(c.kinds()).not.toContain('wireBurnt');
  });

  it('keeps its look in the file and passes it on to a new piece', () => {
    const c = heated(1000, 2.5);
    const read = readText(writeCircuit(c.circuit));
    expect(read.ok && read.circuits[0]?.lines).toEqual(c.circuit.lines);
  });

  it('changes nothing when it has no cross-section', () => {
    const c = build(
      { X: 'el.mains-three-phase', E: 'el.heater-single-phase' },
      ['X.L1 E.L', 'E.N X.N'],
      () => undefined,
      'electric',
    );
    c.sim.advance(0.1);
    const line = c.sim.frame().lines.get(c.circuit.lines[0]?.id ?? '');
    expect(line?.tempC).toBeUndefined();
    expect(line?.flow).toBeCloseTo(2000 / 230, 1);
  });
});
