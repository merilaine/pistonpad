import { type BlockType, blockDef, type ParamId } from '../../src/blocks/index.ts';

/** Signals as "0110", one for every cycle, numbers as a list. The last one stays */
export type Inputs = Readonly<Record<string, string | readonly number[]>>;

export interface PlayOptions {
  readonly params?: Partial<Record<ParamId, number>>;
  /** Seconds of one cycle */
  readonly dt?: number;
  /** How many cycles, when the inputs do not say it */
  readonly cycles?: number;
}

/** One block alone, without a program: what comes out of it in every cycle */
export const playBlock = (type: BlockType, inputs: Inputs, o: PlayOptions = {}): (boolean | number)[] => {
  const def = blockDef(type);
  const work = def.work?.();
  if (!work) throw new Error(`${type} has no work`);
  const unknown = Object.keys(inputs).filter((id) => !def.pins.some((p) => p.id === id));
  if (unknown.length > 0) throw new Error(`${type} has no input ${unknown.join()}`);
  const cycles = o.cycles ?? Math.max(1, ...Object.values(inputs).map((v) => v.length));
  const at = (pin: string, i: number): string | number | undefined => {
    const list = inputs[pin];
    return list?.[Math.min(i, list.length - 1)];
  };
  const bits = Array.from({ length: 8 }, () => false);
  const memory = new Map<number, number>();
  return Array.from({ length: cycles }, (_, i) =>
    work.step({
      on: (pin) => at(pin, i) === '1',
      num: (pin) => Number(at(pin, i) ?? 0),
      param: (id) => o.params?.[id] ?? def.params.find((p) => p.id === id)?.usual ?? 0,
      dt: o.dt ?? 0.1,
      pressed: false,
      clockMs: Date.UTC(2026, 0, 5) + i * 100,
      bits,
      memory,
      faultOf: () => ({ byZero: false, tooGreat: false }),
    }),
  );
};

/** The same as "0110" */
export const signalsOf = (type: BlockType, inputs: Inputs, o?: PlayOptions): string =>
  playBlock(type, inputs, o).map(Number).join('');
