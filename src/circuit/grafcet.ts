import type { Draft } from 'immer';
import type { Point } from '../geometry.ts';
import { type Lang, translate } from '../i18n/index.ts';
import { newId } from './edit.ts';
import { cylinderOf, isCylinder, isSensor, solenoidSides } from './links.ts';
import { netsOf, portKey } from './nets.ts';
import { portsOf, valveOf } from './parts.ts';
import { type DrawItem, FAINT, INK, text } from './shapes.ts';
import type { Circuit, Grafcet, GrafcetAction, GrafcetStep, GrafcetTerm, PlacedPart } from './types.ts';

/*
 * GRAFCET (IEC 60848): what a machine does step by step. One chart per circuit: a row of steps, after each one a
 * condition, and the last condition leads back. It switches solenoids by their names and watches buttons and rods.
 */

// ---- what a chart can use ----------------------------------------------------------

/** Buttons, switches and sensors with contacts: a condition asks whether they are operated */
const INPUTS =
  /^el\.(pushbutton|detent-switch|emergency-stop|limit-switch|reed-contact|.*-proximity-switch|pressure-sensor-electrical-part|pneumatic-electric-converter)/;
export const isInput = (part: Pick<PlacedPart, 'type'>): boolean => INPUTS.test(part.type);
const isPushed = (type: string): boolean => /^el\.(pushbutton|detent-switch|emergency-stop)/.test(type);

const byName = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true });
const unique = (names: readonly string[]): string[] => [...new Set(names.filter(Boolean))].toSorted(byName);

/** Solenoids of the valves, by name */
export const coilsOf = (circuit: Pick<Circuit, 'parts'>): string[] =>
  unique(circuit.parts.flatMap((p) => solenoidSides(p).map((side) => p.coils?.[side] ?? '')));

export interface Inputs {
  /** Buttons that are drawn, and those only the chart knows */
  readonly buttons: readonly string[];
  /** Limit switches and other sensors that are drawn, each one with a part that has its name */
  readonly sensors: readonly PlacedPart[];
  readonly cylinders: readonly PlacedPart[];
}

const termsOf = (g: Grafcet | undefined): GrafcetTerm[] => g?.steps.flatMap((s) => s.when.terms) ?? [];

/** Buttons of the chart that are not drawn in the electrical circuit: they stand only in the row under the sheet */
export const ownButtons = (circuit: Pick<Circuit, 'parts' | 'grafcet'>): string[] => {
  const drawn = new Set(circuit.parts.filter(isInput).map((p) => p.name));
  return unique(termsOf(circuit.grafcet).flatMap((t) => (t.kind === 'input' && !drawn.has(t.name) ? [t.name] : [])));
};

export const inputsOf = (circuit: Circuit): Inputs => {
  const drawn = circuit.parts.filter((p) => isInput(p) && p.name);
  const sensors = drawn.filter((p) => !isPushed(p.type));
  return {
    buttons: unique([...drawn.filter((p) => isPushed(p.type)).map((p) => p.name), ...ownButtons(circuit)]),
    sensors: [...new Map(sensors.map((p) => [p.name, p])).values()].toSorted((a, b) => byName(a.name, b.name)),
    cylinders: circuit.parts.filter(isCylinder).toSorted((a, b) => byName(a.name, b.name)),
  };
};

/** The part under the finger for a button that is not drawn */
export const buttonPart = (name: string): PlacedPart => ({
  id: `grafcet:${name}`,
  type: 'el.pushbutton-make',
  x: 0,
  y: 0,
  rotation: 0,
  mirrored: false,
  name,
  fields: {},
});

// ---- changes -----------------------------------------------------------------------

const newStep = (actions: GrafcetAction[] = [], terms: GrafcetTerm[] = []): Draft<GrafcetStep> => ({
  id: newId('g'),
  actions,
  when: { join: 'and', terms },
});

/** A new chart: it waits for a button, then switches the first solenoid on */
export const addGrafcet = (d: Draft<Circuit>): void => {
  if (d.grafcet) return;
  const circuit = d as Circuit;
  const [button = 'S1'] = inputsOf(circuit).buttons;
  const [coil] = coilsOf(circuit);
  const first = newStep([], [{ kind: 'input', name: button }]);
  d.grafcet = { steps: [first, newStep(coil ? [{ coil, mode: 'while' }] : [])], back: first.id };
};

/** A step behind the one with this id, or at the end */
export const addStep = (d: Draft<Circuit>, after?: string): string => {
  const g = d.grafcet;
  if (!g) return '';
  const step = newStep();
  const at = g.steps.findIndex((s) => s.id === after);
  g.steps.splice(at < 0 ? g.steps.length : at + 1, 0, step);
  return step.id;
};

/** The last step cannot be removed: remove the whole chart */
export const removeStep = (d: Draft<Circuit>, id: string): void => {
  const g = d.grafcet;
  if (!g || g.steps.length < 2) return;
  g.steps = g.steps.filter((s) => s.id !== id);
  if (g.back === id) g.back = g.steps[0]?.id ?? '';
};

export const moveStep = (d: Draft<Circuit>, id: string, by: 1 | -1): void => {
  const g = d.grafcet;
  const from = g?.steps.findIndex((s) => s.id === id) ?? -1;
  const to = from + by;
  if (!g || from < 0 || to < 0 || to >= g.steps.length) return;
  const [step] = g.steps.splice(from, 1);
  if (step) g.steps.splice(to, 0, step);
};

// ---- words -------------------------------------------------------------------------

const seconds = (value: number, lang: Lang): string =>
  `${value.toLocaleString(lang, { maximumFractionDigits: 2 })} ${translate(lang, 'secondsShort')}`;

/** "1B2", "1A1+", "3 s". A line above a name in the standard is written as "¬" here */
export const termText = (circuit: Pick<Circuit, 'parts'>, term: GrafcetTerm, lang: Lang): string => {
  if (term.kind === 'time') return seconds(term.seconds, lang);
  const not = term.not ? '¬' : '';
  if (term.kind === 'input') return not + term.name;
  const cylinder = circuit.parts.find((p) => p.id === term.cylinder);
  return `${not}${cylinder?.name ?? '?'}${term.out ? '+' : '−'}`;
};

export const whenText = (circuit: Pick<Circuit, 'parts'>, step: GrafcetStep, lang: Lang): string =>
  step.when.terms.map((term) => termText(circuit, term, lang)).join(step.when.join === 'and' ? ' · ' : ' + ');

/** What a condition of one thing means: "1A1 is extended" */
export const termNote = (circuit: Circuit, term: GrafcetTerm, lang: Lang): string => {
  if (term.kind === 'time') return translate(lang, 'afterStepStart');
  if (term.not) return translate(lang, 'termNot');
  if (term.kind === 'rod') {
    const name = circuit.parts.find((p) => p.id === term.cylinder)?.name ?? '?';
    return translate(lang, term.out ? 'isExtended' : 'isRetracted', name);
  }
  const part = circuit.parts.find((p) => p.name === term.name && isInput(p));
  if (!part || isPushed(part.type)) return translate(lang, 'isPressed');
  const cylinder = isSensor(part) ? cylinderOf(circuit.parts, part) : undefined;
  if (!cylinder) return translate(lang, 'isOperated');
  const place = part.fields.positionPct ?? 100;
  if (place === 0 || place === 100) return translate(lang, place === 100 ? 'isExtended' : 'isRetracted', cylinder.name);
  return translate(lang, 'isAtPlace', cylinder.name, place);
};

/** Parts air goes through on its way from a valve to a cylinder */
const PASSES = /throttle|orifice|check-valve|quick-exhaust|flow-control/;

/** What a solenoid does with a cylinder: found along the tubes from the valve */
const motionOfCoil = (circuit: Circuit, coil: string): { cylinder: PlacedPart; out: boolean } | undefined => {
  for (const valve of circuit.parts) {
    const spec = valveOf(valve);
    const side = solenoidSides(valve).find((s) => valve.coils?.[s] === coil);
    if (!spec || !side) continue;
    const cell = side === 'left' ? spec.cells[0] : spec.cells.at(-1);
    const way = cell?.split(' ').find((flow) => /\d[<>]+\d/.test(flow) && flow.includes('1'));
    const to = way?.match(/\d/g)?.find((port) => port !== '1');
    if (!to) continue;
    const nets = netsOf(circuit);
    const seen = new Set<string>();
    const queue = [portKey(valve.id, to)];
    for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
      const net = nets.find((n) => n.ends.includes(key));
      for (const end of net?.ends ?? []) {
        if (seen.has(end)) continue;
        seen.add(end);
        const part = circuit.parts.find((p) => portsOf(p).some((q) => portKey(p.id, q.id) === end));
        if (!part) continue;
        if (isCylinder(part)) {
          const ports = portsOf({ ...part, rotation: 0, mirrored: false, x: 0, y: 0 }).toSorted((a, b) => a.x - b.x);
          const isFirst = end === portKey(part.id, ports[0]?.id ?? '');
          return { cylinder: part, out: isFirst && !part.type.includes('spring-in-piston-chamber') };
        }
        if (PASSES.test(part.type)) for (const q of portsOf(part)) queue.push(portKey(part.id, q.id));
      }
    }
  }
  return undefined;
};

export const coilNote = (circuit: Circuit, coil: string, lang: Lang): string => {
  const motion = motionOfCoil(circuit, coil);
  return motion ? translate(lang, motion.out ? 'extends' : 'retracts', motion.cylinder.name) : '';
};

const actionText = ({ coil, mode }: GrafcetAction): string =>
  mode === 'while' ? coil : `${coil} := ${mode === 'set' ? 1 : 0}`;

// ---- drawing -----------------------------------------------------------------------

/** Steps in one column; the next ones begin a column to the right */
const PER_COLUMN = 8;
const [TOP_MM, PITCH_MM, STEP_MM] = [24, 31, 13];
const [LEFT_MM, COLUMN_MM, GUTTER_MM] = [46, 118, 24];
/** Boxes of actions: how wide a letter is, and the smallest box */
const [LETTER_MM, ACTION_MM, NOTE_MM] = [2.9, 24, 3.3];

export interface GrafcetPlace {
  readonly step: GrafcetStep;
  readonly number: number;
  /** Middle of the upper edge of the step */
  readonly at: Point;
  /** Height of the condition below it */
  readonly whenY: number;
}

export interface GrafcetLayout {
  readonly widthMm: number;
  readonly heightMm: number;
  /** Where the chart ends, on the screen the paper is not longer */
  readonly contentMm: number;
  readonly places: readonly GrafcetPlace[];
}

/** How many actions a step has decides how much room it takes */
const roomOf = (step: GrafcetStep): number => PITCH_MM + Math.max(0, step.actions.length - 1) * STEP_MM;

export const layoutGrafcet = (g: Grafcet): GrafcetLayout => {
  const places: GrafcetPlace[] = [];
  let bottom = 0;
  g.steps.forEach((step, i) => {
    const column = Math.floor(i / PER_COLUMN);
    const before = places.at(-1);
    const y = i % PER_COLUMN === 0 || !before ? TOP_MM : before.whenY + PITCH_MM - STEP_MM - 9;
    const whenY = y + roomOf(step) - PITCH_MM + STEP_MM + 9;
    places.push({ step, number: i + 1, at: { x: LEFT_MM + column * COLUMN_MM, y }, whenY });
    bottom = Math.max(bottom, whenY);
  });
  const columns = Math.ceil(g.steps.length / PER_COLUMN);
  return {
    widthMm: Math.max(210, LEFT_MM + columns * COLUMN_MM),
    heightMm: Math.max(297, bottom + 24),
    contentMm: bottom + 24,
    places,
  };
};

export interface GrafcetLook {
  readonly lang: Lang;
  /** Number of the step that works now, counted from 0 */
  readonly active?: number | undefined;
  /** Without the grey words beside conditions and actions */
  readonly plain?: boolean;
}

const ON = '#0F6E4F';
const ON_FILL = '#DFF3E8';

export const grafcetItems = (circuit: Circuit, look: GrafcetLook): DrawItem[] => {
  const g = circuit.grafcet;
  if (!g) return [];
  const { places } = layoutGrafcet(g);
  const out: DrawItem[] = [];
  const line = (d: string): void => {
    out.push({ kind: 'path', d, stroke: INK, width: 0.4, fill: '' });
  };
  const box = (d: string, isOn: boolean): void => {
    out.push({ kind: 'path', d, stroke: isOn ? ON : INK, width: 0.4, fill: isOn ? ON_FILL : '#ffffff' });
  };
  const note = (x: number, y: number, words: string): void => {
    if (!look.plain && words) out.push(text(x, y, words, NOTE_MM, false, 'start', FAINT));
  };
  const last = places.at(-1);
  const lane = Math.max(...places.map((p) => p.whenY)) + 9;
  places.forEach((p, i) => {
    const { x, y } = p.at;
    const isOn = look.active === i;
    const ink = isOn ? ON : INK;
    const half = STEP_MM / 2;
    // the way to the next step, over the top of the next column if it stands there
    const next = places[i + 1];
    if (next && next.at.x === x) line(`M${x} ${y + STEP_MM}V${next.at.y}`);
    else if (next)
      line(`M${x} ${y + STEP_MM}V${lane}H${next.at.x - GUTTER_MM}V${TOP_MM - 9}H${next.at.x}V${next.at.y}`);
    box(`M${x - half} ${y}h${STEP_MM}v${STEP_MM}h${-STEP_MM}z`, isOn);
    if (i === 0)
      out.push({
        kind: 'path',
        d: `M${x - half + 1.2} ${y + 1.2}h${STEP_MM - 2.4}v${STEP_MM - 2.4}h${2.4 - STEP_MM}z`,
        stroke: ink,
        width: 0.4,
        fill: '',
      });
    out.push(text(x, y + (isOn ? 7.4 : 8.3), String(p.number), 5, true, 'middle', ink));
    if (isOn)
      out.push({
        kind: 'path',
        d: `M${x - 1} ${y + 10}a1 1 0 1 0 2 0a1 1 0 1 0 -2 0z`,
        stroke: '',
        width: 0,
        fill: ON,
      });
    p.step.actions.forEach((action, k) => {
      const words = actionText(action);
      const w = Math.max(ACTION_MM, words.length * LETTER_MM + 6);
      const top = y + k * STEP_MM;
      if (k === 0) line(`M${x + half} ${y + half}h8`);
      box(`M${x + half + 8} ${top}h${w}v${STEP_MM}h${-w}z`, isOn);
      out.push(text(x + half + 8 + w / 2, top + 8, words, 4.4, true, 'middle', ink));
      note(x + half + 8 + w + 4, top + 7.8, action.mode === 'reset' ? '' : coilNote(circuit, action.coil, look.lang));
    });
    out.push({ kind: 'path', d: `M${x - 5} ${p.whenY}h10`, stroke: INK, width: 0.8, fill: '' });
    const words = whenText(circuit, p.step, look.lang);
    out.push(
      text(
        x + 8,
        p.whenY + 1.5,
        words || translate(look.lang, 'noCondition'),
        4.2,
        words !== '',
        'start',
        words ? INK : FAINT,
      ),
    );
    const [only, second] = p.step.when.terms;
    if (only && !second) note(x + 8 + words.length * LETTER_MM + 4, p.whenY + 1.4, termNote(circuit, only, look.lang));
  });
  const target = places.find((p) => p.step.id === g.back) ?? places[0];
  if (last && target) {
    const gutter = target.at.x - GUTTER_MM;
    const above = target.at.y - 6;
    line(`M${last.at.x} ${last.at.y + STEP_MM}V${lane}H${gutter}V${above}H${target.at.x}V${target.at.y}`);
    // the arrow shows that this line goes up
    const middle = (lane + above) / 2;
    out.push({
      kind: 'path',
      d: `M${gutter} ${middle - 2}l1.6 3.4h-3.2z`,
      stroke: INK,
      width: 0.2,
      fill: INK,
    });
  }
  return out;
};
