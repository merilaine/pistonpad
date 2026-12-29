import { blockDef, type ParamId } from '../catalog/blocks.ts';
import { nameOfBlock, paramOf } from '../circuit/logic.ts';
import type { LogicBlock, LogicProgram, TimeUnit } from '../circuit/types.ts';
import { allItems, Copier, put } from './javaEdit.ts';
import { type Item, JavaObject, type JavaValue, readJavaStream, setNumbers } from './javaStream.ts';
import { at, listOf, numberOf, objectOf, wordsOf } from './javaValues.ts';
import { writeJavaStream } from './javaWriter.ts';
import { programFrom } from './logo.ts';
import { LOGO_CLASSES, type LogoClass } from './logoBlocks.ts';
import { countRegisters, drawProgram, fitted, isDrawnOver, writeMessage } from './logoDraw.ts';
import { amountHolder, BASE_SECONDS, parametersOf, SAMPLES } from './logoSettings.ts';

/*
 * Makes a file for LOGO!Soft Comfort. Settings go back into the file they came from, new blocks and lines are drawn into
 * it (logoDraw.ts), and what was not changed stays byte for byte. What cannot be written for sure is not written, and the
 * user is told what it is.
 */

/** One setting that is different now */
export interface LogoChange {
  readonly block: string;
  readonly param: ParamId;
  readonly from: number;
  readonly to: number;
}
export interface LogoSaved {
  readonly bytes: Uint8Array;
  readonly written: readonly LogoChange[];
  /** Has to be set by hand in LOGO!Soft Comfort */
  readonly missed: readonly LogoChange[];
  /** Blocks that are new in the file, that are gone, and that have other lines, texts or names */
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly changed: readonly string[];
  /** Blocks whose lines, texts or names are not in the file as they are here */
  readonly drawn: readonly string[];
  /** The program was drawn anew as a block diagram: a new one, or a ladder diagram with other blocks */
  readonly isNew: boolean;
}

// ---- times --------------------------------------------------------------------------
const CLASS_OF: Readonly<Record<TimeUnit, string>> = { s: 'HighResolutionSeconds', min: 'Minutes', h: 'Hours' };
const two = (n: number): string => String(n).padStart(2, '0');
/** "05:00s" are seconds and hundredths, "02:30m" minutes and seconds, "01:15h" hours and minutes */
export const timeWords = (ms: number, unit: string): string | undefined => {
  switch (unit) {
    case 'HighResolutionSeconds':
      return ms <= 99_990 && ms % 10 === 0 ? `${two(Math.floor(ms / 1000))}:${two((ms % 1000) / 10)}s` : undefined;
    case 'Minutes':
      return ms <= 5_999_000 && ms % 1000 === 0
        ? `${two(Math.floor(ms / 60_000))}:${two((ms % 60_000) / 1000)}m`
        : undefined;
    case 'Hours':
      return ms <= 359_940_000 && ms % 60_000 === 0
        ? `${two(Math.floor(ms / 3_600_000))}:${two((ms % 3_600_000) / 60_000)}h`
        : undefined;
    default:
      return undefined;
  }
};

/** Sets a timer. Without a unit it keeps its own. The unit is that of the user, or the next one in which the time can be written exactly */
const writeTime = (timer: JavaObject, ms: number, unit: TimeUnit | undefined): string | undefined => {
  const now = objectOf(timer.get('fParamTime'));
  if (!now) return undefined;
  const fitting = [unit ? CLASS_OF[unit] : now.name, now.name, ...Object.values(CLASS_OF)].find(
    (u) => timeWords(ms, u) !== undefined,
  );
  if (!fitting) return undefined;
  let own = now;
  if (now.name !== fitting) {
    const example = listOf(timer.get('fAvailableTimeUnits')).find((u) => u.name === fitting);
    if (!example) return undefined;
    own = example.copy();
    if (!timer.set('fParamTime', own)) return undefined;
    const passed = example.copy();
    passed.set('fTime', 0);
    if (timer.get('fPassedTime') !== null) timer.set('fPassedTime', passed);
  }
  return own.set('fTime', ms) ? timeWords(ms, fitting) : undefined;
};

// ---- the words under a block ----------------------------------------------------------
/** What a setting is called under the block in LOGO!Soft Comfort */
const LABELS: Readonly<Partial<Record<ParamId, string>>> = {
  on: 'On',
  off: 'Off',
  start: 'Start',
  SP: 'SP',
  Mq: 'Mq',
  KC: 'KC',
  A: 'Gain',
  B: 'Offset',
  rate: 'Rate',
  most: 'MaxL',
  StSp: 'StSp',
  L1: 'L1',
  L2: 'L2',
  V1: 'V1',
  V2: 'V2',
  V3: 'V3',
  V4: 'V4',
  above: 'Threshold 1',
  below: 'Threshold 2',
  mode: 'Mode',
  min: 'RangeMin',
  max: 'RangeMax',
  address: 'VM',
  Res: 'Res',
};
/** 1 → "1.0", 0.55 → "0.55" */
const decimal = (n: number): string => (Number.isInteger(n) ? `${n}.0` : String(n));

interface Words {
  readonly figures: readonly JavaObject[];
  text: string;
}
const wordsUnder = (figure: JavaObject | undefined): Words => {
  const figures = listOf(figure?.get('fFigures')).filter((f) => f.name === 'ParameterTextFigure');
  const text = figures[0]?.get('fWholeText');
  return { figures, text: typeof text === 'string' ? text : '' };
};
const putWords = (w: Words): void => {
  if (w.figures[0]?.get('fWholeText') === w.text) return;
  const last = w.text.split('\n').at(-1) ?? '';
  for (const f of w.figures) {
    f.set('fWholeText', w.text);
    f.set('fLineText', last);
  }
};
/** Changes the number behind a label. A "+" at the end says that it can be changed on the module, it stays */
const relabel = (w: Words, label: string, words: string): void => {
  w.text = w.text
    .split('\n')
    .map((line) => {
      const [, head, plus] = new RegExp(`^(${label}\\s*=)[^+]*(\\+?)$`).exec(line) ?? [];
      return head === undefined ? line : `${head}${words}${plus ?? ''}`;
    })
    .join('\n');
};
/** The time number "index" among the times under the block */
const retime = (w: Words, index: number, words: string): void => {
  let seen = -1;
  w.text = w.text
    .split('\n')
    .map((line) => {
      const [, head, own, plus] = /^((?:\w+\s*=)?)(\d\d:\d\d|[A-Z]+\d+)[smh](\+?)$/.exec(line) ?? [];
      if (head === undefined) return line;
      seen++;
      // a letter before the number: the time comes from another block
      return seen === index && /^\d/.test(own ?? '') ? `${head}${words}${plus ?? ''}` : line;
    })
    .join('\n');
};

// ---- settings -------------------------------------------------------------------------
interface Place {
  readonly known: LogoClass;
  readonly settings: readonly JavaObject[];
  readonly block: LogicBlock;
  readonly before: LogicBlock;
  readonly words: Words;
}

const having = (p: Place, field: string): JavaObject | undefined => p.settings.find((s) => s.fields.has(field));
const fieldOf = (table: Readonly<Record<string, ParamId>> | undefined, id: ParamId): string | undefined =>
  Object.entries(table ?? {}).find(([, param]) => param === id)?.[0];

/** Some numbers stand in the file twice */
const TWINS: Readonly<Record<string, Readonly<Partial<Record<ParamId, readonly string[]>>>>> = {
  TRIG: { on: ['fTrigger'], off: ['fLowTrigger'] },
  CMP: { on: ['fOn', 'fTrigger'], off: ['fOff'] },
  CTUD: { start: ['fCount'] },
  DIFF: { on: ['fTrigger'] },
};

const writeScale = (p: Place): boolean => {
  const sensor = objectOf(at(having(p, 'fMeasurement'), 'fMeasurement', 'fSensor'));
  const [low, high] = [numberOf(sensor?.get('fMinInternalValue')), numberOf(sensor?.get('fMaxInternalValue'))];
  if (!sensor || low === undefined || high === undefined) return false;
  const [a, b] = [paramOf(p.block, 'A'), paramOf(p.block, 'B')];
  const gain = Math.round(a * 100);
  const isDone =
    sensor.set('fMinMeasuredValue', Math.round(low * a + b)) &&
    sensor.set('fMaxMeasuredValue', Math.round(high * a + b));
  if (a !== paramOf(p.before, 'A')) sensor.set('fGain', gain);
  if (b !== paramOf(p.before, 'B')) sensor.set('fOffset', b);
  relabel(p.words, 'Gain', decimal(a));
  relabel(p.words, 'Offset', String(b));
  return isDone;
};

const DAY_LETTERS = 'MTWTFSS';
const writeWeek = (p: Place): boolean => {
  const cams = p.settings.filter((s) => s.fields.has('fAvailableModes'));
  if (cams.length !== 3) return false;
  const lines = ['+'];
  for (const [i, n] of ([1, 2, 3] as const).entries()) {
    const cam = cams[i];
    const modes = listOf(cam?.get('fAvailableModes'));
    // the last one lets every day be chosen by itself
    const free = modes.findIndex((m) => m.name === 'ModeUniversal');
    const mode = modes[free];
    if (!cam || !mode) return false;
    const days = Array.from({ length: 7 }, (_, d) => d).filter((d) => (paramOf(p.block, `days${n}`) & (1 << d)) !== 0);
    // 1 is Sunday there
    const numbers = days.map((d) => ((d + 1) % 7) + 1).toSorted((a, b) => a - b);
    if (!setNumbers(mode.get('fDays'), numbers)) return false;
    mode.set(
      'fLogoMode',
      numbers.reduce((bits, d) => bits | (1 << (d - 1)), 0),
    );
    if (!cam.set('fCurrentMode', free)) return false;
    lines.push([...DAY_LETTERS].map((l, d) => (days.includes(d) ? l : '-')).join(''));
    for (const [field, id] of [
      ['fOnTime', `from${n}`],
      ['fOffTime', `to${n}`],
    ] as const) {
      const minutes = paramOf(p.block, id);
      const time = objectOf(cam.get(field));
      // the time of an unused switching stays, nobody sees it
      if (!time?.set('fInactive', minutes < 0)) return false;
      if (minutes >= 0 && !time.set('fTime', minutes * 60_000)) return false;
      lines.push(minutes < 0 ? '--:--' : `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}h`);
    }
  }
  const pulse = p.words.text.split('\n').find((l) => l.startsWith('Pulse'));
  p.words.text = [...lines, ...(pulse ? [pulse] : [])].join('\n');
  return true;
};

const writeYear = (p: Place, id: ParamId): boolean => {
  const own = having(p, 'fStartYear');
  const value = paramOf(p.block, id);
  if (id === 'year1' || id === 'year2') {
    if (!own?.set(id === 'year1' ? 'fStartYear' : 'fEndYear', value)) return false;
  } else if (id === 'from' || id === 'to') {
    const time = objectOf(own?.get(id === 'from' ? 'fOnTime' : 'fOffTime'));
    if (!time?.set('fTime', Math.floor(value / 100) * 256 + (value % 100))) return false;
  } else return false;
  const words = (year: ParamId, date: ParamId): string => {
    const d = paramOf(p.block, date);
    return `${two(paramOf(p.block, year) % 100)}:${two(Math.floor(d / 100))}.${two(d % 100)}`;
  };
  relabel(p.words, 'On', words('year1', 'from'));
  relabel(p.words, 'Off', words('year2', 'to'));
  return true;
};

const writeAstro = (p: Place, id: ParamId): boolean => {
  const value = paramOf(p.block, id);
  const { words } = p;
  const place = (
    {
      lon: ['fLongitude', 'E', 0],
      lat: ['fLatitude', 'N', 1],
      zone: ['fTimeZone', '', 2],
      rise: ['sunriseOffset', '', 3],
      set: ['sunsetOffset', '', 4],
    } as const satisfies Partial<Record<ParamId, readonly [string, string, number]>>
  )[id as 'lon'];
  if (!place) return false;
  const [field, letter, row] = place;
  const own = objectOf(having(p, field)?.get(field));
  let shown = String(value);
  if (letter) {
    // how south and west are kept has not been seen in a file yet
    if (value < 0 || own?.get('dir') !== 0) return false;
    const seconds = Math.round(value * 3600);
    const [degree, minute, second] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
    if (!own.set('degree', degree) || !own.set('minute', minute) || !own.set('second', second)) return false;
    shown = `${letter}${degree}°${minute}'${second}"`;
  } else if (!own?.set('currentValue', value)) return false;
  // the words before the number are in the language of LOGO!Soft Comfort
  words.text = words.text
    .split('\n')
    .map((line, i) =>
      i === row ? line.replace(/^([^:]*: ).*?(\+?)$/, (_, head: string, plus: string) => head + shown + plus) : line,
    )
    .join('\n');
  return true;
};

/** Which sign comes first, second and last, for every way the brackets can stand */
const PRIORITIES = [
  [3, 2, 1],
  [3, 1, 2],
  [2, 3, 1],
  [1, 3, 2],
  [1, 2, 3],
] as const;
const SIGNS = ['+', '-', '*', '/'];
/** "((SF77+SF73)+0)+0", the way it stands under the block */
const formula = (v: readonly string[], signs: readonly string[], order: number): string => {
  const [a, b, c, d] = v;
  const [p, q, r] = signs;
  return (
    [
      `((${a}${p}${b})${q}${c})${r}${d}`,
      `(${a}${p}${b})${q}(${c}${r}${d})`,
      `(${a}${p}(${b}${q}${c}))${r}${d}`,
      `${a}${p}((${b}${q}${c})${r}${d})`,
      `${a}${p}(${b}${q}(${c}${r}${d}))`,
    ][order] ?? ''
  );
};
const VALUES = ['V1', 'V2', 'V3', 'V4'] as const;
const formulaOf = (p: Place, b: LogicBlock): string => {
  const names = VALUES.map((id) => new RegExp(`^${id}\\s*=([^+\\n]*)`, 'm').exec(p.words.text)?.[1] ?? '');
  return formula(
    names,
    (['op1', 'op2', 'op3'] as const).map((id) => SIGNS[paramOf(b, id)] ?? '+'),
    paramOf(b, 'order'),
  );
};

/** Writes one setting. False when it is not known how */
const write = (p: Place, id: ParamId): boolean => {
  const { known, block, words } = p;
  const { type } = known;
  const value = paramOf(block, id);
  const timeField = fieldOf(known.times, id);
  if (timeField) {
    const timer = objectOf(having(p, timeField)?.get(timeField));
    const ms = Math.round(value * 1000);
    const isSameUnit = block.units?.[id] === p.before.units?.[id];
    const shown = timer && writeTime(timer, ms, isSameUnit ? undefined : (block.units?.[id] ?? 's'));
    if (!shown) return false;
    retime(words, Object.keys(known.times ?? {}).indexOf(timeField), shown);
    return true;
  }
  const amountField = fieldOf(known.amounts, id);
  if (amountField) {
    const own = having(p, amountField);
    const holder = amountHolder(objectOf(own?.get(amountField)));
    if (!holder?.set('currentValue', value)) return false;
    const old = paramOf(p.before, id);
    for (const twin of TWINS[type]?.[id] ?? []) if (own?.get(twin) === old) own.set(twin, value);
    const point = numberOf(own?.get('fDecimalPlace')) ?? 0;
    const label = LABELS[id];
    const shown =
      id === 'Res' ? value.toFixed(3) : point > 0 && id !== 'Mq' ? (value / 10 ** point).toFixed(point) : String(value);
    if (label) relabel(words, label, shown);
    return true;
  }
  const countField = fieldOf(known.counts, id);
  if (countField) {
    const own = having(p, countField);
    if (!own?.set(countField, value)) return false;
    for (const twin of TWINS[type]?.[id] ?? []) if (own.get(twin) === paramOf(p.before, id)) own.set(twin, value);
    const label = LABELS[id];
    if (label) relabel(words, label, String(value));
    // the number of pulses stands alone in its row
    else words.text = words.text.replace(/^\d+$/m, String(value));
    return true;
  }
  if (known.hasScale && (id === 'A' || id === 'B')) return writeScale(p);
  switch (type) {
    case 'WEEK':
      return id !== 'pulse' && writeWeek(p);
    case 'YEAR':
      return writeYear(p, id);
    case 'ASTRO':
      return writeAstro(p, id);
    case 'PI': {
      const own = having(p, 'fLoopGain');
      if (id === 'KC') {
        relabel(words, 'KC', decimal(value));
        return objectOf(own?.get('fLoopGain'))?.set('currentValue', value) ?? false;
      }
      if (id !== 'way') return false;
      words.text = words.text.replace(/^Dir\s*=.$/m, `Dir=${value === 1 ? '-' : '+'}`);
      return own?.set('fDirection', value === 1 ? 45 : 43) ?? false;
    }
    case 'MATH': {
      const own = having(p, 'operator');
      if (id === 'hold') return false;
      const signs = (['op1', 'op2', 'op3'] as const).map((s) => paramOf(block, s));
      const first = own?.get('opPRI') ?? null;
      // some files count from 0, others from 1
      const less = Array.isArray(first) && first.includes(0) ? 1 : 0;
      return (
        setNumbers(own?.get('operator') ?? null, signs) &&
        setNumbers(
          first,
          (PRIORITIES[paramOf(block, 'order')] ?? PRIORITIES[0]).map((n) => n - less),
        )
      );
    }
    case 'STOPW':
      words.text = words.text.replace(
        /^TB=\w+?(\+?)$/m,
        (_, plus: string) => `TB=${['10ms', 's', 'm', 'h'][value]}${plus}`,
      );
      return objectOf(having(p, 'fOutputTimeBase')?.get('fOutputTimeBase'))?.set('fTimeBaseKey', value) ?? false;
    case 'TOGGLE':
      if (id !== 'way') return false;
      words.text = words.text.replace(/^(RS|SR)$/m, value === 1 ? 'SR' : 'RS');
      return having(p, 'fPreference')?.set('fPreference', value === 1 ? 'SR' : 'RS') ?? false;
    case 'FILTER': {
      const samples = SAMPLES[value];
      if (samples === undefined) return false;
      relabel(words, 'SN', String(samples));
      return having(p, 'fSampleNumber')?.set('fSampleNumber', samples) ?? false;
    }
    case 'MAXMIN':
      if (id !== 'erase') return false;
      relabel(words, 'ResetMaxMin', String(value === 1));
      return having(p, 'fResetMaxMin')?.set('fResetMaxMin', value === 1) ?? false;
    case 'AVG': {
      const own = having(p, 'samplingTime');
      if (id === 'Sn') {
        relabel(words, 'SN', String(value));
        return objectOf(own?.get('sampleNumber'))?.set('currentValue', value) ?? false;
      }
      // the greatest unit in which the time is a whole number
      const unit = [4, 3, 2, 1].find((u) => value >= (BASE_SECONDS[u] ?? 0) && value % (BASE_SECONDS[u] ?? 1) === 0);
      const base = objectOf(own?.get('samplingTime'));
      if (id !== 'T' || !unit || !base) return false;
      const size = value / (BASE_SECONDS[unit] ?? 1);
      relabel(words, 'ST', `${size}${'?smhd'[unit]}`);
      return base.set('fTime', size) && base.set('fTimeBaseKey', unit);
    }
    case 'SOFTKEY':
      if (id !== 'start') return false;
      relabel(words, 'Switch', value === 1 ? 'on' : 'off');
      return having(p, 'fSwitchState')?.set('fSwitchState', value === 1) ?? false;
    case 'SHIFT': {
      const [reg, bit] = [paramOf(block, 'reg'), paramOf(block, 'bit')];
      const own = having(p, 'fOutputBit');
      relabel(words, 'Q', `S${reg}.${bit}`);
      return (own?.set('fIndex', reg - 1) && own.set('fOutputBit', bit - 1)) ?? false;
    }
    case 'ERROR': {
      const own = having(p, 'fDetectOverflow');
      if (id === 'mode') {
        relabel(words, 'Zero div', value === 1 ? 'N' : 'Y');
        relabel(words, 'Overflow', value === 0 ? 'N' : 'Y');
        return (own?.set('fDetectZeroDivision', value !== 1) && own.set('fDetectOverflow', value !== 0)) ?? false;
      }
      if (id !== 'erase') return false;
      relabel(words, 'Auto Rst', value === 1 ? 'Y' : 'N');
      return own?.set('fAutoResetMode', value === 1) ?? false;
    }
    case 'TEXT':
      if (id !== 'ack') return false;
      words.text = words.text.replace(/^Quit = o\w+$/m, `Quit = ${value === 1 ? 'on' : 'off'}`);
      return having(p, 'fReceipt')?.set('fReceipt', value === 1) ?? false;
    default:
      return false;
  }
};

/**
 * Lets a setting take its value from another block, or from none any more. How a value is reached stands in the file as an
 * item of its own, so an example of one is needed.
 */
const writeReference = (
  p: Place,
  id: ParamId,
  from: JavaObject | undefined,
  file: readonly Item[],
  examples: readonly Item[],
): boolean => {
  const field = fieldOf(p.known.amounts, id);
  const holder = field ? objectOf(having(p, field)?.get(field)) : undefined;
  const label = LABELS[id];
  if (!holder?.fields.has('fReferenceItem') || !label) return false;
  if (!from) {
    relabel(p.words, label, String(paramOf(p.block, id)));
    return put(holder, 'fReferenceItem', null);
  }
  const values = listOf(from.get('fInConnectors')).flatMap((c) => objectOf(c.get('fParameter')) ?? [])[0];
  const isFor = (o: object): o is JavaObject =>
    o instanceof JavaObject && o.name === 'ParameterItem' && objectOf(o.get('fParameterClass'))?.name === values?.name;
  const example = [file, examples].flatMap((all) => [...allItems(all)].filter(isFor))[0];
  if (!values || !example) return false;
  const copier = new Copier(file);
  const old = example.get('fParameter');
  if (old instanceof JavaObject) copier.known.set(old, values);
  const item = copier.copy(example);
  put(item, 'fParameter', values);
  relabel(
    p.words,
    label,
    `${wordsOf(from.get('fBlockNumberPrefix')) || 'B'}${numberOf(from.get('fBlockNumber')) ?? ''}`,
  );
  return put(holder, 'fReferenceItem', item);
};

/** Which settings of a block are different. "same" says whether two of them take their value from the same block */
const changesOf = (now: LogicBlock, before: LogicBlock, same: (id: ParamId) => boolean): LogoChange[] =>
  blockDef(now.type)
    .params.filter((d) => d.id !== 'pins')
    .flatMap(({ id }) => {
      const [from, to] = [paramOf(before, id), paramOf(now, id)];
      // the number behind a value of another block does not matter
      const isSame = same(id) && (Math.abs(from - to) < 1e-9 || now.refs?.[id] !== undefined);
      return isSame ? [] : [{ block: nameOfBlock(now), param: id, from, to }];
    });

/** What the blocks with one name have in common: lines, turned inputs, texts */
const signatures = (p: LogicProgram): Map<string, string> => {
  const names = new Map(p.blocks.map((b) => [b.id, nameOfBlock(b) || b.type]));
  const out = new Map<string, string[]>();
  const add = (id: string, word: string): void => {
    const name = names.get(id) ?? '';
    out.set(name, [...(out.get(name) ?? []), word]);
  };
  for (const b of p.blocks) {
    add(b.id, `type ${b.type}`);
    for (const pin of b.not ?? []) add(b.id, `not ${pin}`);
    for (const [kind, text] of Object.entries({ text: b.text, note: b.note, comment: b.comment?.text }))
      if (text?.trim()) add(b.id, `${kind} ${text.trim()}`);
  }
  for (const w of p.wires) add(w.to, `${w.pin}<${names.get(w.from)}`);
  return new Map([...out].map(([name, all]) => [name, [...new Set(all)].toSorted().join('\n')]));
};

const titleOf = (b: LogicBlock): string => nameOfBlock(b) || blockDef(b.type).code;

/**
 * The program as a file for LOGO!Soft Comfort. "original" is the file it came from, "parts" holds examples of all blocks
 * (logoParts.json). Undefined when the file is not the one it came from.
 */
export const writeLogo = (
  original: Uint8Array | undefined,
  wanted: LogicProgram,
  parts: Uint8Array,
): LogoSaved | undefined => {
  const first = original && readJavaStream(original);
  const old = first && programFrom(first, 'en');
  if (typeof old === 'string') return undefined;
  const examples = readJavaStream(parts);
  const isDrawn = isDrawnOver(old, wanted);
  const program = isDrawn ? fitted(wanted) : wanted;
  const drawing = isDrawn ? drawProgram(first, old, program, examples) : undefined;
  const stream = drawing?.stream ?? first;
  if (!stream) return undefined;
  const base = drawing ? programFrom(stream as JavaValue[], 'en') : old;
  if (!base || typeof base === 'string') return undefined;
  const sources = drawing?.sources ?? base.sources;
  const idThere = new Map([...base.sources].map(([id, o]) => [o, id]));
  /** The same block in the file */
  const there = (id: string | undefined): string | undefined => idThere.get(sources.get(id ?? '') as JavaObject);
  const before = new Map(base.program.blocks.map((b) => [b.id, b]));
  const figures = new Map(
    base.figures.flatMap((f) => (f.name === 'BlockFigure' ? [[f.get('fBlock'), f] as const] : [])),
  );
  const oldIds = new Map(old?.program.blocks.map((b) => [b.id, b]));
  const written: { readonly change: LogoChange; readonly id: string }[] = [];
  const done = new Set<JavaObject>();
  for (const b of program.blocks) {
    const source = sources.get(b.id);
    const was = before.get(there(b.id) ?? '');
    if (!source || !was || done.has(source)) continue;
    done.add(source);
    if (b.type === 'TEXT' && (b.text ?? '') !== (was.text ?? '')) writeMessage(source, b.text ?? '', was.text ?? '');
    const isSame = (id: ParamId): boolean => there(b.refs?.[id]) === was.refs?.[id];
    const changes = changesOf(b, was, isSame);
    const known = LOGO_CLASSES[source.name];
    if (changes.length === 0) continue;
    written.push(...changes.map((change) => ({ change, id: b.id })));
    if (!known) continue;
    const place: Place = {
      known,
      settings: parametersOf(source),
      block: b,
      before: was,
      words: wordsUnder(figures.get(source)),
    };
    const oldFormula = b.type === 'MATH' ? formulaOf(place, was) : '';
    for (const { param } of changes) {
      const from = b.refs?.[param];
      if (!from) write(place, param);
      if (!isSame(param)) writeReference(place, param, from ? sources.get(from) : undefined, stream, examples);
    }
    if (oldFormula) place.words.text = place.words.text.replace(oldFormula, formulaOf(place, b));
    putWords(place.words);
  }

  if (drawing || written.some((w) => w.change.param === 'reg'))
    countRegisters(objectOf(at(objectOf(stream.at(-1) as JavaValue), 'fWiringDiagram')));
  const bytes = writeJavaStream(stream);
  // the proof: opened again, the file has to give the same program
  const again = programFrom(readJavaStream(bytes), 'en');
  const back = new Map(typeof again === 'string' ? [] : again.program.blocks.map((b) => [b.id, b]));
  const now = new Map(program.blocks.map((b) => [b.id, b]));
  const isThere = ({ change, id }: (typeof written)[number]): boolean => {
    const [here, b] = [now.get(id), back.get(there(id) ?? '')];
    const from = here?.refs?.[change.param];
    if (!b || there(from) !== b.refs?.[change.param]) return false;
    return from !== undefined || Math.abs(paramOf(b, change.param) - change.to) < 1e-9;
  };
  const [want, got] = [program, typeof again === 'string' ? undefined : again.program].map((p) => p && signatures(p));
  const different = drawing
    ? [...new Set([...(want?.keys() ?? []), ...(got?.keys() ?? [])])].filter((n) => want?.get(n) !== got?.get(n))
    : [];
  const isNewBlock = (b: LogicBlock | undefined): boolean => b !== undefined && oldIds.get(b.id)?.type !== b.type;
  const added = program.blocks.filter(isNewBlock);
  const touched = original
    ? program.blocks.filter((b) => {
        const was = oldIds.get(b.id);
        return was && old && !isNewBlock(b) && linesOf(program, b) !== linesOf(old.program, was);
      })
    : [];
  const unique = (list: readonly string[]): string[] => [...new Set(list)].filter((n) => !different.includes(n));
  return {
    bytes,
    // the settings of a new block are not listed one by one
    written: written.filter((w) => isThere(w) && !isNewBlock(now.get(w.id))).map((w) => w.change),
    missed: written.filter((w) => !isThere(w) && sources.has(w.id)).map((w) => w.change),
    added: unique(added.map(titleOf)),
    removed: [...oldIds.values()].filter((b) => now.get(b.id)?.type !== b.type).map(titleOf),
    changed: unique(touched.map(titleOf)),
    drawn: different,
    isNew: drawing?.isNew ?? false,
  };
};

const linesOf = (p: LogicProgram, b: LogicBlock): string =>
  JSON.stringify([
    p.wires
      .filter((w) => w.to === b.id)
      .map((w) => `${w.pin}<${w.from}`)
      .toSorted(),
    [...(b.not ?? [])].toSorted(),
    b.n,
    b.text ?? '',
    b.note ?? '',
    b.comment?.text ?? '',
    b.x,
    b.y,
  ]);

/** Everything of the block that is shown in LOGO!Soft Comfort, for the tests */
export const shownWords = (figure: JavaObject): string => wordsOf(at(wordsUnder(figure).figures[0], 'fWholeText'));
