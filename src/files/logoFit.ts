import type { BlockType } from '../catalog/blocks.ts';
import type { LogicBlock, LogicProgram } from '../circuit/types.ts';
import { COUNTED, kindOf } from './logoNames.ts';

/* What a program has to look like for LOGO! 8.2 */

// ---- what has to be different there ----------------------------------------------------
export const MOST_PINS = 4;

/** Which block puts the inputs together that have no room */
export const GATES: Readonly<Partial<Record<BlockType, 'AND' | 'OR'>>> = {
  AND: 'AND',
  NAND: 'AND',
  AND_EDGE: 'AND',
  NAND_EDGE: 'AND',
  OR: 'OR',
  NOR: 'OR',
};

/** AND and OR have four inputs in LOGO! 8.2, not eight: the rest goes through a second block. Open outputs get a number */
export const fitted = (program: LogicProgram): LogicProgram => {
  const taken = new Set(program.blocks.flatMap((b) => (kindOf(b) === COUNTED ? [b.n] : [])));
  const free = (): number => {
    let n = 1;
    while (taken.has(n)) n++;
    taken.add(n);
    return n;
  };
  const blocks: LogicBlock[] = [];
  let wires = [...program.wires];
  // the second block can have too many as well, so it waits at the end
  const waiting = [...program.blocks];
  for (const b of waiting) {
    const gate = GATES[b.type];
    const all = wires.filter((w) => w.to === b.id).toSorted((p, q) => Number(p.pin) - Number(q.pin));
    if (!gate || !all.some((w) => Number(w.pin) > MOST_PINS)) {
      blocks.push(b);
      continue;
    }
    const isTurned = (pin: string): boolean => b.not?.includes(pin) ?? false;
    const stays = all.length > MOST_PINS ? all.slice(0, MOST_PINS - 1) : all;
    const goes = all.slice(stays.length);
    const id = `${b.id}-rest`;
    const next = (w: (typeof all)[number], to: string, i: number) => ({ ...w, to, pin: String(i + 1), x: undefined });
    wires = [...wires.filter((w) => w.to !== b.id), ...stays.map((w, i) => next(w, b.id, i))];
    const { not: _, params: __, ...rest } = b;
    const turned = stays.flatMap((w, i) => (isTurned(w.pin) ? [String(i + 1)] : []));
    blocks.push({ ...rest, ...(turned.length > 0 ? { not: turned } : {}) });
    if (goes.length === 0) continue;
    wires.push(...goes.map((w, i) => next(w, id, i)), { id, from: id, to: b.id, pin: String(MOST_PINS) });
    const others = goes.flatMap((w, i) => (isTurned(w.pin) ? [String(i + 1)] : []));
    waiting.push({
      id,
      type: gate,
      n: free(),
      x: Math.max(5, b.x - 25),
      y: b.y + 25,
      ...(others.length > 0 ? { not: others } : {}),
    });
  }
  const clean = wires.map(({ x, ...w }) => (x === undefined ? w : { ...w, x }));
  return { ...program, blocks, wires: clean };
};
