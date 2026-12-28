import { findPart } from '../catalog/index.ts';
import { valveBody } from '../catalog/make.ts';
import { isModule, moduleBody } from '../catalog/module.ts';
import type { Domain, Medium, PartDef, PortDef, ValveSpec } from '../catalog/types.ts';
import { type Box, moveBox, type Point, transformBox, transformDir, transformPoint } from '../geometry.ts';
import type { Circuit, LineEnd, PlacedPart, PortEnd } from './types.ts';

/** Air and oil never stand in one circuit, electrical parts fit everywhere */
export const fitsDomain = (type: string, domain: Domain): boolean =>
  type.startsWith('el.') || type.startsWith(domain === 'pneumatic' ? 'air.' : domain === 'hydraulic' ? 'oil.' : 'el.');

export type PartBody = Pick<PartDef, 'shape' | 'ports' | 'flows' | 'box' | 'moves'>;

const built = new WeakMap<ValveSpec, PartBody>();

const isOil = (type: string): boolean => type.startsWith('oil.');

/** Drawing, ports and size of a part, with the changes the user made to a valve, or with N on the side he has chosen */
export const bodyOf = (part: Pick<PlacedPart, 'type' | 'valve' | 'fields'>): PartBody | undefined => {
  if (isModule(part.type)) return moduleBody(part.fields);
  if (!part.valve) {
    const def = findPart(part.type);
    return part.fields.neutralSide === 1 && def?.neutralLeft ? def.neutralLeft : def;
  }
  const known = built.get(part.valve);
  if (known) return known;
  const body = valveBody(part.valve, isOil(part.type) ? 'oil' : 'air');
  built.set(part.valve, body);
  return body;
};

export const valveOf = (part: Pick<PlacedPart, 'type' | 'valve'>): ValveSpec | undefined =>
  part.valve ?? findPart(part.type)?.valve;

export interface PlacedPort extends PortDef {
  readonly part: string;
}

/** Ports in sheet coordinates */
export const portsOf = (part: PlacedPart): readonly PlacedPort[] =>
  (bodyOf(part)?.ports ?? []).map((port) => {
    const p = transformPoint(port, part.rotation, part.mirrored);
    return {
      ...port,
      part: part.id,
      x: part.x + p.x,
      y: part.y + p.y,
      dir: transformDir(port.dir, part.rotation, part.mirrored),
    };
  });

/** The place a part takes on the sheet */
export const partBox = (part: PlacedPart): Box => {
  const box = bodyOf(part)?.box ?? { x0: -5, y0: -5, x1: 5, y1: 5 };
  return moveBox(transformBox(box, part.rotation, part.mirrored), part);
};

export const isPortEnd = (end: LineEnd): end is PortEnd => 'part' in end;

export interface EndPlace {
  readonly at: Point;
  readonly dir?: PortDef['dir'];
  readonly medium: Medium;
}

export const endPlace = (circuit: Pick<Circuit, 'parts' | 'nodes'>, end: LineEnd): EndPlace | undefined => {
  if (isPortEnd(end)) {
    const part = circuit.parts.find((p) => p.id === end.part);
    const port = part && portsOf(part).find((p) => p.id === end.port);
    return port && { at: { x: port.x, y: port.y }, dir: port.dir, medium: port.medium };
  }
  const node = circuit.nodes.find((n) => n.id === end.node);
  return node && { at: { x: node.x, y: node.y }, medium: node.medium };
};

export const sameEnd = (a: LineEnd, b: LineEnd): boolean =>
  isPortEnd(a) ? isPortEnd(b) && a.part === b.part && a.port === b.port : !isPortEnd(b) && a.node === b.node;
