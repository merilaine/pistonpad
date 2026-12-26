import { type Box, type Dir, round, UNIT_MM } from '../geometry.ts';
import type { Translated } from '../i18n/lang.ts';
import { movesOf } from './moves.ts';
import type { Fields, Medium, Moves, PartDef, PortDef, Shape, ValveSpec } from './types.ts';
import { buildValve } from './valve.ts';

export interface Head {
  readonly id: string;
  readonly group: string;
  readonly code: string;
  readonly names: Translated;
  readonly short: string;
  readonly fields?: Fields;
}

export type PortRow = readonly [id: string, label: string, x: number, y: number, dir: Dir, medium: Medium];

const withMoves = (moves: Moves | undefined): Pick<PartDef, 'moves'> => (moves ? { moves } : {});

const mm = (units: number): number => round(units * UNIT_MM);
const boxMm = (b: Box): Box => ({ x0: mm(b.x0), y0: mm(b.y0), x1: mm(b.x1), y1: mm(b.y1) });
const portMm = (p: PortDef): PortDef => ({ ...p, x: mm(p.x), y: mm(p.y) });

const head = (h: Head): Pick<PartDef, 'id' | 'group' | 'code' | 'names' | 'short' | 'fields'> => ({
  id: h.id,
  group: h.group,
  code: h.code,
  names: h.names,
  short: h.short,
  fields: h.fields ?? {},
});

export const fixed = (
  spec: Head & {
    readonly d: string;
    readonly dashed?: string;
    readonly solid?: string;
    readonly ports: readonly PortRow[];
    readonly box: readonly [number, number, number, number];
    /** Only when movesOf cannot find them in the path */
    readonly moves?: Moves;
  },
): PartDef => {
  const [x0, y0, x1, y1] = spec.box;
  const shape: Shape = { d: spec.d, dashed: spec.dashed ?? '', solid: spec.solid ?? '', body: '' };
  return {
    ...head(spec),
    shape,
    thumb: { shape, box: { x0, y0, x1, y1 } },
    ports: spec.ports.map(([id, label, x, y, dir, medium]) => portMm({ id, label, x, y, dir, medium })),
    flows: [],
    box: boxMm({ x0, y0, x1, y1 }),
    ...withMoves(spec.moves ?? movesOf(spec.id, shape)),
  };
};

const mediumOf = (id: string): Medium => (id.startsWith('oil.') ? 'oil' : 'air');

/** Shape, ports and size of a valve in millimetres, for the catalog and for a valve changed on the sheet */
export const valveBody = (
  spec: ValveSpec,
  medium: Medium,
): Pick<PartDef, 'shape' | 'ports' | 'flows' | 'box' | 'moves'> => {
  const built = buildValve(spec, medium);
  return {
    shape: built.shape,
    ports: built.ports.map(portMm),
    flows: built.flows,
    box: boxMm(built.box),
    moves: { kind: 'valve', ...built.pieces },
  };
};

export const valve = (spec: Head & { readonly spec: ValveSpec }): PartDef => {
  const medium = mediumOf(spec.id);
  const thumb = buildValve(spec.spec, medium, true);
  return {
    ...head(spec),
    ...valveBody(spec.spec, medium),
    thumb: { shape: thumb.shape, box: thumb.box },
    valve: spec.spec,
  };
};

export type CylinderKind = 'single' | 'spring' | 'double' | 'cushioned' | 'through';

/** Spring that fills the space between the piston and the end of the barrel */
export const springPath = (x0: number, x1: number, height = 6.5): string => {
  const turns = 11;
  const step = (x1 - x0) / turns;
  const n = (v: number): string => String(Math.round(v * 100) / 100);
  return Array.from(
    { length: turns + 1 },
    (_, i) => `${i ? 'L' : 'M'}${n(x0 + i * step)} ${i % 2 ? -height : height}`,
  ).join('');
};

/** Barrel 9 × 3 grid steps, ports 7 steps apart */
export const cylinder = (
  spec: Head & { readonly kind: CylinderKind; readonly medium: Exclude<Medium, 'electric'> },
): PartDef => {
  const { kind, medium } = spec;
  const barrel = 'M-24 -9H30V9H-24z';
  const cushioned = kind === 'cushioned';
  const left = kind === 'through' ? 0 : cushioned ? -16 : -21;
  const right = left + 6;
  const rod = right + (cushioned ? 4 : 0);
  let piston = `M${left} -9V9M${right} -9V9M${rod} -2H37V2H${rod}M37 -5.5V5.5M37.8 -5.5V5.5`;
  if (kind === 'through') piston += `M${left} -2H-31V2H${left}M-31 -5.5V5.5M-31.8 -5.5V5.5`;
  if (cushioned) {
    piston += `M${left} -5h-4v10h4M${right} -5h4v10h-4M-22 14L-1 -15M-5.6 -12.8L-1 -15L-.6 -9.9`;
  }
  const spring = kind === 'spring' ? { fixed: 30, side: 'right' as const, height: 6.5 } : undefined;
  const two = kind !== 'single' && kind !== 'spring';
  const still = `${barrel}M-18 9V12${two ? 'M24 9V12' : ''}`;
  const labels = medium === 'oil' ? ['A', 'B'] : ['', ''];
  const box: Box = {
    x0: kind === 'through' ? -31.8 : -24,
    y0: cushioned ? -15 : -9,
    x1: 37.8,
    y1: cushioned ? 14 : 12,
  };
  const d = still + piston + (spring ? springPath(right, spring.fixed) : '');
  const shape: Shape = { d, dashed: '', solid: '', body: barrel };
  const ports: PortDef[] = [{ id: 'cap', label: labels[0] ?? '', x: -18, y: 12, dir: 'd', medium }];
  if (two) ports.push({ id: 'rod', label: labels[1] ?? '', x: 24, y: 12, dir: 'd', medium });
  const [from, to] = kind === 'through' ? [-21, 21] : cushioned ? [0, 34] : kind === 'spring' ? [0, 30] : [0, 42];
  return {
    ...head(spec),
    shape,
    thumb: { shape, box },
    ports: ports.map(portMm),
    flows: [],
    box: boxMm(box),
    moves: {
      kind: 'cylinder',
      still: { d: still, dashed: '', solid: '', body: barrel },
      piston: { d: piston, dashed: '', solid: '', body: '' },
      from,
      to,
      tip: 37.8,
      top: -9,
      ...(spring ? { spring: { ...spring, piston: right } } : {}),
    },
  };
};
