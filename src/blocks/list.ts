import { AMP } from './analog/amp.ts';
import { AVG } from './analog/avg.ts';
import { CMP } from './analog/cmp.ts';
import { DIFF } from './analog/diff.ts';
import { ERROR } from './analog/error.ts';
import { FILTER } from './analog/filter.ts';
import { F_TO_I } from './analog/fToI.ts';
import { I_TO_F } from './analog/iToF.ts';
import { MATH } from './analog/math.ts';
import { MAXMIN } from './analog/maxmin.ts';
import { MUX } from './analog/mux.ts';
import { PI } from './analog/pi.ts';
import { PWM } from './analog/pwm.ts';
import { RAMP } from './analog/ramp.ts';
import { TRIG } from './analog/trig.ts';
import { WATCH } from './analog/watch.ts';
import { CTUD } from './counters/ctud.ts';
import { FREQ } from './counters/freq.ts';
import { HOURS } from './counters/hours.ts';
import { AI } from './io/ai.ts';
import { AM } from './io/am.ts';
import { AQ } from './io/aq.ts';
import { C } from './io/c.ts';
import { F } from './io/f.ts';
import { HI } from './io/hi.ts';
import { I } from './io/i.ts';
import { LO } from './io/lo.ts';
import { M } from './io/m.ts';
import { NAI } from './io/nai.ts';
import { NAQ } from './io/naq.ts';
import { NI } from './io/ni.ts';
import { NQ } from './io/nq.ts';
import { Q } from './io/q.ts';
import { S } from './io/s.ts';
import { X } from './io/x.ts';
import type { BlockDef } from './kit.ts';
import { AND } from './logic/and.ts';
import { AND_EDGE } from './logic/andEdge.ts';
import { NAND } from './logic/nand.ts';
import { NAND_EDGE } from './logic/nandEdge.ts';
import { NOR } from './logic/nor.ts';
import { NOT } from './logic/not.ts';
import { OR } from './logic/or.ts';
import { XOR } from './logic/xor.ts';
import { OTHER } from './other/other.ts';
import { RS } from './other/rs.ts';
import { SHIFT } from './other/shift.ts';
import { SOFTKEY } from './other/softkey.ts';
import { TEXT } from './other/text.ts';
import { TOGGLE } from './other/toggle.ts';
import { ASTRO } from './timers/astro.ts';
import { CLK } from './timers/clk.ts';
import { MULTI } from './timers/multi.ts';
import { RANDOM } from './timers/random.ts';
import { STAIR } from './timers/stair.ts';
import { STOPW } from './timers/stopw.ts';
import { TOF } from './timers/tof.ts';
import { TON } from './timers/ton.ts';
import { TONOF } from './timers/tonof.ts';
import { TONR } from './timers/tonr.ts';
import { TP } from './timers/tp.ts';
import { WEEK } from './timers/week.ts';
import { WIPE } from './timers/wipe.ts';
import { YEAR } from './timers/year.ts';

/* Every block, in the order of the library. "npm run new:block NAME" writes a new one in here by itself */

export const BLOCK_TYPES = [
  'I',
  'Q',
  'M',
  'LO',
  'HI',
  'C',
  'F',
  'S',
  'X',
  'NI',
  'NQ',
  'AI',
  'AQ',
  'NAI',
  'NAQ',
  'AM',
  'AND',
  'AND_EDGE',
  'NAND',
  'NAND_EDGE',
  'OR',
  'NOR',
  'XOR',
  'NOT',
  'TON',
  'TOF',
  'TONOF',
  'TONR',
  'WIPE',
  'TP',
  'CLK',
  'RANDOM',
  'STAIR',
  'MULTI',
  'STOPW',
  'WEEK',
  'YEAR',
  'ASTRO',
  'CTUD',
  'HOURS',
  'FREQ',
  'TRIG',
  'DIFF',
  'CMP',
  'WATCH',
  'AMP',
  'MATH',
  'MUX',
  'RAMP',
  'PI',
  'PWM',
  'FILTER',
  'MAXMIN',
  'AVG',
  'ERROR',
  'I_TO_F',
  'F_TO_I',
  'RS',
  'TOGGLE',
  'SHIFT',
  'SOFTKEY',
  'TEXT',
  'OTHER',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export const BLOCK_DEFS: Readonly<Record<BlockType, BlockDef>> = {
  I,
  Q,
  M,
  LO,
  HI,
  C,
  F,
  S,
  X,
  NI,
  NQ,
  AI,
  AQ,
  NAI,
  NAQ,
  AM,
  AND,
  AND_EDGE,
  NAND,
  NAND_EDGE,
  OR,
  NOR,
  XOR,
  NOT,
  TON,
  TOF,
  TONOF,
  TONR,
  WIPE,
  TP,
  CLK,
  RANDOM,
  STAIR,
  MULTI,
  STOPW,
  WEEK,
  YEAR,
  ASTRO,
  CTUD,
  HOURS,
  FREQ,
  TRIG,
  DIFF,
  CMP,
  WATCH,
  AMP,
  MATH,
  MUX,
  RAMP,
  PI,
  PWM,
  FILTER,
  MAXMIN,
  AVG,
  ERROR,
  I_TO_F,
  F_TO_I,
  RS,
  TOGGLE,
  SHIFT,
  SOFTKEY,
  TEXT,
  OTHER,
};
