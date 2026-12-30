import { DAY_MIN, MINUTE_MS, type Param } from '../blocks/clock.ts';
import { type BlockType, blockDef } from '../blocks/index.ts';

/* The clock of the modules. Its blocks are in blocks/timers */

/** What the clock on the wall shows on this computer now */
export const wallClock = (d = new Date()): number =>
  Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());

const LOOK_AHEAD_MIN = 370 * DAY_MIN;
/** When the first of these blocks switches next, or nothing within a year */
export const nextSwitch = (
  blocks: readonly { readonly type: BlockType; readonly param: Param }[],
  fromMs: number,
): number | undefined => {
  const looks = blocks.flatMap((b) => {
    const look = blockDef(b.type).looks;
    return look ? [{ look, param: b.param, now: look(b.param, fromMs) }] : [];
  });
  const start = fromMs - (fromMs % MINUTE_MS);
  for (let i = 1; i <= LOOK_AHEAD_MIN && looks.length > 0; i++) {
    const at = start + i * MINUTE_MS;
    if (looks.some((l) => l.look(l.param, at) !== l.now)) return at;
  }
  return undefined;
};
