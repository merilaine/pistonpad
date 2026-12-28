import { isContinuation } from '../catalog/links.ts';
import { isModule } from '../catalog/module.ts';
import { cylinderOf, isCoilOfValve, solenoidSides, watchesRod } from '../circuit/links.ts';
import { portLabels, sameNamed } from '../circuit/names.ts';
import { endKey, portKey } from '../circuit/nets.ts';
import { portsOf, valveOf } from '../circuit/parts.ts';
import { selectivityOf } from '../circuit/protection.ts';
import type { Circuit, PlacedPart } from '../circuit/types.ts';
import { thinWires } from '../circuit/wires.ts';
import { isUnknownToAir, openPort } from './air.ts';
import { isRelay, isRelayContact, isUnknownToElectric } from './electric.ts';
import { switchedCoils } from './grafcet.ts';
import { isOilLeaking, isUnknownToOil } from './oil.ts';
import { HAS_CASE, MAINS } from './power.ts';
import { lacksSpring } from './valve.ts';

/** Things that are probably forgotten. The simulation starts anyway and shows what comes out of them */
export type ProblemKind =
  | 'unknownPart'
  | 'lonelyLink'
  | 'sameName'
  | 'noPump'
  | 'noSpring'
  | 'noAir'
  | 'openPort'
  | 'openWire'
  | 'noPlus'
  | 'noZero'
  | 'noPe'
  | 'wireThin'
  | 'notSelective'
  | 'solenoidWithoutCoil'
  | 'coilWithoutValve'
  | 'contactWithoutRelay'
  | 'sensorWithoutCylinder'
  | 'grafcetAndCoil'
  | 'grafcetUnknown'
  | 'grafcetStays'
  | 'moduleEmpty'
  | 'moduleInput'
  | 'moduleOutput'
  | 'moduleUnused';

export interface Problem {
  readonly kind: ProblemKind;
  /** Parts it is about */
  readonly parts: readonly string[];
  /** Names for the message: "1V1 (2)" */
  readonly names: readonly string[];
}

const SOURCES = /^air\.(compressed-air|compressor|variable-compressor|air-service)/;

export const findProblems = (circuit: Circuit, title: (part: PlacedPart) => string): Problem[] => {
  const { parts } = circuit;
  const out: Problem[] = [];
  const report = (kind: ProblemKind, found: readonly PlacedPart[], names = found.map(title)): void => {
    if (found.length > 0) out.push({ kind, parts: found.map((p) => p.id), names: [...new Set(names)] });
  };
  const joined = new Set(circuit.lines.flatMap((l) => [endKey(l.a), endKey(l.b)]));
  const openPorts = (part: PlacedPart, isWrong: (port: string) => boolean): string[] =>
    portsOf(part)
      .filter((p) => !joined.has(portKey(part.id, p.id)) && isWrong(p.id))
      .map((p) => portLabels(circuit, part)[p.id] ?? '');
  const withPorts = (part: PlacedPart, ports: readonly string[]): string => {
    const labels = ports.filter(Boolean).join(', ');
    return labels ? `${title(part)} (${labels})` : title(part);
  };

  report(
    'unknownPart',
    parts.filter((p) => isUnknownToAir(p) || isUnknownToOil(p) || isUnknownToElectric(p)),
  );

  report(
    'lonelyLink',
    parts.filter(
      (p) => isContinuation(p.type) && !parts.some((q) => q.id !== p.id && q.type === p.type && q.name === p.name),
    ),
  );
  report(
    'sameName',
    parts.filter((p) => sameNamed(parts, p).length > 0),
    [...parts.filter((p) => sameNamed(parts, p).length > 0).map((p) => p.name)],
  );

  const air = parts.filter((p) => p.type.startsWith('air.') && !isUnknownToAir(p));
  const working = air.filter((p) => valveOf(p) || p.type.includes('cylinder') || p.type.includes('drive'));
  if (working.length > 0 && !parts.some((p) => SOURCES.test(p.type))) report('noAir', working, []);
  const oil = parts.filter((p) => p.type.startsWith('oil.') && !isUnknownToOil(p));
  const driven = oil.filter((p) => valveOf(p) || /cylinder|motor/.test(p.type));
  if (driven.length > 0 && !parts.some((p) => p.type.includes('pump'))) report('noPump', driven, []);
  const leaking = [
    ...air.map((p) => ({ part: p, ports: openPorts(p, (port) => openPort(p, port) === 'leak') })),
    ...oil.map((p) => ({ part: p, ports: openPorts(p, (port) => isOilLeaking(p, port)) })),
  ].filter((p) => p.ports.length > 0);
  report(
    'openPort',
    leaking.map((l) => l.part),
    leaking.map((l) => withPorts(l.part, l.ports)),
  );

  report(
    'noSpring',
    parts.filter((p) => {
      const spec = valveOf(p);
      return spec !== undefined && lacksSpring(spec);
    }),
  );

  const electric = parts.filter((p) => p.type.startsWith('el.') && !isUnknownToElectric(p));
  if (electric.length > 0) {
    const others = electric.filter((p) => !p.type.startsWith('el.electrical-connection'));
    // a circuit that is fed from the mains needs no +24 V, a power supply gives it
    const isFed = electric.some((p) => MAINS.test(p.type));
    if (!isFed) {
      if (!electric.some((p) => p.type === 'el.electrical-connection-plus24-v')) report('noPlus', others, []);
      if (!electric.some((p) => p.type === 'el.electrical-connection-0-v')) report('noZero', others, []);
    }
    const isBare = (p: PlacedPart): boolean => HAS_CASE.test(p.type) && !joined.has(portKey(p.id, 'PE'));
    report('noPe', electric.filter(isBare));
    for (const lower of electric) {
      for (const { upper, upToA } of selectivityOf(circuit, lower))
        if (upToA === 0)
          out.push({ kind: 'notSelective', parts: [lower.id, upper.id], names: [title(lower), title(upper)] });
    }
    for (const w of thinWires(circuit)) {
      const part = parts.find((p) => p.id === w.part);
      if (part)
        out.push({ kind: 'wireThin', parts: [w.part], names: [title(part), String(w.breakerA), String(w.areaMm2)] });
    }
    // the third place of a changeover contact often stays free
    // and of the mains only those phases are used that are needed
    const loose = electric
      .filter((p) => !MAINS.test(p.type) && p.type !== 'el.terminal')
      // most terminals of a module stay free, but it needs its supply
      .map((p) => ({
        part: p,
        // the third terminal of a proportional solenoid tells where the spool is: it can stay free
        ports: openPorts(
          p,
          (port) =>
            port !== 'PE' &&
            (p.type !== 'el.proportional-valve-solenoid' || port !== 'n3') &&
            (!isModule(p.type) || port === '+' || port === '-'),
        ),
      }))
      .filter((l) => l.ports.length > (l.part.type.includes('changeover') ? 1 : 0));
    report(
      'openWire',
      loose.map((l) => l.part),
      loose.map((l) => withPorts(l.part, l.ports)),
    );
  }

  const coils = parts.filter((p) => isCoilOfValve(p.type));
  const coilNames = new Set(coils.map((p) => p.name));
  const solenoids = parts.flatMap((p) => {
    // a pump can also be set by hand
    return valveOf(p) ? solenoidSides(p).map((side) => ({ part: p, name: p.coils?.[side] ?? '' })) : [];
  });
  const switched = switchedCoils(circuit.grafcet);
  const alone = solenoids.filter((s) => !coilNames.has(s.name) && !switched.has(s.name));
  report(
    'solenoidWithoutCoil',
    alone.map((s) => s.part),
    alone.map((s) => s.name),
  );
  const solenoidNames = new Set(parts.flatMap((p) => solenoidSides(p).map((side) => p.coils?.[side] ?? '')));
  // Y1 can be a magnet of its own, a coil with the sign of a valve cannot
  report(
    'coilWithoutValve',
    coils.filter((p) => p.type !== 'el.solenoid' && !solenoidNames.has(p.name)),
  );

  if (circuit.grafcet) {
    const both = coils.filter((p) => switched.has(p.name));
    report('grafcetAndCoil', both);
    const cylinders = new Set(parts.map((p) => p.id));
    const lost = [
      ...[...switched].filter((name) => !solenoidNames.has(name)),
      ...(circuit.grafcet.steps.some((s) =>
        s.when.terms.some((term) => term.kind === 'rod' && !cylinders.has(term.cylinder)),
      )
        ? ['?']
        : []),
    ];
    if (lost.length > 0) out.push({ kind: 'grafcetUnknown', parts: [], names: lost });
    const stays = circuit.grafcet.steps.flatMap((s, i) => (s.when.terms.length === 0 ? [String(i + 1)] : []));
    if (stays.length > 0) out.push({ kind: 'grafcetStays', parts: [], names: stays });
  }

  for (const module of parts.filter((p) => isModule(p.type))) {
    const blocks = module.program?.blocks ?? [];
    const isWired = (terminal: string): boolean => joined.has(portKey(module.id, terminal));
    const tell = (kind: ProblemKind, terminals: readonly string[]): void => {
      if (terminals.length > 0)
        out.push({ kind, parts: [module.id], names: [title(module), [...new Set(terminals)].join(', ')] });
    };
    if (blocks.length === 0) {
      report('moduleEmpty', [module]);
      continue;
    }
    const own = (type: 'I' | 'Q' | 'AI' | 'AQ'): string[] =>
      blocks.filter((b) => b.type === type).map((b) => `${type}${b.n}`);
    tell(
      'moduleInput',
      [...own('I'), ...own('AI')].filter((t) => !isWired(t)),
    );
    tell(
      'moduleOutput',
      [...own('Q'), ...own('AQ')].filter((t) => !isWired(t)),
    );
    const known = new Set([...own('I'), ...own('Q'), ...own('AI'), ...own('AQ')]);
    tell(
      'moduleUnused',
      portsOf(module)
        .map((p) => p.id)
        .filter((t) => /^A?[IQ]/.test(t) && isWired(t) && !known.has(t)),
    );
  }

  const relays = new Set(parts.filter((p) => isRelay(p.type)).map((p) => p.name));
  report(
    'contactWithoutRelay',
    parts.filter((p) => isRelayContact(p.type) && !relays.has(p.name)),
  );
  report(
    'sensorWithoutCylinder',
    parts.filter((p) => watchesRod(p) && !cylinderOf(parts, p)),
  );
  return out;
};
