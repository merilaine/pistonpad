import { nameOfBlock, outPlace, paramOf } from '../circuit/logic.ts';
import type { LogicBlock, LogicProgram } from '../circuit/types.ts';
import type { Point } from '../geometry.ts';
import { elementsOf, fill, put } from './javaEdit.ts';
import { arrayOf, type Item, type JavaObject, type JavaValue, makeArray } from './javaStream.ts';
import { at, listOf, numberOf, objectOf } from './javaValues.ts';
import type { LogoProgram } from './logo.ts';
import { Drawing } from './logoDrawing.ts';
import {
  areaOf,
  BODY,
  cornerOf,
  figuresOf,
  move,
  moveText,
  OUT,
  pointsOf,
  ROW_DOTS,
  roomOf,
  words,
} from './logoFigure.ts';
import { renumberMessages } from './logoMessage.ts';
import { COUNTED, FOREIGN, isNameless, KEEPS_ADDRESS, kindOf, numberIn, plain, titleOf } from './logoNames.ts';
import { inputsOf } from './logoNet.ts';
import { type Area, isOver } from './logoWay.ts';

/*
 * Draws blocks and lines into a file of LOGO!Soft Comfort. A new block is a copy of an example. A line stands in the
 * file three times: at the input, at the output and as a picture. The numbers in use stand in a table of their own.
 */

/** Dots of LOGO!Soft Comfort in one millimetre here. Pins stand 10 dots apart in both, arrows need room between blocks */
const DOTS = { x: 3, y: 2 };
/** Dots stand on a grid of ten, blocks a bit beside it */
const GRID = 10;

// ---- the whole program -----------------------------------------------------------------
export interface Drawn {
  readonly stream: readonly Item[];
  /** The object of every block that is in the file */
  readonly sources: ReadonlyMap<string, JavaObject>;
  /** Drawn anew as a block diagram. Otherwise the file of the user was changed */
  readonly isNew: boolean;
}

/** What is different besides the settings. Blocks have the same id here and there */
const structureOf = (p: LogicProgram, b: LogicBlock): string =>
  JSON.stringify([
    p.wires
      .filter((w) => w.to === b.id)
      .map((w) => `${w.pin}<${w.from}`)
      .toSorted(),
    [...(b.not ?? [])].toSorted(),
    b.type,
    b.n,
    paramOf(b, 'reg'),
    b.text ?? '',
    b.note ?? '',
    b.comment?.text ?? '',
  ]);

/** Blocks the user has moved. When nearly all stand elsewhere, it was not the user but a newer way to place them */
const movedIn = (program: LogicProgram, before: ReadonlyMap<string, LogicBlock>): Set<string> => {
  const same = program.blocks.filter((b) => before.has(b.id));
  const moved = same.filter((b) => {
    const was = before.get(b.id);
    return was && (was.x !== b.x || was.y !== b.y);
  });
  return new Set(moved.length * 2 > same.length ? [] : moved.map((b) => b.id));
};

/** true when more than settings is different */
export const isDrawnOver = (old: LogoProgram | undefined, program: LogicProgram): boolean => {
  if (!old) return true;
  const before = new Map(old.program.blocks.map((b) => [b.id, b]));
  return (
    before.size !== program.blocks.length ||
    movedIn(program, before).size > 0 ||
    program.blocks.some((b) => {
      const was = before.get(b.id);
      return !was || structureOf(program, b) !== structureOf(old.program, was);
    })
  );
};

/**
 * Brings the blocks and lines of the program into the file. "examples" holds an empty program, a line, a comment and one
 * block of every kind.
 */
export const drawProgram = (
  stream: readonly JavaValue[] | undefined,
  old: LogoProgram | undefined,
  program: LogicProgram,
  examples: readonly JavaValue[],
): Drawn => {
  const before = new Map(old?.program.blocks.map((b) => [b.id, b]));
  const ids = new Set(program.blocks.map((b) => b.id));
  const changed = program.blocks.filter((b) => {
    const was = before.get(b.id);
    return !was || !old || structureOf(program, b) !== structureOf(old.program, was);
  });
  const removed = [...before.values()].filter((b) => !ids.has(b.id));
  const moved = movedIn(program, before);

  const inside = new Set(old?.net.cells.flatMap((c, i) => (c.own ? [`b${i + 1}`] : [])));
  const touched = [...changed, ...removed].flatMap((b) => [
    b.id,
    ...[...program.wires, ...(old?.program.wires ?? [])].filter((w) => w.to === b.id).map((w) => w.from),
  ]);
  const isOpen =
    stream !== undefined &&
    old !== undefined &&
    !old.net.isLadder &&
    old.figures.some((f) => f.name === 'BlockFigure') &&
    /^Logo8/.test(objectOf(at(old.drawing, 'fWiringDiagram', 'fHardware'))?.name ?? '') &&
    ![...touched, ...moved].some((id) => inside.has(id));
  return isOpen ? change(stream, old, program, examples, removed, moved) : drawNew(old, program, examples);
};

const isDrawable = (b: LogicBlock, isKnown: boolean): boolean =>
  (isKnown || !FOREIGN.includes(b.type)) &&
  (isNameless(b.type) || b.type === 'X' || (b.n >= 1 && numberIn(b) <= kindOf(b).most));
const signalOf = (b: LogicBlock): string => (isNameless(b.type) ? '' : nameOfBlock(b));

/** The input with the name of our pin */
const inputFor = (block: JavaObject, pin: string): JavaObject | undefined => {
  const all = inputsOf(block);
  const name = (c: JavaObject): string => plain(String(c.get('fConnectorName') ?? '') || '1');
  return all.find((c) => name(c) === plain(pin));
};

const change = (
  stream: readonly JavaValue[],
  old: LogoProgram,
  program: LogicProgram,
  examples: readonly JavaValue[],
  removed: readonly LogicBlock[],
  moved: ReadonlySet<string>,
): Drawn => {
  const d = new Drawing(stream, listOf(examples));
  const before = new Map(old.program.blocks.map((b) => [b.id, b]));
  const now = new Map(program.blocks.map((b) => [b.id, b]));
  const sources = new Map(old.sources);
  const drop = (b: LogicBlock): void => {
    const block = sources.get(b.id);
    if (block) d.remove(b, block);
    sources.delete(b.id);
  };
  for (const b of removed) drop(b);
  for (const b of old.program.blocks) if (now.has(b.id) && now.get(b.id)?.type !== b.type) drop(b);

  // places: beside a block that stands in both programs
  const anchors = program.blocks.flatMap((b) => {
    const figure = d.figureOf(sources.get(b.id));
    const was = before.get(b.id);
    return figure && was ? [{ b: { ...b, x: was.x, y: was.y }, at: cornerOf(figure) }] : [];
  });
  const areas = new Map(
    listOf(d.figures as JavaValue[])
      .filter((f) => f.name === 'BlockFigure')
      .map((f) => [f, areaOf(cornerOf(f), f)]),
  );
  const placeOf = (b: LogicBlock, figure: JavaObject): Point => {
    const out = outPlace(b) ?? b;
    const [near] = anchors.toSorted(
      (p, q) => Math.hypot(p.b.x - b.x, p.b.y - b.y) - Math.hypot(q.b.x - b.x, q.b.y - b.y),
    );
    const from = near && (outPlace(near.b) ?? near.b);
    const step = (v: number): number => Math.round(v / GRID) * GRID;
    let x = near && from ? near.at.x + step((out.x - from.x) * 2) : step(out.x * DOTS.x) + 6;
    let y = near && from ? near.at.y + step((out.y - from.y) * 2) : step(out.y * DOTS.y) + 3;
    while (x < 20) x += GRID;
    while (y < 20) y += GRID;
    const others = [...areas].filter(([f]) => f !== figure).map(([, a]) => a);
    // its own lines are drawn again, those of other blocks are in the way
    const pins = new Set<unknown>(figuresOf(figure));
    const lines = d.figures.flatMap((f) =>
      f.name !== 'FixedElbowConnection'
        ? (/CutConnect|CommentText/.test(f.name) && f !== figure.get('fCommentFigure') && roomOf(f)) || []
        : ['fStart', 'fEnd'].some((e) => pins.has(at(f, e, 'fOwner')))
          ? []
          : pointsOf(f).flatMap((p, i, all) => {
              const q = all[i - 1];
              return q
                ? [
                    {
                      x0: Math.min(p.x, q.x),
                      x1: Math.max(p.x, q.x) + 1,
                      y0: Math.min(p.y, q.y),
                      y1: Math.max(p.y, q.y) + 1,
                    },
                  ]
                : [];
            }),
    );
    const isTaken = (): boolean =>
      others.some((a) => isOver(areaOf({ x, y }, figure), a)) ||
      lines.some((l) => isOver({ x0: x - 8, x1: x + OUT.x + 4, y0: y - 14, y1: y + BODY.h + 4 }, l));
    for (let i = 0; i < 400 && isTaken(); i++) y += GRID;
    return { x, y };
  };
  const settle = (b: LogicBlock, figure: JavaObject): void => {
    const [from, to] = [cornerOf(figure), placeOf(b, figure)];
    move(figure, to.x - from.x, to.y - from.y);
    const comment = objectOf(figure.get('fCommentFigure'));
    if (comment) moveText(comment, to.x - from.x, to.y - from.y);
    areas.set(figure, areaOf(to, figure));
  };

  const bySignal = new Map(
    program.blocks.flatMap((b) => {
      const own = sources.get(b.id);
      return own && signalOf(b) ? [[signalOf(b), own] as const] : [];
    }),
  );
  const renumbered = new Map<number, number>();
  for (const b of program.blocks) {
    const own = sources.get(b.id);
    const figure = d.figureOf(own);
    const was = before.get(b.id);
    if (own && figure && was) {
      if (nameOfBlock(b) !== nameOfBlock(was) && isDrawable(b, true)) {
        d.renumber(b, was, figure);
        if (kindOf(b) === COUNTED) renumbered.set(was.n, b.n);
      }
      if (titleOf(b) !== titleOf(was) && b.type !== 'OTHER') d.title(b, figure);
      if ((b.comment?.text ?? '') !== (was.comment?.text ?? '')) d.comment(figure, b.comment?.text ?? '');
      continue;
    }
    if (own) continue;
    // the same terminal stands in a file of LOGO!Soft Comfort once
    const twin = bySignal.get(signalOf(b));
    if (twin) {
      sources.set(b.id, twin);
      continue;
    }
    const other = old.program.blocks.find((o) => o.type === b.type && sources.has(o.id));
    const example = d.exampleOf(b.type, d.figureOf(other && sources.get(other.id)));
    const made = example && isDrawable(b, false) ? d.add(b, example) : undefined;
    if (!made) continue;
    settle(b, made.figure);
    if (b.comment) d.comment(made.figure, b.comment.text);
    sources.set(b.id, made.block);
    if (signalOf(b)) bySignal.set(signalOf(b), made.block);
  }
  for (const b of program.blocks) {
    const figure = moved.has(b.id) ? d.figureOf(sources.get(b.id)) : undefined;
    if (figure) settle(b, figure);
  }
  renumberMessages(listOf(d.diagram.get('fBlockVector')), renumbered);

  // lines: those that are the same and whose blocks have not moved stay as they are
  const key = (w: { from: string; to: string; pin: string }): string => `${w.from}>${w.to}/${w.pin}`;
  const had = new Map(old.program.wires.map((w) => [key(w), w]));
  const has = new Set(program.wires.map(key));
  const isSame = (id: string): boolean => sources.get(id) === old.sources.get(id) && !moved.has(id);
  for (const [k, w] of had) {
    const to = sources.get(w.to);
    const input = to && inputFor(to, w.pin);
    if (input && (!has.has(k) || !isSame(w.from) || !isSame(w.to))) d.cut(input);
  }
  joinAll(
    d,
    program.wires.filter((w) => !had.has(key(w)) || !isSame(w.from) || !isSame(w.to)),
    sources,
  );
  turn(program, sources, before);
  forgetGone(d);
  return { stream: d.stream(), sources, isNew: false };
};

/** Draws lines, the short ones first: they get the straight ways */
const joinAll = (d: Drawing, wires: LogicProgram['wires'], sources: ReadonlyMap<string, JavaObject>): void => {
  const ways = d.ways();
  const all = wires.flatMap((w) => {
    const [from, to] = [sources.get(w.from), sources.get(w.to)];
    const input = to && inputFor(to, w.pin);
    return from && input ? [{ from, input, length: d.lengthOf(from, input) }] : [];
  });
  for (const { from, input } of all.toSorted((p, q) => p.length - q.length))
    if (!input.get('fPreviousConnector')) d.join(from, input, ways);
};

/** Which of the four shift registers are in use stands beside the numbers of the blocks */
const REGISTERS = { row: 21, most: 4 };
export const countRegisters = (diagram: JavaObject | undefined): void => {
  const rows = objectOf(diagram?.get('fBlockResource'));
  const lists = elementsOf(rows).map((l): Item => l);
  const used = listOf(diagram?.get('fBlockVector')).flatMap((b) =>
    listOf(b.get('fInConnectors')).flatMap((c) => numberOf(at(c, 'fParameter', 'fIndex')) ?? []),
  );
  const list = lists[REGISTERS.row] ?? null;
  const info = lists.flatMap((l) => (Array.isArray(l) ? (arrayOf(l as readonly JavaValue[])?.info ?? []) : []))[0];
  if (!info || (used.length === 0 && !list)) return;
  while (lists.length <= REGISTERS.row) lists.push(null);
  lists[REGISTERS.row] = makeArray(
    info,
    Array.from({ length: REGISTERS.most }, (_, i) => (used.includes(i) ? 2 : 0)),
  );
  fill(rows, lists);
};

/** Inputs that are turned round */
const turn = (
  program: LogicProgram,
  sources: ReadonlyMap<string, JavaObject>,
  before: ReadonlyMap<string, LogicBlock>,
): void => {
  for (const b of program.blocks) {
    const own = sources.get(b.id);
    const was = before.get(b.id)?.not ?? [];
    if (!own) continue;
    for (const pin of new Set([...was, ...(b.not ?? [])])) {
      const input = inputFor(own, pin);
      if (input && !input.name.startsWith('Analog')) input.set('fNegated', b.not?.includes(pin) ?? false);
    }
  }
};

/** Settings that took their value from a block that is no longer there keep the last number */
const forgetGone = (d: Drawing): void => {
  const there = new Set(listOf(d.diagram.get('fBlockVector')));
  for (const b of there)
    for (const c of listOf(b.get('fInConnectors'))) {
      const parameter = objectOf(c.get('fParameter'));
      for (const v of parameter?.fields.values() ?? []) {
        const block = objectOf(at(objectOf(v), 'fReferenceItem', 'fParameter', 'fBlock'));
        if (block && !there.has(block)) put(objectOf(v), 'fReferenceItem', null);
      }
    }
};

// ---- a new drawing ---------------------------------------------------------------------
const drawNew = (old: LogoProgram | undefined, program: LogicProgram, examples: readonly JavaValue[]): Drawn => {
  const [head, drawing] = examples;
  if (!head || !drawing) throw new Error('no empty program');
  const d = new Drawing([head, drawing], listOf(examples));
  const sources = new Map<string, JavaObject>();
  const bySignal = new Map<string, JavaObject>();
  const instead: (readonly [unknown, Item])[] = [];
  const placed: { readonly figure: JavaObject; readonly b: LogicBlock }[] = [];
  const figureOf = new Map(
    old?.figures.flatMap((f) => (f.name === 'BlockFigure' ? [[f.get('fBlock'), f] as const] : [])),
  );
  for (const b of program.blocks) {
    const own = old?.sources.get(b.id);
    const twin = bySignal.get(signalOf(b));
    if (twin) {
      sources.set(b.id, twin);
      if (own) instead.push([own, twin]);
      continue;
    }
    const example = d.exampleOf(b.type, b.type === 'OTHER' ? undefined : figureOf.get(own ?? null));
    const isKnown = own !== undefined && KEEPS_ADDRESS.includes(b.type);
    const made = example && isDrawable(b, isKnown) ? d.add(b, example) : undefined;
    if (!made) continue;
    sources.set(b.id, made.block);
    if (own) instead.push([own, made.block]);
    if (signalOf(b)) bySignal.set(signalOf(b), made.block);
    placed.push({ figure: made.figure, b });
  }

  // the settings come from the file of the user, so also those that are not known here
  const holders = placed.flatMap(({ b, figure }) => {
    const own = old?.sources.get(b.id);
    const block = objectOf(figure.get('fBlock'));
    if (!own || !block || own.name !== block.name) return [];
    const [from, to] = [own, block].map((o) =>
      listOf(o.get('fInConnectors')).filter((c) => c.fields.has('fParameter')),
    );
    return (to ?? []).flatMap((c, i) => {
      const parameter = objectOf(from?.[i]?.get('fParameter'));
      return parameter ? [{ c, parameter, figure, words: figuresOf(figureOf.get(own), 'ParameterTextFigure')[0] }] : [];
    });
  });
  if (holders.length > 0) {
    const lost = (old?.net.cells ?? []).flatMap((c) =>
      c.source && !instead.some(([from]) => from === c.source) ? [[c.source, null] as const] : [],
    );
    // all at once: they know each other
    // a ladder diagram made out of a block diagram: its settings can still know the block they had there
    const former = holders.map((h) => [h.parameter.get('fBlock'), objectOf(h.figure.get('fBlock')) ?? null] as const);
    const owners = holders.flatMap(({ parameter }) =>
      listOf(parameter.get('fMessageRTFs')).flatMap((page) => {
        const owner = page.get('fOwner');
        return owner !== parameter ? [[owner, null] as const] : [];
      }),
    );
    const copies = d.adoptAll(
      holders.map((h) => h.parameter),
      [...owners, ...former, ...lost, ...instead],
    );
    for (const [i, h] of holders.entries()) {
      const made = copies[i];
      if (made) put(h.c, 'fParameter', made);
      // the pages of a message can belong to the settings the block had before
      for (const page of listOf(made?.get('fMessageRTFs'))) put(page, 'fOwner', made ?? null);
      const text = h.words?.get('fWholeText');
      if (typeof text === 'string')
        // T3 and SF12 of a ladder diagram are B3 and B12
        for (const f of figuresOf(h.figure, 'ParameterTextFigure'))
          words(f, text.replace(/(?<![A-Za-z])(?:SF|T|C)(\d+)(?![\d.:])/g, 'B$1'));
    }
  }

  // the lines need the room on the left of a block, so the settings go below it
  for (const { figure } of placed)
    for (const f of figuresOf(figure, 'ParameterTextFigure')) {
      const [corner, x, y] = [cornerOf(figure), numberOf(f.get('fOriginX')) ?? 0, numberOf(f.get('fOriginY')) ?? 0];
      if (x < corner.x) moveText(f, corner.x - x, corner.y + BODY.h + 15 - y);
    }

  // rows that would lie on the settings above them move down
  const rows = placed.map(({ b, figure }) => {
    const out = outPlace(b) ?? { x: b.x + 15, y: b.y + 5 };
    return { b, figure, at: { x: out.x * DOTS.x - OUT.x + 1, y: out.y * DOTS.y - OUT.y } };
  });
  const roomAt = (r: (typeof rows)[number], y: number): Area => {
    const area = areaOf({ x: r.at.x, y }, r.figure);
    return { ...area, y0: area.y0 - ROW_DOTS * (r.b.comment?.text.trimEnd().split('\n').length ?? 0) };
  };
  const settled: Area[] = [];
  const places = new Map<number, number>();
  let shift = 0;
  for (const y of [...new Set(rows.map((r) => r.at.y))].toSorted((a, b) => a - b)) {
    const here = rows.filter((r) => r.at.y === y);
    for (const r of here) {
      const own = roomAt(r, y);
      for (const a of settled)
        if (a.x0 < own.x1 && own.x0 < a.x1) shift = Math.max(shift, Math.ceil((a.y1 - own.y0) / GRID) * GRID);
    }
    places.set(y, y + shift);
    settled.push(...here.map((r) => roomAt(r, y + shift)));
  }
  for (const r of rows) {
    const from = cornerOf(r.figure);
    move(r.figure, r.at.x - from.x, (places.get(r.at.y) ?? r.at.y) - from.y);
    if (r.b.comment) d.comment(r.figure, r.b.comment.text);
  }
  joinAll(d, program.wires, sources);
  turn(program, sources, new Map());
  renumberMessages(
    listOf(d.diagram.get('fBlockVector')),
    new Map(
      program.blocks.flatMap((b) => {
        const was = numberOf(old?.sources.get(b.id)?.get('fBlockNumber'));
        return was !== undefined && kindOf(b) === COUNTED && was !== b.n ? [[was, b.n] as const] : [];
      }),
    ),
  );
  forgetGone(d);
  return { stream: d.stream(), sources, isNew: true };
};
