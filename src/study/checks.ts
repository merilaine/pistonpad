import { modulesOf, nameOfBlock } from '../circuit/logic.ts';
import { valveOf } from '../circuit/parts.ts';
import type { Circuit } from '../circuit/types.ts';
import type { Translated } from '../i18n/lang.ts';
import { Bench, type Button } from './bench.ts';

/* How the program tries out what the user has drawn: presses the buttons and watches */

export const OUT = 0.98;
export const IN = 0.02;
/** Time a rod gets for its way, seconds */
const LONG_S = 8;

export const has = (circuit: Circuit, type: RegExp): boolean => circuit.parts.some((p) => type.test(p.type));

/** Waits until something is true, at most "limit" seconds. Returns the time, or undefined */
export const until = (bench: Bench, isTrue: () => boolean, limit = LONG_S): number | undefined => {
  for (let t = 0; t <= limit; t += 0.02) {
    if (isTrue()) return t;
    bench.wait(0.02);
  }
  return undefined;
};

/** A cylinder on the bench whose rod is in and stays in while nobody touches anything */
export const resting = (circuit: Circuit): Bench | undefined => {
  const bench = new Bench(circuit);
  if (bench.cylinders.length === 0) return undefined;
  bench.wait(2);
  return bench.stroke() < IN && !bench.isShort ? bench : undefined;
};

/** Holds buttons until the rod is out, then lets them go and waits until it is in again */
export const outAndBack = (
  circuit: Circuit,
  choose: (b: Bench) => readonly Button[],
): { readonly out?: number | undefined; readonly back?: number | undefined } => {
  const bench = resting(circuit);
  const buttons = bench ? choose(bench) : [];
  if (!bench || buttons.length === 0) return {};
  bench.press(...buttons);
  const out = until(bench, () => bench.stroke() > OUT);
  bench.wait(0.3);
  if (out === undefined || bench.stroke() < OUT) return {};
  bench.release(...buttons);
  return { out, back: until(bench, () => bench.stroke() < IN) };
};

export const anyButton = (circuit: Circuit): ReturnType<typeof outAndBack> => {
  const count = resting(circuit)?.buttons.length ?? 0;
  let best: ReturnType<typeof outAndBack> = {};
  for (let i = 0; i < count; i++) {
    const now = outAndBack(circuit, (b) => b.buttons.slice(i, i + 1));
    if (now.back !== undefined) return now;
    if (now.out !== undefined) best = now;
  }
  return best;
};

/** Presses a button for a moment, as a hand does */
export const tap = (bench: Bench, button: Button): void => {
  bench.press(button);
  bench.wait(0.4);
  bench.release(button);
};

/** Which of two buttons brings the rod out: the first alone, the second alone, both */
export const twoButtons = (circuit: Circuit): readonly [boolean, boolean, boolean] | undefined => {
  if ((resting(circuit) ? new Bench(circuit).buttons.length : 0) < 2) return undefined;
  const moves = (pick: readonly number[]): boolean =>
    outAndBack(circuit, (b) => pick.flatMap((i) => b.buttons[i] ?? [])).out !== undefined;
  return [moves([0]), moves([1]), moves([0, 1])];
};

export const comesOut: Translated = {
  en: 'While the button is pressed the rod goes out to the end',
  ru: 'Пока кнопка нажата, шток выдвигается до конца',
  et: 'Kuni nuppu hoitakse, liigub vars lõpuni välja',
};
export const goesBack: Translated = {
  en: 'When the button is released the rod goes back',
  ru: 'Кнопку отпустили, и шток вернулся',
  et: 'Kui nupp lahti lastakse, läheb vars tagasi',
};
export const electricOnly: Translated = {
  en: 'The valve is moved by a solenoid, not by hand',
  ru: 'Распределитель переключает электромагнит, а не рука',
  et: 'Jaoturit lülitab elektromagnet, mitte käsi',
};
export const isElectric = (c: Circuit): boolean =>
  has(c, /^el\.(valve-solenoid|proportional-valve-solenoid)/) &&
  new Bench(c).buttons.every((b) => b.electric) &&
  c.parts.some((p) => valveOf(p));

/** Tries every button on a fresh bench and keeps the best result. "work" gives one answer for every goal */
export const bestButton = (
  circuit: Circuit,
  goals: number,
  work: (bench: Bench, button: Button) => readonly boolean[],
): readonly boolean[] => {
  let best: readonly boolean[] = Array.from({ length: goals }, () => false);
  const count = new Bench(circuit).buttons.length;
  for (let i = 0; i < count; i++) {
    const bench = new Bench(circuit);
    const button = bench.buttons[i];
    if (!button) continue;
    const now = work(bench, button);
    if (now.every(Boolean)) return now;
    if (now.filter(Boolean).length > best.filter(Boolean).length) best = now;
  }
  return best;
};

/** true while the first lamp of the circuit shines */
export const lampOf = (circuit: Circuit, bench: Bench): (() => boolean) => {
  const lamp = circuit.parts.find((p) => p.type === 'el.indicator-light');
  return () => lamp !== undefined && (bench.state(lamp).on ?? 0) > 0.5;
};

/** A logic module whose program switches an output that has a wire, or gives a number to it */
export const hasProgram = (circuit: Circuit, output: 'Q' | 'AQ' = 'Q'): boolean =>
  modulesOf(circuit).some((m) =>
    m.program?.blocks.some(
      (b) =>
        b.type === output &&
        m.program?.wires.some((w) => w.to === b.id) &&
        circuit.lines.some((l) => [l.a, l.b].some((e) => 'part' in e && e.part === m.id && e.port === nameOfBlock(b))),
    ),
  );

export const programOnly: Translated = {
  en: 'A logic module with a program switches an output',
  ru: 'Есть логический модуль, и его программа включает выход',
  et: 'On loogikamoodul, mille programm lülitab väljundit',
};
