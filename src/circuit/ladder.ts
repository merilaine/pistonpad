import { blockDef } from '../blocks/index.ts';
import type { Box, Point } from '../geometry.ts';
import type { Lang } from '../i18n/lang.ts';
import { LOGIC_LINE_MM, NUMBER_LINE_MM, wayPath } from './logicDraw.ts';
import { type NameOf, namesIn, runningLines, settingsLines } from './logicText.ts';
import { type DrawItem, FAINT, INK, type Matrix, text } from './shapes.ts';
import type { Ladder, LadderElement, LogicBlock, LogicProgram } from './types.ts';

/*
 * The ladder diagram (LAD) of a program that came from LOGO!Soft Comfort: the same contacts and coils at the same places.
 * What works are the blocks. Here their signals are shown as the flow of the current through the contacts.
 */

/** One dot of LOGO!Soft Comfort in millimetres */
export const LADDER_MM = 0.35;
/** Free place left of the diagram and above it */
export const LADDER_EDGE = 12;
/** Width of a symbol, and of the short lines before and behind it */
const WIDTH = 25 * LADDER_MM;
const LEAD = 6 * LADDER_MM;
/** The rail on the left */
export const RAIL_X = LADDER_EDGE;

/** A short number for the lines and the inputs of a program: another one after every change of them */
export const shapeOf = (p: Pick<LogicProgram, 'blocks' | 'wires'>): string => {
  const words = [
    ...p.blocks.map((b) => `${b.id} ${b.type} ${b.n} ${[...(b.not ?? [])].toSorted().join()}`),
    ...p.wires.map((w) => `${w.from}>${w.to}.${w.pin}`),
  ]
    .toSorted()
    .join('|');
  let [a, b] = [0xde_ad_be_ef, 0x41_c6_ce_57];
  for (let i = 0; i < words.length; i++) {
    const c = words.charCodeAt(i);
    a = Math.imul(a ^ c, 2_654_435_761);
    b = Math.imul(b ^ c, 1_597_334_677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};

const found = new WeakMap<LogicProgram, Ladder | null>();
/** The diagram, if it still says the same as the blocks */
export const ladderOf = (p: LogicProgram | undefined): Ladder | undefined => {
  if (!p?.ladder) return undefined;
  const known = found.get(p);
  if (known !== undefined) return known ?? undefined;
  const ladder = p.ladder.of === shapeOf(p) ? p.ladder : null;
  found.set(p, ladder);
  return ladder ?? undefined;
};

export const elementBox = (e: LadderElement): Box => ({ x0: e.x, y0: e.y, x1: e.x + WIDTH, y1: e.y + e.height });

/** Which elements let the current through, or give it. The rail on the left has it while the module works */
export const powered = (
  ladder: Ladder,
  isOn: (block: string) => boolean,
  works: boolean,
): { readonly into: ReadonlySet<string>; readonly out: ReadonlySet<string> } => {
  const [into, out] = [new Set<string>(), new Set<string>()];
  if (!works) return { into, out };
  const sources = new Map<string, string[]>();
  for (const w of ladder.wires) sources.set(w.to, [...(sources.get(w.to) ?? []), w.from]);
  const byId = new Map(ladder.elements.map((e) => [e.id, e]));
  const done = new Set<string>();
  const visit = (id: string): boolean => {
    if (id === '') return true;
    if (done.has(id)) return out.has(id);
    done.add(id);
    const e = byId.get(id);
    if (!e) return false;
    const hasPower = (sources.get(id) ?? []).map(visit).some(Boolean);
    if (hasPower) into.add(id);
    const passes =
      e.kind === 'contact' ? hasPower && isOn(e.block) !== (e.not ?? false) : e.kind === 'coil' ? false : isOn(e.block);
    if (passes) out.add(id);
    return passes;
  };
  for (const e of ladder.elements) visit(e.id);
  return { into, out };
};

export interface LadderLook {
  readonly lang: Lang;
  /** The block that is chosen */
  readonly chosen?: ReadonlySet<string>;
  readonly live?: {
    readonly colour: string;
    readonly fill: string;
    readonly power: ReturnType<typeof powered>;
    readonly isOn: (block: string) => boolean;
    readonly reading: (block: string) => number | undefined;
    readonly currentOf: (name: string) => string | undefined;
  };
}

const ACCENT = '#1259C3';
const ROW = 2.9;
/** So many letters stand above a symbol before a new row begins */
const LETTERS = 17;

/** Words in up to two rows above a symbol */
const inRows = (words: string): string[] => {
  const rows: string[] = [];
  for (const word of words.replace(/\s+/g, ' ').trim().split(' ')) {
    const last = rows.at(-1);
    if (last !== undefined && last.length + word.length < LETTERS) rows[rows.length - 1] = `${last} ${word}`;
    else rows.push(word);
  }
  return rows.length > 2 ? [rows[0] ?? '', `${(rows[1] ?? '').slice(0, LETTERS - 1)}…`] : rows;
};

const stroke = (d: string, ink: string, width = LOGIC_LINE_MM, fill = '', matrix?: Matrix): DrawItem => ({
  kind: 'path',
  d,
  stroke: ink,
  width,
  fill,
  ...(matrix ? { matrix } : {}),
});

const symbol = (e: LadderElement, b: LogicBlock | undefined, o: LadderLook): DrawItem[] => {
  const { x0, y0, x1, y1 } = elementBox(e);
  const y = e.outY;
  const { live } = o;
  const isChosen = o.chosen?.has(e.block) ?? false;
  const isOn = live?.isOn(e.block) ?? false;
  const hasInput = live?.power.into.has(e.id) ?? false;
  const passes = live?.power.out.has(e.id) ?? false;
  const paint = (lit: boolean): string => (lit && live ? live.colour : isChosen ? ACCENT : INK);
  const middle = (x0 + x1) / 2;
  const half = 4.4;
  switch (e.kind) {
    case 'contact':
    case 'number': {
      const [a, z] = [middle - 1.6, middle + 1.6];
      const closed = e.kind === 'contact' && isOn !== (e.not ?? false) && live !== undefined;
      return [
        ...(closed ? [stroke(`M${a} ${y - half}H${z}V${y + half}H${a}z`, '', 0, live?.fill ?? '')] : []),
        stroke(`M${x0} ${y}H${a}`, paint(hasInput)),
        stroke(`M${z} ${y}H${x1}`, paint(passes)),
        stroke(`M${a} ${y - half}V${y + half}M${z} ${y - half}V${y + half}`, paint(false), 0.55),
        ...(e.not ? [stroke(`M${a - 0.4} ${y + half - 0.6}L${z + 0.4} ${y - half + 0.6}`, paint(false), 0.45)] : []),
        ...(e.kind === 'number' ? [text(middle, y + 1.1, 'A', 2.8, true, 'middle', paint(false))] : []),
      ];
    }
    case 'coil':
    case 'numberCoil': {
      const r = 3;
      const lit = e.kind === 'coil' && isOn;
      return [
        stroke(`M${x0} ${y}H${middle - r}`, paint(hasInput)),
        stroke(
          `M${middle - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`,
          paint(false),
          0.5,
          lit && live ? live.fill : '#ffffff',
        ),
        ...(e.not ? [stroke(`M${middle - 1.7} ${y + 1.7}L${middle + 1.7} ${y - 1.7}`, paint(false), 0.45)] : []),
        ...(e.kind === 'numberCoil' ? [text(middle, y + 1.1, 'A', 2.8, true, 'middle', paint(false))] : []),
      ];
    }
    default: {
      const def = b && blockDef(b.type);
      const k = WIDTH / 60;
      const [w, h] = [WIDTH, y1 - y0];
      const out = [
        stroke(`M${x0} ${y0}h${w}v${h}h${-w}z`, paint(false), LOGIC_LINE_MM, isOn && live ? live.fill : '#ffffff'),
      ];
      if (def?.icon) out.push(stroke(def.icon, INK, 1.7, '', [k, 0, 0, k, x0, y0 + (h - 64 * k) / 2]));
      else if (def) out.push(text(middle, y0 + h / 2 + 1, def.mark || def.code, 2.8, true, 'middle'));
      return out;
    }
  }
};

/** Everything of the diagram: the rail, the lines, the symbols and their words */
export const ladderItems = (
  program: LogicProgram,
  ladder: Ladder & { readonly rails?: readonly { readonly x: number; readonly y0: number; readonly y1: number }[] },
  o: LadderLook,
): DrawItem[] => {
  const blocks = new Map(program.blocks.map((b) => [b.id, b]));
  const names = new Map(ladder.elements.map((e) => [e.block, e.name]));
  const plain = namesIn(program);
  const nameOf: NameOf = (id) => names.get(id) ?? plain(id);
  const { live } = o;
  const byId = new Map(ladder.elements.map((e) => [e.id, e]));
  const bottom = Math.max(LADDER_EDGE, ...ladder.elements.map((e) => e.y + e.height)) + 6;
  const rails = ladder.rails ?? [{ x: RAIL_X, y0: LADDER_EDGE / 2, y1: bottom }];
  const works = live !== undefined && ladder.wires.some((w) => w.from === '' && live.power.into.has(w.to));
  const lines = ladder.wires
    .map((w) => {
      const from = byId.get(w.from);
      const isNumber =
        from !== undefined && from.kind !== 'contact' && from.kind !== 'coil' && isNumberOf(blocks.get(from.block));
      const isLit =
        !isNumber && (w.from === '' ? live?.power.into.has(w.to) === true : (live?.power.out.has(w.from) ?? false));
      return { d: wayPath(w.points), isNumber, isLit };
    })
    // lines with a signal lie over the others
    .toSorted((a, b) => Number(a.isLit) - Number(b.isLit));
  return [
    ...rails.map((r) => stroke(`M${r.x} ${r.y0}V${r.y1}`, works && live ? live.colour : INK, 1)),
    ...lines.flatMap(({ d, isNumber, isLit }) =>
      isNumber
        ? [stroke(d, INK, NUMBER_LINE_MM), stroke(d, '#ffffff', NUMBER_LINE_MM / 3)]
        : [stroke(d, isLit && live ? live.colour : INK, isLit ? 0.7 : LOGIC_LINE_MM)],
    ),
    ...ladder.elements.flatMap((e) => {
      const b = blocks.get(e.block);
      const isChosen = o.chosen?.has(e.block) ?? false;
      const middle = e.x + WIDTH / 2;
      const words = b?.comment?.text ? inRows(b.comment.text) : [];
      const out = [
        ...symbol(e, b, o),
        text(middle, e.y - 1.5, e.name, 3.1, true, 'middle', isChosen ? ACCENT : INK),
        ...words.map((w, i) => text(middle, e.y - 5 - (words.length - 1 - i) * ROW, w, 2.5, false, 'middle', FAINT)),
      ];
      if (!b) return out;
      const reading = live?.reading(e.block);
      const isBox = e.kind === 'box';
      const below =
        !isBox && e.kind !== 'number' && e.kind !== 'numberCoil'
          ? []
          : reading === undefined
            ? isBox
              ? settingsLines(b, o.lang, nameOf)
              : []
            : runningLines(b, reading, o.lang, nameOf).slice(0, isBox ? undefined : 1);
      const rows = rowsUnder(ladder, e);
      const cut = below.length > rows ? [...below.slice(0, Math.max(0, rows - 1)), '…'] : below;
      cut.forEach((line, i) => {
        const shown =
          b.type === 'TEXT' && live
            ? line.replace(/\[([A-Z]+\d+)\]/g, (all, n: string) => live.currentOf(n) ?? all)
            : line;
        const isLive =
          live !== undefined && ((reading !== undefined && i === 0) || (b.type === 'TEXT' && live.isOn(b.id)));
        out.push(
          text(middle, e.y + e.height + 3.4 + i * ROW, shown, 2.6, isLive, 'middle', isLive ? live.colour : FAINT),
        );
      });
      return out;
    }),
  ];
};
/** So many rows of words have room between this symbol and the next one below it */
const rowsUnder = (ladder: Ladder, e: LadderElement): number => {
  const bottom = e.y + e.height;
  const next = Math.min(
    ...ladder.elements.filter((o) => o.y > e.y && Math.abs(o.x - e.x) < 1.6 * WIDTH).map((o) => o.y - 10),
  );
  return Math.max(1, Math.floor((next - bottom) / ROW));
};
const isNumberOf = (b: LogicBlock | undefined): boolean => b !== undefined && blockDef(b.type).out === 'number';

export const ladderSize = (ladder: Ladder): { readonly widthMm: number; readonly heightMm: number } => ({
  widthMm: Math.max(100, ...ladder.elements.map((e) => e.x + WIDTH)) + LEAD + LADDER_EDGE,
  heightMm: Math.max(60, ...ladder.elements.map((e) => e.y + e.height)) + 30,
});

export const elementAt = (ladder: Ladder, p: Point): LadderElement | undefined =>
  ladder.elements.find((e) => {
    const b = elementBox(e);
    return p.x >= b.x0 - 1 && p.x <= b.x1 + 1 && p.y >= b.y0 - 5 && p.y <= b.y1 + 1;
  });
