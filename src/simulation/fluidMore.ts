import { portsOf } from '../circuit/parts.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { Piston } from './cylinder.ts';
import { gaugeAt, type Maker, Passages } from './fluidParts.ts';

/* Less common parts that work the same way with air and with oil */

/** Vane of a semi-rotary actuator: counted as a piston that goes 100 mm for its whole turn */
const VANE_MM = 100;
const asPiston = (part: PlacedPart): PlacedPart => ({
  ...part,
  rotation: 0,
  fields: { pistonMm: part.fields.pistonMm ?? 32, rodMm: 0, strokeMm: VANE_MM, loadKg: 0 },
});

export const semiRotary =
  (stiffBar?: number): Maker =>
  (part, at) => {
    const vane = new Piston(asPiston(part), stiffBar);
    vane.x = 0;
    const gauge = gaugeAt(part, at);
    let filling: Record<string, number> = {};
    return {
      volumes: (p) => {
        const [a, b] = vane.volumes(asPiston(p));
        at.addVolume(part.id, '1', a);
        at.addVolume(part.id, '2', b);
      },
      after: (dt, p) => {
        const own = asPiston(p);
        const before = vane.volumes(own);
        vane.step(dt, own, gauge('1'), gauge('2'));
        const now = vane.volumes(own);
        filling = {};
        for (const [i, port] of (['1', '2'] as const).entries()) {
          const taken = (now[i] ?? 0) - (before[i] ?? 0);
          at.network.push(at.netOf(part.id, port), -taken);
          filling[port] = (-taken / dt) * (stiffBar ? 1 : gauge(port) + 1);
        }
      },
      state: () => ({ stroke: vane.x / VANE_MM }),
      flows: () => filling,
    };
  };

const LEAK_C = 0.0002;

/**
 * Pressure compensator: the difference between the pilot ports 3 and 4 moves it against a spring.
 * "spoolS" is the time the spool needs: with oil a quicker one would shake.
 * "closing" is open at rest and closes above the set difference, the other one opens above it.
 */
export const compensator =
  (closing: boolean, fullC: number, widthBar: number, spoolS = 0): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = ways.add('1', '2');
    // what always leaks past the spool: oil that is shut in behind the valve does not keep a peak of pressure
    if (spoolS > 0) ways.add('2', 'out', LEAK_C);
    const gauge = gaugeAt(part, at);
    let open = closing ? 1 : 0;
    return {
      before: (dt, p) => {
        const above = (gauge('3') - gauge('4') - (p.fields.pressureBar ?? 4)) / widthBar;
        const wanted = Math.min(1, Math.max(0, closing ? 1 - Math.max(0, above + 1) : above));
        open += (wanted - open) * (spoolS > 0 ? Math.min(1, dt / spoolS) : 1);
        way.c = fullC * open;
      },
      state: () => ({ on: open }),
      flows: ways.flows,
    };
  };

/** Pressure or flow as a signal of 0…10 V: the electrical half reads it by the name, the wire at the symbol by the id */
export const analogSensor =
  (what: 'pressure' | 'flow', c: number): Maker =>
  (part, at) => {
    const ways = new Passages(part, at);
    const way = what === 'flow' ? ways.add('1', '2', c) : undefined;
    const gauge = gaugeAt(part, at);
    const now = (): number => (way ? Math.abs(way.flow) * 60 : gauge('1'));
    return {
      after: (_, p) => {
        const range = (way ? p.fields.rangeLpm : p.fields.rangeBar) || 1;
        const share = Math.min(1, Math.max(0, now() / range));
        at.signals.analog.set(p.id, share);
        if (p.name) at.signals.analog.set(p.name, share);
      },
      state: () => ({ value: { amount: now(), unit: way ? 'lpm' : 'bar' } }),
      flows: ways.flows,
    };
  };

/** Two pistons in one barrel: the first one pushes the main one half of the way, that makes three positions */
export const multiplePosition: Maker = (part, at) => {
  const main = new Piston(part);
  const first = new Piston(part);
  const strokeOf = (p: PlacedPart): number => Math.max(2, p.fields.strokeMm ?? 100);
  const shorter = (p: PlacedPart): PlacedPart => ({
    ...p,
    fields: { ...p.fields, strokeMm: strokeOf(p) / 2, loadKg: 0 },
  });
  main.x = 0;
  first.x = 0;
  const gauge = gaugeAt(part, at);
  const ports = portsOf(part).map((q) => q.id);
  let filling: Record<string, number> = {};
  const volumes = (p: PlacedPart): number[] => [...first.volumes(shorter(p)), ...main.volumes(p)];
  const report = (p: PlacedPart): void => {
    at.signals.rods.set(p.id, { pct: (main.x / strokeOf(p)) * 100, outward: main.outward });
  };
  report(part);
  return {
    volumes: (p) => {
      volumes(p).forEach((v, i) => {
        at.addVolume(part.id, ports[i] ?? '', v);
      });
    },
    after: (dt, p) => {
      const before = volumes(p);
      const [cap, rod] = Piston.areas(p, false);
      const touches = first.x >= main.x - 0.01;
      const push = 0.1 * (gauge('1') * cap - gauge('2') * rod);
      const isAtEnd = first.x >= strokeOf(p) / 2 - 0.001;
      main.step(dt, p, gauge('3'), gauge('4'), touches && !(isAtEnd && push > 0) ? push : 0);
      const half = strokeOf(p) / 2;
      // the first piston has come to its end: without air of its own the main one stops there too
      if (touches && !isAtEnd && main.x > half && 0.1 * (gauge('3') * cap - gauge('4') * rod) < 0.05 * cap) {
        main.x = half;
        main.speed = 0;
      }
      if (touches && !(isAtEnd && main.x > first.x)) {
        first.x = Math.min(main.x, half);
        first.speed = main.speed;
      } else first.step(dt, shorter(p), gauge('1'), gauge('2'));
      if (first.x > main.x) first.x = main.x;
      const now = volumes(p);
      filling = {};
      now.forEach((v, i) => {
        const port = ports[i] ?? '';
        filling[port] = (-(v - (before[i] ?? 0)) / dt) * (gauge(port) + 1);
      });
      report(p);
    },
    state: (p) => ({ stroke: main.x / strokeOf(p), first: first.x / (strokeOf(p) / 2) }),
    flows: () => filling,
  };
};
