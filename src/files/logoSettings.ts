import { type BlockType, blockDef, type ParamId } from '../catalog/blocks.ts';
import { MESSAGE_MAX } from '../circuit/logicText.ts';
import type { TimeUnit } from '../circuit/types.ts';
import type { JavaObject, JavaValue } from './javaStream.ts';
import { at, listOf, numberOf, objectOf } from './javaValues.ts';
import type { LogoClass } from './logoBlocks.ts';

/* Settings of the blocks of LOGO!Soft Comfort: times, thresholds, clocks, texts */

const UNITS: Readonly<Record<string, TimeUnit>> = { Minutes: 'min', Hours: 'h', UnlimitedHours: 'h' };

/** The block that a setting takes its value from */
const sourceOf = (v: JavaObject | undefined): JavaObject | undefined =>
  objectOf(at(v, 'fReferenceItem', 'fParameter', 'fBlock'));

export const within = (type: BlockType, id: ParamId, value: number): number => {
  const def = blockDef(type).params.find((p) => p.id === id);
  return def ? Math.min(def.most, Math.max(def.least, value)) : value;
};

/** A row of a message is so long, and an empty place in it is 0 or a space */
const ROW_LETTERS = 32;
/** The sign for degrees in the letters of LOGO! */
const DEGREES = 143;

/** Text of a message: up to six rows with codes for values between the letters */
export const messageOf = (settings: JavaObject | undefined): string => {
  const rows = listOf(settings?.get('fMessageRTFs') ?? null).map((m) =>
    listOf(m.get('fMessageLineRTF')).map((row) => {
      const codes = row.get('fContents');
      if (!Array.isArray(codes)) return '';
      let line = '';
      for (let i = 0; i < Math.min(codes.length, ROW_LETTERS); i++) {
        const code = numberOf(codes[i] ?? null) ?? 0;
        const next = (n: number): number => numberOf(codes[i + n] ?? null) ?? 0;
        if (code === 20) {
          // the state of a terminal: its kind and its number, eight places wide
          line += `[${{ 6: 'I', 7: 'Q', 10: 'M' }[next(2)] ?? '?'}${next(3) + 1}]`;
          i += 7;
        } else if (code === 21) {
          line += `[B${next(1) - 9}]`;
          i += 3;
        } else if (code === 18) {
          // a bar whose length is a number
          line += '…';
          i += 1;
        } else line += code === DEGREES ? '°' : code >= 32 ? String.fromCharCode(code) : ' ';
      }
      return line.replace(/ {2,}/g, ' ');
    }),
  );
  const [first] = rows.filter((r) => r.some((l) => l.trim()));
  return (first ?? [])
    .map((l) => l.trim())
    .join('\n')
    .replace(/^\n+|\n+$/g, '')
    .slice(0, MESSAGE_MAX);
};

type Params = Partial<Record<ParamId, number>>;
export interface Settings {
  readonly params: Params;
  readonly units: Partial<Record<ParamId, TimeUnit>>;
  readonly refs: Partial<Record<ParamId, string>>;
  /** Something is not known, the user has to compare it */
  readonly isUnsure: boolean;
}

// ---- clocks -------------------------------------------------------------------------
const MINUTE_MS = 60_000;
const DAY_MIN = 1440;

/** "No 1" to "No 3" of a weekly timer: days in bits from Monday on, and two times of day */
const readWeek = (cams: readonly JavaObject[]): { params: Params; isUnsure: boolean } => {
  const params: Params = {};
  let isUnsure = cams.length !== 3;
  for (const [i, n] of ([1, 2, 3] as const).entries()) {
    const cam = cams[i];
    // one for every day of the week, 1 is Sunday
    const listed = at(listOf(cam?.get('fAvailableModes'))[numberOf(cam?.get('fCurrentMode')) ?? -1], 'fDays');
    const days = Array.isArray(listed) ? listed.map((d) => numberOf(d) ?? 0) : [];
    const time = (field: string): number => {
      const ms = numberOf(at(cam, field, 'fTime'));
      return at(cam, field, 'fInactive') === true || ms === undefined ? -1 : Math.floor(ms / MINUTE_MS) % DAY_MIN;
    };
    isUnsure ||= !Array.isArray(listed);
    params[`days${n}`] = days.reduce((bits, d) => bits | (1 << ((d + 5) % 7)), 0);
    params[`from${n}`] = time('fOnTime');
    params[`to${n}`] = time('fOffTime');
  }
  params.pulse = cams.some((c) => at(c, 'fOnTime', 'fPulse') === true) ? 1 : 0;
  return { params, isUnsure };
};

/** The month stands in the high byte and the day in the low one */
const dateOf = (v: number | undefined): number | undefined => {
  if (v === undefined) return undefined;
  const [a, b] = [v >> 8, v & 255];
  const [month, day] = a > 12 ? [b, a] : [a, b];
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? month * 100 + day : undefined;
};
const readYear = (own: JavaObject | undefined): { params: Params; isUnsure: boolean } => {
  const [from, to] = [dateOf(numberOf(at(own, 'fOnTime', 'fTime'))), dateOf(numberOf(at(own, 'fOffTime', 'fTime')))];
  const isMonthly = at(own, 'fOnTime', 'fEveryMonth') === true;
  return {
    params: {
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      every: isMonthly ? 1 : own?.get('fYearly') === false ? 2 : 0,
      year1: numberOf(own?.get('fStartYear')) ?? 2000,
      year2: numberOf(own?.get('fEndYear')) ?? 2099,
      pulse: at(own, 'fOnTime', 'fPulse') === true ? 1 : 0,
    },
    // a file with a monthly timer has not been seen yet
    isUnsure: isMonthly || !from || !to,
  };
};
const readAstro = (own: JavaObject | undefined): { params: Params; isUnsure: boolean } => {
  const angle = (field: string): number => {
    const part = (f: string): number => numberOf(at(own, field, f)) ?? 0;
    const size = part('degree') + part('minute') / 60 + part('second') / 3600;
    // 0 is east and north
    return Math.round((part('dir') === 0 ? size : -size) * 100) / 100;
  };
  const whole = (field: string): number => numberOf(at(own, field, 'currentValue')) ?? 0;
  return {
    params: {
      lat: angle('fLatitude'),
      lon: angle('fLongitude'),
      zone: whole('fTimeZone'),
      rise: whole('sunriseOffset'),
      set: whole('sunsetOffset'),
    },
    // south and west have not been seen in a file yet
    isUnsure: at(own, 'fLatitude', 'dir') !== 0 || at(own, 'fLongitude', 'dir') !== 0,
  };
};

/** What can be chosen for the filter, in the order of the choice here */
export const SAMPLES = [8, 16, 32, 64, 128, 256];
/** 10 ms, seconds, minutes, hours and days, by the number of the time base */
export const BASE_SECONDS = [0.01, 1, 60, 3600, 86_400];

// ---- numbers ------------------------------------------------------------------------
/** Which sign is counted first, second and last → the way the brackets stand */
const ORDERS: Readonly<Record<string, number>> = { '012': 0, '021': 1, '120': 3, '102': 2, '201': 1, '210': 4 };
const readMath = (own: JavaObject | undefined): { params: Params; isUnsure: boolean } => {
  const three = (field: string): number[] => {
    const v = own?.get(field);
    return Array.isArray(v) ? v.map((n) => numberOf(n) ?? 0) : [];
  };
  const [signs, first] = [three('operator'), three('opPRI')];
  const order = ORDERS[[0, 1, 2].toSorted((a, b) => (first[b] ?? 0) - (first[a] ?? 0)).join('')];
  return {
    params: {
      op1: signs[0] ?? 0,
      op2: signs[1] ?? 0,
      op3: signs[2] ?? 0,
      order: order ?? 0,
      hold: numberOf(own?.get('enOutputOptionID')) === 1 ? 1 : 0,
    },
    isUnsure: signs.length !== 3 || order === undefined,
  };
};
const MINUS = 45;
const readPi = (own: JavaObject | undefined): { params: Params; isUnsure: boolean } => {
  const gain = numberOf(at(own, 'fLoopGain', 'currentValue'));
  return {
    params: { ...(gain === undefined ? {} : { KC: gain }), way: numberOf(own?.get('fDirection')) === MINUS ? 1 : 0 },
    isUnsure: gain === undefined,
  };
};

const special = (type: BlockType, own: readonly JavaObject[]): { params: Params; isUnsure: boolean } | undefined => {
  const having = (field: string): JavaObject | undefined => own.find((s) => s.fields.has(field));
  switch (type) {
    case 'WEEK':
      return readWeek(own.filter((s) => s.fields.has('fAvailableModes')));
    case 'YEAR':
      return readYear(having('fStartYear'));
    case 'ASTRO':
      return readAstro(having('fLatitude'));
    case 'MATH':
      return readMath(having('operator'));
    case 'STOPW': {
      const way = numberOf(at(having('fOutputTimeBase'), 'fOutputTimeBase', 'fTimeBaseKey'));
      return { params: way === undefined ? {} : { way }, isUnsure: way === undefined };
    }
    case 'PI':
      return readPi(having('fLoopGain'));
    case 'DIFF': {
      const delta = numberOf(having('fDelta')?.get('fDelta')) ?? 0;
      // only files with 0 have been seen
      return { params: { delta }, isUnsure: delta !== 0 };
    }
    case 'HOURS': {
      const own = having('fMI_Timer');
      // hours that were counted before have no place here
      const isUsed = (numberOf(at(own, 'fOT_StartTimer', 'fParamTime', 'fTime')) ?? 0) !== 0;
      return { params: { way: own?.get('fOutputIndependentOfEn') === true ? 0 : 1 }, isUnsure: isUsed };
    }
    case 'FILTER': {
      const Sn = SAMPLES.indexOf(numberOf(having('fSampleNumber')?.get('fSampleNumber')) ?? 0);
      return { params: Sn < 0 ? {} : { Sn }, isUnsure: Sn < 0 };
    }
    case 'MAXMIN':
      return { params: { erase: having('fResetMaxMin')?.get('fResetMaxMin') === true ? 1 : 0 }, isUnsure: false };
    case 'AVG': {
      const own = having('samplingTime');
      const [size, unit] = ['fTime', 'fTimeBaseKey'].map((f) => numberOf(at(own, 'samplingTime', f)) ?? 0);
      const Sn = numberOf(at(own, 'sampleNumber', 'currentValue')) ?? 0;
      const T = (size ?? 0) * (BASE_SECONDS[unit ?? 0] ?? 0);
      return { params: { ...(T ? { T } : {}), ...(Sn ? { Sn } : {}) }, isUnsure: !T || !Sn };
    }
    case 'SOFTKEY': {
      const own = having('fSwitchState');
      const isSwitch = own?.get('fMode') === true;
      // a file with a button has not been seen yet
      return {
        params: { way: isSwitch ? 1 : 0, start: own?.get('fSwitchState') === true ? 1 : 0 },
        isUnsure: !isSwitch,
      };
    }
    case 'SHIFT': {
      const own = having('fOutputBit');
      const [reg, bit] = [numberOf(own?.get('fIndex')), numberOf(own?.get('fOutputBit'))];
      return { params: { reg: (reg ?? 0) + 1, bit: (bit ?? 0) + 1 }, isUnsure: reg === undefined };
    }
    case 'ERROR': {
      const own = having('fDetectOverflow');
      const [zero, over] = [own?.get('fDetectZeroDivision') === true, own?.get('fDetectOverflow') === true];
      return {
        params: { mode: zero && over ? 2 : over ? 1 : 0, erase: own?.get('fAutoResetMode') === true ? 1 : 0 },
        // how the block MATH is named there is not known yet
        isUnsure: own?.get('fReferencedBlockNumber') !== -1 || !(zero || over),
      };
    }
    default:
      return undefined;
  }
};

/** The settings of a block. Those of the pulse width lie in an object inside them */
export const parametersOf = (block: JavaObject | undefined): JavaObject[] =>
  listOf(block?.get('fInConnectors'))
    .flatMap((c) => objectOf(c.get('fParameter')) ?? [])
    .flatMap((p) => [p, objectOf(p.get('fPeriodTimeParameter')) ?? []].flat());

/** The object that keeps the number of a setting */
export const amountHolder = (holder: JavaObject | undefined): JavaObject | undefined =>
  [objectOf(holder?.get('fIntValueProperties')), objectOf(holder?.get('fProperties')), holder].find(
    (o) => numberOf(o?.get('currentValue')) !== undefined,
  );

/** Settings of a block. Those that are not known stay as usual, and the block is named in the report */
export const settingsOf = (
  known: LogoClass,
  sources: readonly JavaObject[],
  idOf: (block: JavaObject) => string | undefined,
): Settings => {
  const params: Partial<Record<ParamId, number>> = {};
  const units: Partial<Record<ParamId, TimeUnit>> = {};
  const refs: Partial<Record<ParamId, string>> = {};
  const more = special(known.type, sources);
  let isUnsure = (known.isUnsure ?? false) || (more?.isUnsure ?? false);
  for (const [id, value] of Object.entries(more?.params ?? {}) as [ParamId, number][])
    params[id] = within(known.type, id, value);
  const read = (field: string): JavaValue => sources.find((s) => s.fields.has(field))?.get(field) ?? null;
  const refer = (id: ParamId, from: JavaObject | undefined): boolean => {
    const source = sourceOf(from);
    const block = source && idOf(source);
    if (block) refs[id] = block;
    else if (source) isUnsure = true;
    return source !== undefined;
  };
  for (const [field, id] of Object.entries(known.times ?? {})) {
    const timer = objectOf(read(field));
    const time = objectOf(timer?.get('fParamTime'));
    // a time that comes from another block has the unit in an object of its own
    const other = objectOf(at(time, 'fReference', 'fParameter', 'fBlock'));
    const from = other && idOf(other);
    if (from) refs[id] = from;
    const own = other ? objectOf(time?.get('fTimeUnit')) : time;
    const isTaken = other !== undefined || refer(id, time) || refer(id, timer);
    const ms = numberOf(own?.get('fTime'));
    const unit = UNITS[own?.name ?? ''];
    if (unit) units[id] = unit;
    if (ms === undefined) isUnsure ||= !isTaken;
    else params[id] = within(known.type, id, ms / 1000);
    // the unit was seen in one file only, and the words under the block said another one
    if (other) isUnsure = true;
  }
  for (const [field, id] of Object.entries(known.amounts ?? {})) {
    const holder = objectOf(read(field));
    const isTaken = refer(id, holder);
    const value = numberOf(amountHolder(holder)?.get('currentValue'));
    if (value === undefined) isUnsure ||= !isTaken;
    else params[id] = within(known.type, id, value);
  }
  for (const [field, id] of Object.entries(known.counts ?? {})) {
    const value = numberOf(read(field));
    if (value === undefined) isUnsure = true;
    else params[id] = within(known.type, id, value);
  }
  if (known.hasScale) {
    // the range the block shows for 0…1000 says how it multiplies, whatever sensor was chosen
    const sensor = objectOf(objectOf(read('fMeasurement'))?.get('fSensor') ?? null);
    const [low, high, from, to] = [
      'fMinInternalValue',
      'fMaxInternalValue',
      'fMinMeasuredValue',
      'fMaxMeasuredValue',
    ].map((f) => numberOf(sensor?.get(f) ?? null));
    if (low === undefined || high === undefined || from === undefined || to === undefined || high === low)
      isUnsure = true;
    else {
      const gain = (to - from) / (high - low);
      params.A = within(known.type, 'A', Math.round(gain * 100) / 100);
      params.B = within(known.type, 'B', Math.round(from - low * gain));
    }
  }
  return { params, units, refs, isUnsure };
};
