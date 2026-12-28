import { curveLetter } from '../catalog/choices.ts';
import { findPart } from '../catalog/index.ts';
import { isContinuation, isWireMark } from '../catalog/links.ts';
import { isModule, moduleBody } from '../catalog/module.ts';
import type { FieldId } from '../catalog/types.ts';
import { ACTUATOR_WIDTH, bodyEdges } from '../catalog/valve.ts';
import { type Box, type Point, transformPoint, UNIT_MM } from '../geometry.ts';
import { translate } from '../i18n/index.ts';
import type { Lang } from '../i18n/lang.ts';
import { isCylinder, sensorsOf } from './links.ts';
import { portLabels } from './names.ts';
import { bodyOf, partBox, portsOf, valveOf } from './parts.ts';
import { type DrawItem, FAINT, type TextItem, text, thin } from './shapes.ts';
import { sheetAt, sheetsOf } from './sheet.ts';
import type { Circuit, PlacedPart } from './types.ts';
import { fromBar, type PressureUnit, pressureName } from './units.ts';
import { wireMarkTexts, wireUnder } from './wires.ts';

/* Everything written on the sheet beside the symbols: names, values, port numbers, marks of limit switches */

export interface LabelOptions {
  readonly lang: Lang;
  readonly names: boolean;
  readonly portLabels: boolean;
  readonly unit?: PressureUnit;
  /** The program shows "→ Sheet 2" itself, as a link that can be clicked */
  readonly links?: boolean;
}

const DECIMAL: Readonly<Record<Lang, string>> = { en: '.', ru: ',', et: ',' };
export const formatNumber = (value: number, lang: Lang): string => String(value).replace('.', DECIMAL[lang]);

const UNITS: Readonly<Record<FieldId, Readonly<Record<Lang, string>>>> = {
  pressureBar: { en: 'bar', ru: 'бар', et: 'bar' },
  strokeMm: { en: 'mm', ru: 'мм', et: 'mm' },
  startPct: { en: '%', ru: '%', et: '%' },
  pistonMm: { en: 'mm', ru: 'мм', et: 'mm' },
  rodMm: { en: 'mm', ru: 'мм', et: 'mm' },
  loadKg: { en: 'kg', ru: 'кг', et: 'kg' },
  delayS: { en: 's', ru: 'с', et: 's' },
  count: { en: '', ru: '', et: '' },
  openingPct: { en: '%', ru: '%', et: '%' },
  positionPct: { en: '%', ru: '%', et: '%' },
  actsOn: { en: '', ru: '', et: '' },
  lampColour: { en: '', ru: '', et: '' },
  flowLpm: { en: 'l/min', ru: 'л/мин', et: 'l/min' },
  volumeL: { en: 'l', ru: 'л', et: 'l' },
  phaseV: { en: 'V', ru: 'В', et: 'V' },
  breakerA: { en: 'A', ru: 'А', et: 'A' },
  curve: { en: '', ru: '', et: '' },
  leakDelay: { en: '', ru: '', et: '' },
  neutralSide: { en: '', ru: '', et: '' },
  leakMA: { en: 'mA', ru: 'мА', et: 'mA' },
  setA: { en: 'A', ru: 'А', et: 'A' },
  coilV: { en: 'V', ru: 'В', et: 'V' },
  powerKw: { en: 'kW', ru: 'кВт', et: 'kW' },
  motorA: { en: 'A', ru: 'А', et: 'A' },
  loadPct: { en: '%', ru: '%', et: '%' },
  syncRpm: { en: 'rpm', ru: 'об/мин', et: 'p/min' },
  powerW: { en: 'W', ru: 'Вт', et: 'W' },
  primaryV: { en: 'V', ru: 'В', et: 'V' },
  outV: { en: 'V', ru: 'В', et: 'V' },
  maxA: { en: 'A', ru: 'А', et: 'A' },
  faultOhm: { en: 'Ω', ru: 'Ом', et: 'Ω' },
  vacuumBar: { en: 'bar', ru: 'бар', et: 'bar' },
  wave: { en: '', ru: '', et: '' },
  freqHz: { en: 'Hz', ru: 'Гц', et: 'Hz' },
  ampV: { en: 'V', ru: 'В', et: 'V' },
  offsetV: { en: 'V', ru: 'В', et: 'V' },
  set1V: { en: 'V', ru: 'В', et: 'V' },
  set2V: { en: 'V', ru: 'В', et: 'V' },
  set3V: { en: 'V', ru: 'В', et: 'V' },
  rampS: { en: 's', ru: 'с', et: 's' },
  rangeBar: { en: 'bar', ru: 'бар', et: 'bar' },
  rangeLpm: { en: 'l/min', ru: 'л/мин', et: 'l/min' },
  inputs: { en: '', ru: '', et: '' },
  outputs: { en: '', ru: '', et: '' },
  analogInputs: { en: '', ru: '', et: '' },
  analogOutputs: { en: '', ru: '', et: '' },
};
export const unitOf = (field: FieldId, lang: Lang): string => UNITS[field][lang];

/** Values worth seeing on paper: pressure, time, count. The rest is in the list of settings */
const SHOWN: readonly FieldId[] = ['pressureBar', 'delayS', 'count'];

const withUnit = (part: PlacedPart, field: FieldId, lang: Lang, unit: PressureUnit = 'bar'): string =>
  field === 'pressureBar'
    ? `${formatNumber(fromBar(part.fields.pressureBar ?? 0, unit), lang)} ${pressureName(unit, lang)}`
    : `${formatNumber(part.fields[field] ?? 0, lang)} ${unitOf(field, lang)}`.trim();

/** C16, 30 mA on a breaker, 1,5 kW, 3,4 A on a motor: what a drawing of the mains shows beside the name */
const ratings = (part: PlacedPart, lang: Lang): string[] => {
  const { breakerA, curve, leakMA, leakDelay, setA, powerKw, powerW, coilV, primaryV } = part.fields;
  const has = (value: number | undefined, field: FieldId): string[] => (value ? [withUnit(part, field, lang)] : []);
  return [
    ...(breakerA && curve ? [`${curveLetter(curve)}${breakerA}`] : has(breakerA, 'breakerA')),
    ...(leakMA && leakDelay ? [`${withUnit(part, 'leakMA', lang)} S`] : has(leakMA, 'leakMA')),
    ...has(setA, 'setA'),
    ...has(powerKw, 'powerKw'),
    ...has(powerW, 'powerW'),
    ...has(coilV, 'coilV'),
    ...(primaryV ? [`${primaryV}/${withUnit(part, 'outV', lang)}`] : []),
  ];
};

export const valueText = (part: PlacedPart, lang: Lang, unit: PressureUnit = 'bar'): string =>
  [
    ...SHOWN.filter((f) => part.fields[f] !== undefined).map((f) => withUnit(part, f, lang, unit)),
    ...ratings(part, lang),
  ].join(', ');

/** How small and how large the user can make the names and numbers, percent */
export const TEXT_PCT = { least: 50, usual: 100, most: 500 } as const;

/** What the names and numbers of a part are multiplied by */
export const textScale = (circuit: Pick<Circuit, 'textPct'>, part: PlacedPart): number =>
  (part.textPct ?? circuit.textPct ?? TEXT_PCT.usual) / 100;

/** Parts of a circuit and the size of the names on it */
type Named = Pick<Circuit, 'parts' | 'textPct'>;

export const NAME_MM = 3.4;
const PORT_MM = 2.3;
const COIL_MM = 2.6;

/** Where the name of a part stands */
export const namePlace = (
  circuit: Named,
  part: PlacedPart,
): Point & { readonly anchor: 'start' | 'end' | 'middle' } => {
  const k = textScale(circuit, part);
  // a name beside the symbol grows up and down alike
  const beside = part.y + 1.2 * k;
  const box = partBox(part);
  const valve = valveOf(part);
  if (isModule(part.type)) return { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 - 0.4, anchor: 'middle' };
  if (valve && part.rotation % 180 === 0) {
    const body = bodyOf(part);
    const [left, right] = bodyEdges(valve);
    const half = (part.mirrored ? -left : right) * UNIT_MM;
    const tall = valve.left.includes('sprs') || valve.right.includes('sprs');
    return {
      x: part.x + half + (tall ? -1 : 1), // above the name of the solenoid, which grows too
      y: part.y - 6.2 - 2.4 * Math.max(0, k - 1),
      anchor: body && tall ? 'end' : 'start',
    };
  }
  const ports = portsOf(part);
  if (isCylinder(part) && part.rotation % 180 !== 0) {
    // the rod goes up and down, so the name stands beside the barrel, away from the tubes
    const right = ports.some((p) => p.dir === 'l');
    return { x: right ? box.x1 + 1.2 : box.x0 - 1, y: beside, anchor: right ? 'start' : 'end' };
  }
  const vertical =
    ports.some((p) => p.dir === 'u') || (part.type.startsWith('el.') && ports.some((p) => p.dir === 'd'));
  if (vertical) {
    // beside the symbol, on the side that has no ports
    const right = ports.some((p) => p.dir === 'r');
    const left = { x: box.x0 - 1, y: beside, anchor: 'end' } as const;
    if (right && !ports.some((p) => p.dir === 'l')) return left;
    // lines on both sides: the name stands above, beside the upper one
    if (right) return { x: part.x + 4, y: box.y0 - 0.2, anchor: 'start' };
    // a neighbour on the right pushes the name to the left, if there is room
    const width = part.name.length * NAME_MM * k * 0.66;
    const taken = (x0: number): boolean =>
      circuit.parts.some((p) => {
        const b = partBox(p);
        return p.id !== part.id && b.x0 < x0 + width && b.x1 > x0 && b.y0 < part.y + 1.2 && b.y1 > part.y - 2;
      });
    if (taken(box.x1 + 1.2) && !taken(box.x0 - 1 - width)) return left;
    return { x: box.x1 + 1.2, y: beside, anchor: 'start' };
  }
  return { x: box.x0, y: box.y0 - 1.4, anchor: 'start' };
};

/** Place the name and the value of an electrical part take. The language changes it only a little */
export const nameBox = (circuit: Named, part: PlacedPart): Box => {
  const at = namePlace(circuit, part);
  const value = valueText(part, 'en');
  const k = textScale(circuit, part);
  const width = Math.max(part.name.length * NAME_MM * 0.62, value.length * 2.9 * 0.55) * k;
  const x0 = at.anchor === 'end' ? at.x - width : at.x;
  return { x0, x1: x0 + width, y0: at.y - 2.6 * k, y1: at.y + (value ? 4.4 : 0.6) * k };
};

/** Symbols with short leads: there is no room beside them, so the number stands at the line that comes to the port */
const SHORT_LEADS =
  /^oil\.(single|double)-acting-cylinder|proportional-[45]-3-way|back-pressure|pneumatic-timer|time-delay-valve|air\.pressure-sequence|two-hand|vacuum-actuator/;

/** +24V, I1, Q1 in the cells of a logic module. They stay upright when it is turned */
export const terminalTexts = (part: PlacedPart): TextItem[] =>
  moduleBody(part.fields).names.map(({ name, x, y }) => {
    const p = transformPoint({ x, y }, part.rotation, part.mirrored);
    const size = name.length > 3 ? 1.7 : 2.2;
    return text(part.x + p.x, part.y + p.y + size * 0.36, name, size, true, 'middle');
  });

export const portTexts = (circuit: Circuit, part: PlacedPart): TextItem[] => {
  const labels = portLabels(circuit, part);
  const ports = portsOf(part);
  // ports one grid step apart: the number is a little smaller and stands closer, clear of the next line
  const isTight = ports.some((p) =>
    ports.some((q) => p.dir === q.dir && p.y === q.y && Math.abs(p.x - q.x - 2.5) < 0.1),
  );
  const k = textScale(circuit, part);
  const [size, gap] = isTight ? [2 * k, 0.6] : [PORT_MM * k, 1.1];
  // a larger number grows away from the symbol
  const more = 1.65 * (k - 1);
  return ports
    .filter((p) => labels[p.id])
    .map((p) => {
      const value = labels[p.id] ?? '';
      const out = SHORT_LEADS.test(part.type);
      // clear of the line and of the symbol: a digit is 1.65 mm high
      if (p.dir === 'u') return text(p.x + gap, p.y + (out ? -0.5 : 1.6), value, size, false);
      if (p.dir === 'd') return text(p.x + gap, p.y + (out ? 2.1 + more : 0.1), value, size, false);
      const isLeft = p.dir === 'l';
      const x = out ? p.x + (isLeft ? -0.4 : 0.4) : p.x;
      return text(x, p.y - 1, value, size, false, isLeft === out ? 'end' : 'start');
    });
};

/** "→ Sheet 2" at a line that goes on there */
const otherSheet = (circuit: Circuit, part: PlacedPart, lang: Lang): string => {
  const own = sheetAt(circuit, part.x);
  const others = circuit.parts.filter((p) => p.id !== part.id && p.type === part.type && p.name === part.name);
  const ids = new Set(others.map((p) => sheetAt(circuit, p.x)).filter((id) => id !== own));
  return sheetsOf(circuit)
    .filter((s) => ids.has(s.id))
    .map((s) => `→ ${s.name || translate(lang, 'sheetNumber', s.number)}`)
    .join(', ');
};

export const partTexts = (circuit: Circuit, part: PlacedPart, o: LabelOptions): TextItem[] => {
  const out: TextItem[] = o.portLabels ? portTexts(circuit, part) : [];
  if (!o.names) return out;
  const k = textScale(circuit, part);
  if (isWireMark(part.type)) {
    // right of a wire that goes down, above one that goes across
    const upright = wireUnder(circuit, part)?.isUpright ?? true;
    const rows = wireMarkTexts(circuit, part, o.lang);
    return rows.map((row, i) =>
      upright
        ? text(part.x + 1.9, part.y - 0.6 + i * 3.2 * k, row, 2.7 * k, false)
        : text(part.x + 1.9, part.y - 1.4 - (rows.length - 1 - i) * 3.1 * k, row, 2.7 * k, false),
    );
  }
  if (isModule(part.type)) {
    const b = partBox(part);
    const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const title = findPart(part.type)?.names[o.lang].toLowerCase() ?? '';
    out.push(text(x, y - 0.4, part.name, NAME_MM * k, true, 'middle'));
    // a small module has room for the name alone
    if (b.x1 - b.x0 > 24) out.push(text(x, y + 3, title, 2.4 * k, false, 'middle', FAINT));
    return out;
  }
  const at = namePlace(circuit, part);
  const value = isContinuation(part.type)
    ? o.links
      ? ''
      : otherSheet(circuit, part, o.lang)
    : valueText(part, o.lang, o.unit);
  if (part.name) out.push(text(at.x, at.y, part.name, NAME_MM * k, true, at.anchor));
  if (value && part.name) {
    // the value stands after the name, or under it when the name is beside the symbol
    const above = at.y < partBox(part).y0 && at.anchor === 'start';
    const x = above ? at.x + (part.name.length * NAME_MM * 0.66 + 1.4) * k : at.x;
    out.push(text(x, above ? at.y : at.y + (NAME_MM + 0.2) * k, value, 2.9 * k, false, at.anchor, FAINT));
  }
  return out;
};

/** 1M1 above a solenoid: the coil in the electrical circuit has the same name */
export const coilTexts = (circuit: Pick<Circuit, 'textPct'>, part: PlacedPart): TextItem[] => {
  const k = textScale(circuit, part);
  const size = COIL_MM * k;
  const moves = bodyOf(part)?.moves;
  if (part.coils?.left && !valveOf(part)) {
    // the solenoid of a pump stands on its left
    const p = transformPoint({ x: -34 * UNIT_MM, y: -12 * UNIT_MM }, part.rotation, part.mirrored);
    return [text(part.x + p.x, part.y + p.y, part.coils.left, size, false, 'middle')];
  }
  if (moves?.kind !== 'valve' || !part.coils) return [];
  const flat = part.rotation % 180 === 0;
  return (['left', 'right'] as const).flatMap((side) => {
    const name = part.coils?.[side];
    const piece = moves[side].find((p) => p.kind === 'sol' || p.kind === 'prop');
    if (!name || !piece) return [];
    const wide = piece.sign * ACTUATOR_WIDTH[piece.kind] * piece.k;
    if (piece.k < 1) {
      // several controls one above another: the name stands beside its own one
      const end = transformPoint(
        { x: (piece.edge + wide + piece.sign * 2.4) * UNIT_MM, y: piece.y * UNIT_MM },
        part.rotation,
        part.mirrored,
      );
      const [ex, ey] = [part.x + end.x, part.y + end.y];
      const anchor = !flat ? 'middle' : ex < part.x ? 'end' : 'start';
      return [text(ex, ey + 0.9 * k, name, size, false, anchor)];
    }
    const middle = piece.edge + wide / 2;
    const p = transformPoint({ x: middle * UNIT_MM, y: piece.y * UNIT_MM }, part.rotation, part.mirrored);
    const [x, y] = [part.x + p.x, part.y + p.y];
    // a centring spring takes the place above, then the name goes under the solenoid
    const below = piece.y !== 0 && part.rotation === 0;
    return flat
      ? [text(x, below ? y + 2.8 + 1.8 * k : y - 3, name, size, false, 'middle')]
      : [text(x + 3, y + k, name, size, false, 'start')];
  });
};

/** Mark above the rod where one or several limit switches stand */
export interface Mark {
  readonly pct: number;
  readonly names: readonly string[];
  /** Sensors behind the last name: one switch can be drawn as several contacts */
  readonly ids: readonly string[];
  /** Stroke of the mark and place of its names */
  readonly from: Point;
  readonly to: Point;
  readonly text: Point;
}

/** Place on the sheet of a point given in units of the symbol */
const onSheet = (part: PlacedPart, x: number, y: number): Point => {
  const p = transformPoint({ x: x * UNIT_MM, y: y * UNIT_MM }, part.rotation, part.mirrored);
  return { x: part.x + p.x, y: part.y + p.y };
};

export const marksOf = (circuit: Named, cylinder: PlacedPart): Mark[] => {
  const moves = bodyOf(cylinder)?.moves;
  if (moves?.kind !== 'cylinder') return [];
  const places = new Map<number, Map<string, string[]>>();
  for (const s of sensorsOf(circuit.parts, cylinder)) {
    if (!s.name) continue;
    const pct = s.fields.positionPct ?? 0;
    const names = places.get(pct) ?? new Map<string, string[]>();
    names.set(s.name, [...(names.get(s.name) ?? []), s.id]);
    places.set(pct, names);
  }
  const k = textScale(circuit, cylinder);
  let level = 0;
  let last = -Infinity;
  return [...places]
    .toSorted(([a], [b]) => a - b)
    .map(([pct, found]) => {
      const names = [...found.keys()];
      const x = moves.tip + moves.from + ((moves.to - moves.from) * pct) / 100;
      const width = (names.join(', ').length * COIL_MM * k * 0.6) / UNIT_MM;
      // names of neighbours do not run into each other: every second one stands higher
      level = x - width / 2 < last + 2 ? 1 - level : 0;
      last = x + width / 2;
      const top = moves.top - 4 - level * 7.5 * k;
      return {
        pct,
        names,
        ids: [...found.values()].at(-1) ?? [],
        from: onSheet(cylinder, x, moves.top + 2),
        to: onSheet(cylinder, x, top),
        text: onSheet(cylinder, x, top - 1.8),
      };
    });
};

export const markItems = (circuit: Named, cylinder: PlacedPart): DrawItem[] =>
  marksOf(circuit, cylinder).flatMap(({ names, from, to, text: t }) => {
    const side = cylinder.rotation % 180 !== 0;
    const anchor = side ? (t.x > from.x ? 'start' : 'end') : 'middle';
    return [
      thin(`M${from.x} ${from.y}L${to.x} ${to.y}`),
      text(t.x, side ? t.y + 1 : t.y, names.join(', '), COIL_MM * textScale(circuit, cylinder), false, anchor),
    ];
  });

/** The way a limit switch can be moved along a cylinder: from the rod in to the rod out, at the height of the marks */
export const strokeLine = (cylinder: PlacedPart): readonly [Point, Point] | undefined => {
  const moves = bodyOf(cylinder)?.moves;
  if (moves?.kind !== 'cylinder') return undefined;
  const y = moves.top + 2;
  return [onSheet(cylinder, moves.tip + moves.from, y), onSheet(cylinder, moves.tip + moves.to, y)];
};

/** Part of the stroke a point on the sheet stands at, in steps of 5 % */
export const strokeAt = (cylinder: PlacedPart, p: Point): number => {
  const moves = bodyOf(cylinder)?.moves;
  if (moves?.kind !== 'cylinder') return 0;
  const [a, b] = [onSheet(cylinder, moves.from, 0), onSheet(cylinder, moves.to, 0)];
  const start = onSheet(cylinder, moves.tip + moves.from, 0);
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const share = ((p.x - start.x) * dx + (p.y - start.y) * dy) / (dx * dx + dy * dy || 1);
  return Math.min(100, Math.max(0, Math.round(share * 20) * 5));
};
