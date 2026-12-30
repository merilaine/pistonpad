import { choice, tr } from './kit.ts';
import type { ParamId } from './settings.ts';
import type { BlockWork } from './work.ts';

/*
 * What the blocks that look at the clock have in common. The clock of a module is a number of milliseconds since 1970
 * in the time on the wall, so that summer time and the time zone of the computer do not come into it.
 */

export const MINUTE_MS = 60_000;
export const DAY_MIN = 1440;

export type Param = (id: ParamId) => number;
/** Is the output on at this time? The next switching is found with it too */
export type Look = (param: Param, ms: number) => boolean;

export const PULSE = choice('pulse', 0, tr('Output', 'Выход', 'Väljund'), [
  tr('Stays on', 'Остаётся включён', 'Jääb sisse'),
  tr('Short pulse', 'Короткий импульс', 'Lühike impulss'),
]);

/** On as long as the clock says so, or only a pulse of one cycle at the beginning */
export const looking =
  (look: Look, canPulse = true) =>
  (): BlockWork => {
    let before: boolean | undefined;
    return {
      step: ({ param, clockMs }) => {
        const now = look(param, clockMs);
        const isEdge = now && before === false;
        before = now;
        return canPulse && param('pulse') === 1 ? isEdge : now;
      },
    };
  };
