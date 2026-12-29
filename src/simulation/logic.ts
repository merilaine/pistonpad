import { type BlockType, blockDef, type ParamId } from '../catalog/blocks.ts';
import { sizeOf } from '../catalog/module.ts';
import { isFlag, modulesOf, nameOfBlock, paramOf, wiresTo } from '../circuit/logic.ts';
import { secondsIn, unitOf } from '../circuit/logicText.ts';
import type { Circuit, LogicBlock, LogicProgram, PlacedPart } from '../circuit/types.ts';
import { isClockBlock } from './clockBlocks.ts';
import { ZERO } from './electricNetwork.ts';
import { Branches, burning, CONTACT_G, type Maker } from './electricPart.ts';
import { type BlockWork, type Fault, WORKS } from './logicBlocks.ts';
import { type ProgramNow, pressKey, type Signals } from './types.ts';

/** The program is worked through so often, seconds */
const CYCLE_S = 0.01;
const REGISTERS = 4;
const NO_FAULT: Fault = { byZero: false, tooGreat: false };
/** 10 V at a terminal in the program */
const FULL = 1000;
/** Blocks whose reading is a time in seconds */
const COUNTS_TIME: readonly BlockType[] = ['TON', 'TOF', 'TONOF', 'TONR', 'WIPE', 'TP', 'STAIR', 'MULTI', 'HOURS'];

/** Several blocks with one name are one button */
const NAMED_KEYS: readonly BlockType[] = ['C', 'F', 'NI', 'NAI', 'AI'];
/** Id under which a button of the program is pressed: C1, F2 or a switch inside the program */
export const logicKey = (module: string, block: LogicBlock): string =>
  `${module}:${NAMED_KEYS.includes(block.type) ? nameOfBlock(block) : block.id}`;

/** The program of one module at work */
export class LogicRunner {
  #blocks: ReadonlyMap<string, LogicBlock>;
  readonly #works = new Map<string, BlockWork>();
  readonly #now = new Map<string, boolean>();
  /** The same for blocks that give a number */
  readonly #numbers = new Map<string, number>();
  readonly #registers = Array.from({ length: REGISTERS }, () => Array.from({ length: 8 }, () => false));
  /** Blocks from the inputs to the outputs, with where their signals come from */
  readonly #order: { readonly id: string; readonly from: ReadonlyMap<string, string> }[] = [];
  /** Flags by their numbers, as they were at the end of the last cycle. M8 is 1 in the first one: a pulse at the start */
  readonly #flags = new Map<number, boolean>([[8, true]]);
  readonly #analogFlags = new Map<number, number>();
  readonly #memory = new Map<number, number>();
  readonly #module: string;
  readonly #signals: Signals;

  constructor(module: string, program: LogicProgram, signals: Signals) {
    this.#module = module;
    this.#signals = signals;
    this.#blocks = new Map(program.blocks.map((b) => [b.id, b]));
    const seen = new Set<string>();
    const add = (block: LogicBlock): void => {
      if (seen.has(block.id)) return;
      seen.add(block.id);
      const wires = wiresTo(program, block.id);
      const before = [...wires.values()].map((w) => this.#blocks.get(w.from));
      if (block.type === 'S')
        before.push(...program.blocks.filter((b) => b.type === 'SHIFT' && paramOf(b, 'reg') === paramOf(block, 'reg')));
      // blocks that a setting takes its value from
      for (const id of Object.values(block.refs ?? {})) before.push(this.#blocks.get(id));
      // a flag gives the signal of the cycle before, so nothing has to wait for it
      for (const b of before) if (b && !isFlag(b.type)) add(b);
      this.#order.push({ id: block.id, from: new Map([...wires].map(([pin, w]) => [pin, w.from])) });
      const work = WORKS[block.type]?.();
      if (work) this.#works.set(block.id, work);
    };
    for (const block of program.blocks) if (!isFlag(block.type)) add(block);
    for (const block of program.blocks) add(block);
  }

  /** New settings go straight into the running program */
  update(program: LogicProgram): void {
    this.#blocks = new Map(program.blocks.map((b) => [b.id, b]));
  }

  #isPressed(block: LogicBlock): boolean {
    const key = pressKey(logicKey(this.#module, block), 'main');
    return this.#signals.held.has(key) || this.#signals.latched.has(key);
  }

  #send(name: string, value: boolean | number): void {
    const { network } = this.#signals;
    const senders = network.get(name) ?? new Map<string, boolean | number>();
    senders.set(this.#module, value);
    network.set(name, senders);
  }

  /** What another module gives to the network under this name */
  #received(name: string): boolean | number | undefined {
    for (const [module, value] of this.#signals.network.get(name) ?? []) if (module !== this.#module) return value;
    return undefined;
  }

  /** The value of a block for a setting of another one. A time comes as a whole number in the unit of the block */
  #amount(id: string): number {
    const value = this.reading(id) ?? 0;
    const block = this.#blocks.get(id);
    const time = block && blockDef(block.type).params.find((p) => p.kind === 'time');
    return block && time && COUNTS_TIME.includes(block.type)
      ? Math.floor(value / secondsIn(unitOf(block, time.id)) + 1e-6)
      : value;
  }

  /** A setting: its own number, or the value of another block. Times come in the unit they are written in */
  #param(block: LogicBlock, id: ParamId): number {
    const source = block.refs?.[id];
    const def = source ? blockDef(block.type).params.find((p) => p.id === id) : undefined;
    if (!source || !def || def.kind === 'block') return paramOf(block, id);
    const value = this.#amount(source) * (def.kind === 'time' ? secondsIn(unitOf(block, id)) : 1);
    return Math.min(def.most, Math.max(def.least, value));
  }

  /** "level" is the number at an analog terminal, 0…1000 */
  cycle(dt: number, terminal: (n: number) => boolean, level: (n: number) => number = () => 0): void {
    const flags = new Map<number, boolean>([[8, false]]);
    const analogFlags = new Map<number, number>();
    for (const [id, b] of this.#blocks) {
      if (b.type === 'M') this.#now.set(id, this.#flags.get(b.n) ?? false);
      if (b.type === 'AM') this.#numbers.set(id, this.#analogFlags.get(b.n) ?? 0);
    }
    for (const { id, from } of this.#order) {
      const block = this.#blocks.get(id);
      if (!block) continue;
      const def = blockDef(block.type);
      const on = (pin: string): boolean => {
        const source = from.get(pin);
        const signal = source === undefined ? def.openIsOne : (this.#now.get(source) ?? false);
        return signal !== (block.not?.includes(pin) ?? false);
      };
      const num = (pin: string): number => this.#numbers.get(from.get(pin) ?? '') ?? 0;
      const bits = this.#registers[paramOf(block, 'reg') - 1] ?? [];
      const value = (): boolean | number => {
        switch (block.type) {
          case 'I':
            return terminal(block.n);
          case 'AI':
            return level(block.n);
          case 'Q':
            return on('1');
          case 'AQ':
            return Math.min(FULL, Math.max(0, num('1')));
          case 'NQ':
          case 'NAQ': {
            const out = block.type === 'NQ' ? on('1') : num('1');
            this.#send(nameOfBlock(block), out);
            return out;
          }
          case 'NI':
            return this.#received(`NQ${block.n}`) === true || this.#isPressed(block);
          case 'NAI':
            return Number(
              this.#received(`NAQ${block.n}`) ?? this.#signals.byHand.get(logicKey(this.#module, block)) ?? 0,
            );
          case 'HI':
            return true;
          case 'C':
          case 'F':
            return this.#isPressed(block);
          case 'S':
            return bits[block.n - 1] ?? false;
          case 'LO':
          case 'X':
            return false;
          default:
            return (
              this.#works.get(id)?.step({
                on,
                num,
                param: (p) => this.#param(block, p),
                dt,
                pressed: this.#isPressed(block),
                clockMs: this.#signals.clock.ms,
                bits,
                memory: this.#memory,
                faultOf: (p) => this.#works.get(block.refs?.[p] ?? '')?.fault?.() ?? NO_FAULT,
              }) ?? false
            );
        }
      };
      if (block.type === 'M') {
        if (from.size > 0) flags.set(block.n, on('1'));
      } else if (block.type === 'AM') {
        if (from.size > 0) analogFlags.set(block.n, num('1'));
      } else {
        const now = value();
        if (typeof now === 'number') this.#numbers.set(id, now);
        else this.#now.set(id, now);
      }
    }
    for (const [n, amount] of analogFlags) this.#analogFlags.set(n, amount);
    for (const [n, signal] of flags) this.#flags.set(n, signal);
  }

  isOn(block: string): boolean {
    return this.#now.get(block) ?? false;
  }

  reading(block: string): number | undefined {
    return this.#works.get(block)?.reading?.() ?? this.#numbers.get(block);
  }

  output(n: number): boolean {
    for (const b of this.#blocks.values()) if (b.type === 'Q' && b.n === n) return this.isOn(b.id);
    return false;
  }

  /** 0…1000 for an analog terminal */
  analogOutput(n: number): number {
    for (const b of this.#blocks.values()) if (b.type === 'AQ' && b.n === n) return this.#numbers.get(b.id) ?? 0;
    return 0;
  }
}

/** An input takes about 2 mA, the module itself as much as a sensor with a lamp */
const INPUT_OHM = 10_000;
const OWN_OHM = 480;
/** Share of 24 V: from here an input is 1, below the second one it is 0 */
const INPUT_ON = 0.5;
const INPUT_OFF = 0.21;
const WORKS_FROM = 0.7;
/** An analog terminal: end of the scale, what an input takes, and the resistance inside an output */
const FULL_V = 10;
const ANALOG_IN_OHM = 72_000;
const ANALOG_OUT_G = 1 / 5;
/** Less than this at an analog input is a wire that leads nowhere */
const OPEN_V = 0.05;

/** Logic module: reads its inputs, works the program through and switches +24 V to its outputs */
export const logicModule: Maker = (part, at) => {
  const ways = new Branches(part, at);
  const own = ways.add('+', '-', 1 / OWN_OHM);
  const wired = (port: string): boolean => at.isWired(part.id, port);
  const { inputs, outputs, analogInputs, analogOutputs } = sizeOf(part.fields);
  const numbers = (most: number, letter: string): number[] =>
    Array.from({ length: most }, (_, i) => i + 1).filter((n) => wired(`${letter}${n}`));
  const ins = numbers(inputs, 'I');
  for (const n of ins) ways.add(`I${n}`, '-', 1 / INPUT_OHM);
  const outs = numbers(outputs, 'Q').map((n) => ({ n, branch: ways.add('+', `Q${n}`) }));
  const levels = numbers(analogInputs, 'AI');
  for (const n of levels) ways.add(`AI${n}`, '-', 1 / ANALOG_IN_OHM);
  const gives = numbers(analogOutputs, 'AQ').map((n) => ({ n, branch: ways.add('-', `AQ${n}`) }));
  const measured = new Map<number, number>();
  /** The current of the lamps lifts the 0 V of the module a little. An analog signal does not feel it */
  const drop = (): number => at.network.voltage(ways.net('-')) - at.network.voltage(ZERO);
  const burns = burning(part, at);
  const seen = new Set<number>();
  let program = part.program;
  let runner = program && new LogicRunner(part.id, program, at.signals);
  let isWorking = false;
  let late = CYCLE_S;

  const now: ProgramNow = {
    get works() {
      return isWorking;
    },
    isOn: (block) => runner?.isOn(block) ?? false,
    reading: (block) => (isWorking ? runner?.reading(block) : undefined),
  };
  return {
    before: (dt, p) => {
      const volts = ways.direct('+', '-');
      const burnt = burns(ways.volts('+', '-'), at.supply(), dt);
      if (burnt) at.network.setG(own, 0);
      const hasPower = !burnt && volts > at.supply() * WORKS_FROM;
      // without voltage the program forgets everything
      if (isWorking && !hasPower && program) runner = new LogicRunner(part.id, program, at.signals);
      if (hasPower && !isWorking) late = CYCLE_S;
      isWorking = hasPower;
      if (runner && p.program && p.program !== program) {
        program = p.program;
        runner.update(program);
      }
      late += dt;
      if (isWorking && dt > 0 && late >= CYCLE_S - 1e-9) {
        for (const n of ins) {
          const level = ways.direct(`I${n}`, '-') / at.supply();
          if (level > (seen.has(n) ? INPUT_OFF : INPUT_ON)) seen.add(n);
          else seen.delete(n);
        }
        for (const n of levels) {
          const own = ways.direct(`AI${n}`, '-');
          const volts10 = Math.min(FULL_V, Math.max(0, own > OPEN_V ? own + drop() : own));
          measured.set(n, Math.round((volts10 / FULL_V) * FULL));
        }
        runner?.cycle(
          late > CYCLE_S * 1.5 ? CYCLE_S : late,
          (n) => seen.has(n),
          (n) => measured.get(n) ?? at.signals.byHand.get(`${part.id}:AI${n}`) ?? 0,
        );
        late = 0;
      }
      if (!isWorking) seen.clear();
      for (const { n, branch } of gives) {
        const amount = isWorking ? (runner?.analogOutput(n) ?? 0) : 0;
        at.network.set(branch, {
          g: isWorking ? ANALOG_OUT_G : 0,
          emf: (amount / FULL) * FULL_V - (isWorking ? drop() : 0),
        });
      }
      for (const { n, branch } of outs) at.network.setG(branch, isWorking && runner?.output(n) ? CONTACT_G : 0);
    },
    state: () => ({
      program: now,
      lit: isWorking
        ? [
            ...ins.filter((n) => seen.has(n)).map((n) => `I${n}`),
            ...Array.from({ length: outputs }, (_, i) => i + 1)
              .filter((n) => runner?.output(n))
              .map((n) => `Q${n}`),
          ].join(' ')
        : '',
    }),
    flows: ways.flows,
    acFlows: ways.acFlows,
  };
};

/** Type of the part that stands for a button of a program: it is not in the catalogue */
export const LOGIC_BUTTON = 'logic.button';
/** The part under the finger. "actsOn" is 1 for a switch that stays where it was put */
export const logicButton = (module: PlacedPart, block: LogicBlock, name: string): PlacedPart => ({
  id: logicKey(module.id, block),
  type: LOGIC_BUTTON,
  x: 0,
  y: 0,
  rotation: 0,
  mirrored: false,
  name,
  fields: { actsOn: staysPressed(block) ? 1 : 0 },
});

export const isPressable = (block: LogicBlock): boolean =>
  ['C', 'F', 'NI', 'SOFTKEY', 'OTHER'].includes(block.type) || (block.type === 'TEXT' && paramOf(block, 'ack') === 1);
export const staysPressed = (block: LogicBlock): boolean =>
  block.type === 'OTHER' || block.type === 'NI' || (block.type === 'SOFTKEY' && paramOf(block, 'way') === 1);

/** An analog input whose number is set by hand: from the network, or without a wire at its terminal */
export interface HandLevel {
  readonly key: string;
  readonly name: string;
}
export const handLevels = (circuit: Pick<Circuit, 'parts' | 'lines'>): HandLevel[] => {
  const modules = modulesOf(circuit);
  const wired = new Set(
    circuit.lines.flatMap((l) => [l.a, l.b]).flatMap((e) => ('part' in e ? `${e.part}/${e.port}` : [])),
  );
  const sent = (module: string, n: number): boolean =>
    modules.some((m) => m.id !== module && m.program?.blocks.some((b) => b.type === 'NAQ' && b.n === n));
  return modules.flatMap((m) => {
    const own = new Map<string, HandLevel>();
    for (const b of m.program?.blocks ?? []) {
      const isFree = b.type === 'NAI' ? !sent(m.id, b.n) : b.type === 'AI' && !wired.has(`${m.id}/AI${b.n}`);
      const name = nameOfBlock(b);
      if (isFree) own.set(name, { key: logicKey(m.id, b), name: modules.length > 1 ? `${m.name} ${name}` : name });
    }
    return [...own.values()].toSorted((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  });
};

/** Blocks of all programs that look at the clock */
export const clockBlocksOf = (circuit: Pick<Circuit, 'parts'>): { type: BlockType; param: (id: ParamId) => number }[] =>
  modulesOf(circuit)
    .flatMap((m) => m.program?.blocks ?? [])
    .filter((b) => isClockBlock(b.type))
    .map((b) => ({ type: b.type, param: (id) => paramOf(b, id) }));

/** C1, F1 and the switches of all programs, every one only once. With several modules the name tells which one */
export const logicButtons = (circuit: Pick<Circuit, 'parts'>): PlacedPart[] => {
  const modules = modulesOf(circuit).filter((p) => p.program?.blocks.some(isPressable));
  return modules.flatMap((module) => {
    const blocks = (module.program?.blocks ?? []).filter(isPressable);
    const own = new Map(blocks.map((b) => [logicKey(module.id, b), b] as const));
    return [...own.values()]
      .toSorted((a, b) => a.type.localeCompare(b.type) || a.n - b.n)
      .map((b) => {
        const name = ['C', 'F', 'NI'].includes(b.type) ? nameOfBlock(b) : b.note || nameOfBlock(b);
        return logicButton(module, b, modules.length > 1 ? `${module.name} ${name}` : name);
      });
  });
};
