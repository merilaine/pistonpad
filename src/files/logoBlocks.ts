import { tr } from '../catalog/blockKit.ts';
import type { BlockType, ParamId } from '../catalog/blocks.ts';
import type { Translated } from '../i18n/lang.ts';

/*
 * Which block of LOGO!Soft Comfort is which block here. The names of the classes and of their fields were found
 * by looking into saved programs. The table of classes and inputs was compared with two free projects under the MIT
 * licence: ivan73/logo-lsc-toolkit and SmailG/plc-programming.
 */

/** Settings that are read from the file: a field of the block and where it goes */
interface Settings {
  readonly times?: Readonly<Record<string, ParamId>>;
  readonly amounts?: Readonly<Record<string, ParamId>>;
  readonly counts?: Readonly<Record<string, ParamId>>;
  /** The block multiplies what it measures and adds something to it */
  readonly hasScale?: boolean;
  /** Some settings could not be read, the user has to compare them */
  readonly isUnsure?: boolean;
}
export interface LogoClass extends Settings {
  readonly type: BlockType;
}

const T = { times: { fTimer: 'T' } } as const;
const TWO_TIMES = { times: { fHTimer: 'TH', fLTimer: 'TL' } } as const;
const LIMITS = { amounts: { fOnTrigger: 'on', fOffTrigger: 'off' }, hasScale: true } as const;

export const LOGO_CLASSES: Readonly<Record<string, LogoClass>> = {
  InputBlock: { type: 'I' },
  OutputBlock: { type: 'Q' },
  MarkerBlock: { type: 'M' },
  AnalogInputBlock: { type: 'AI' },
  AnalogOutputBlock: { type: 'AQ' },
  AnalogMarkerBlock: { type: 'AM' },
  VirtualOutputBlock: { type: 'X' },
  HighBlock: { type: 'HI' },
  LowBlock: { type: 'LO' },
  KeyInputBlock: { type: 'C' },
  TDFunctionKeyInputBlock: { type: 'F' },
  ShiftRegisterInputBlock: { type: 'S' },
  NetworkNodeBlock: { type: 'NI' },
  AnalogNetworkNodeBlock: { type: 'NAI' },
  SOutputBlock: { type: 'NQ' },
  SAnalogOutputBlock: { type: 'NAQ' },

  AndBlock: { type: 'AND' },
  PecAndBlock: { type: 'AND_EDGE' },
  NandBlock: { type: 'NAND' },
  PecNandBlock: { type: 'NAND_EDGE' },
  OrBlock: { type: 'OR' },
  NorBlock: { type: 'NOR' },
  XorBlock: { type: 'XOR' },
  NotBlock: { type: 'NOT' },

  OnDelayBlock: { type: 'TON', ...T },
  OffDelayBlock: { type: 'TOF', ...T },
  OnOffDelayBlock: { type: 'TONOF', ...TWO_TIMES },
  RetentiveOnDelayBlock: { type: 'TONR', ...T },
  WipingRelayBlock: { type: 'WIPE', ...T },
  WipingRelayPECBlock: { type: 'TP', times: { fTimer: 'TH', fBreakTimer: 'TL' }, counts: { fCycles: 'N' } },
  AsymPulseGeneratorBlock: { type: 'CLK', ...TWO_TIMES },
  RandomBlock: { type: 'RANDOM', ...TWO_TIMES },
  StairsSwitchBlock: { type: 'STAIR', times: { fTimer: 'T', fTimerToWarning: 'TW', fWarningTimer: 'TWL' } },
  ComfortSwitchBlock: {
    type: 'MULTI',
    times: { fHTimer: 'T', fLTimer: 'TL', fTimerToWarning: 'TW', fWarningTimer: 'TWL' },
  },
  ClockBlock: { type: 'WEEK' },
  YearClockBlock: { type: 'YEAR' },
  AstronomicalClockBlock: { type: 'ASTRO' },
  StopWatchBlock: { type: 'STOPW' },

  CounterBlock: { type: 'CTUD', amounts: { fOn: 'on', fOff: 'off' }, counts: { fStartValue: 'start' } },
  HoursCounterBlock: { type: 'HOURS', times: { fMI_Timer: 'T' } },
  TriggerBlock: {
    type: 'FREQ',
    times: { fTimeInterval: 'T' },
    counts: { fOnThreshold: 'on', fOffThreshold: 'off' },
  },

  LatchingRelayBlock: { type: 'RS' },
  PulseRelayBlock: { type: 'TOGGLE' },
  ShiftRegisterBlock: { type: 'SHIFT' },
  MessageBlock: { type: 'TEXT' },

  AnalogTriggerBlock: { type: 'TRIG', ...LIMITS },
  AnalogComparatorBlock: { type: 'CMP', ...LIMITS },
  AnalogDeltaTriggerBlock: { type: 'DIFF', amounts: { fOnTrigger: 'on' }, hasScale: true },
  AnalogWatchdogBlock: {
    type: 'WATCH',
    amounts: { fDelta01Refer: 'above', fDelta02Refer: 'below' },
    hasScale: true,
  },
  AmplifierBlock: { type: 'AMP', hasScale: true },
  PWMBlock: { type: 'PWM', ...T, counts: { fRangeMax: 'max', fRangeMin: 'min' }, hasScale: true },
  AnalogMuxBlock: { type: 'MUX', amounts: { fP1: 'V1', fP2: 'V2', fP3: 'V3', fP4: 'V4' } },
  PIDBlock: {
    type: 'PI',
    times: { fIntegralTimer: 'TI' },
    amounts: { fSetpoint: 'SP', fManualOutput: 'Mq' },
    hasScale: true,
  },
  AnalogMathsBlock: { type: 'MATH', amounts: { fP1: 'V1', fP2: 'V2', fP3: 'V3', fP4: 'V4' } },
  MathDetectionBlock: { type: 'ERROR' },
  AnalogFilterBlock: { type: 'FILTER' },
  MaxMinBlock: { type: 'MAXMIN', amounts: { fMode: 'mode' } },
  AverageValueBlock: { type: 'AVG' },
  RampControlBlock: {
    type: 'RAMP',
    amounts: { fRamp1: 'L1', fRamp2: 'L2', fRate: 'rate', fMaxOutput: 'most', fStartStopOffset: 'StSp' },
    hasScale: true,
  },
  Float2IntegerBlock: { type: 'F_TO_I', amounts: { address: 'address', resolution: 'Res' } },
  Integer2FloatBlock: { type: 'I_TO_F', amounts: { address: 'address', resolution: 'Res' } },
  SoftkeyBlock: { type: 'SOFTKEY' },

  // coils B1, B2 … of a ladder diagram hand their signal on. The one that is turned round is turned at its input
  InternMarkerBlock: { type: 'OR' },
  NegativInternMarkerBlock: { type: 'OR' },
};

/** Blocks that PistonPad does not count, with a name for people */
export const FOREIGN_NAMES: Readonly<Record<string, Translated>> = {
  DataLogBlock: tr('Data log', 'Журнал данных', 'Andmelogi'),
};
