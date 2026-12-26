import { partMatrix } from '../../circuit/draw.ts';
import { bodyOf } from '../../circuit/parts.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import { type Dir, UNIT_MM } from '../../geometry.ts';

/** Less than this is not seen, litres per second */
const QUIET = 0.004;

interface Place {
  readonly x: number;
  readonly y: number;
  readonly dir: Dir;
}

/** Exhausts inside symbols that are drawn as one piece, symbol units */
const OUTLETS: Readonly<Record<string, Place>> = {
  'air.quick-exhaust-valve': { x: 26, y: 0, dir: 'r' },
  'air.vacuum-ejector': { x: 28, y: 0, dir: 'r' },
  'air.time-delay-valve-normally-closed': { x: 6.8, y: 14.5, dir: 'd' },
  'air.time-delay-valve-normally-open': { x: 6.8, y: 14.5, dir: 'd' },
  'air.pressure-sequence-valve': { x: 36.25, y: 13.5, dir: 'd' },
};

const TURN: Readonly<Record<Dir, number>> = { d: 0, l: 90, u: 180, r: 270 };

const placeOf = (part: PlacedPart, port: string): Place | undefined => {
  const body = bodyOf(part);
  if (!body) return undefined;
  if (body.moves?.kind === 'valve') {
    const vent = body.moves.vents.find((v) => v.port === port);
    if (vent) return { x: vent.x, y: vent.y + 1, dir: 'd' };
  }
  const own = body.ports.find((p) => p.id === port);
  if (own) return { x: own.x / UNIT_MM, y: own.y / UNIT_MM, dir: own.dir };
  if (port !== 'out') return undefined;
  return OUTLETS[part.type] ?? { x: 0, y: body.box.y1 / UNIT_MM + 1, dir: 'd' };
};

/** Oil that runs out of an open port: drops fall one after another, however the part is turned */
const Drops = ({
  part,
  seen,
}: {
  readonly part: PlacedPart;
  readonly seen: readonly (readonly [string, number])[];
}) => {
  const [a, b, c, d, e, f] = partMatrix(part);
  return seen.map(([port, flow]) => {
    const at = placeOf(part, port);
    if (!at) return null;
    const [x, y] = [a * at.x + c * at.y + e, b * at.x + d * at.y + f];
    return (
      <g key={port} className="drops" transform={`translate(${x} ${y}) scale(${0.7 + 0.5 * Math.min(1, flow / 0.07)})`}>
        <path d="M0 .6C-.5 1.5 -.9 2 -.9 2.7A.9 .9 0 0 0 .9 2.7C.9 2 .5 1.5 0 .6z" />
        <path d="M0 .6C-.5 1.5 -.9 2 -.9 2.7A.9 .9 0 0 0 .9 2.7C.9 2 .5 1.5 0 .6z" />
      </g>
    );
  });
};

/** Air that leaves the circuit: a fan of short strokes that runs away from the outlet */
export const Jets = ({
  part,
  jets,
}: {
  readonly part: PlacedPart;
  readonly jets: Readonly<Record<string, number>>;
}) => {
  const seen = Object.entries(jets).filter(([, flow]) => flow > QUIET);
  if (seen.length === 0) return null;
  if (part.type.startsWith('oil.')) return <Drops part={part} seen={seen} />;
  return (
    <g transform={`matrix(${partMatrix(part).join(' ')})`}>
      {seen.map(([port, flow]) => {
        const at = placeOf(part, port);
        if (!at) return null;
        const power = Math.min(1, Math.sqrt(flow / 0.3));
        const length = 7 + 9 * power;
        return (
          <g
            key={port}
            className="jet"
            transform={`translate(${at.x} ${at.y}) rotate(${TURN[at.dir]})`}
            opacity={0.35 + 0.65 * power}
          >
            <path
              d={`M0 0V${length}M-1.6 0L-${length * 0.36} ${length * 0.88}M1.6 0L${length * 0.36} ${length * 0.88}`}
            />
          </g>
        );
      })}
    </g>
  );
};
