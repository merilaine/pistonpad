import { partMatrix } from '../../circuit/draw.ts';
import { bodyOf, type PlacedPort, portsOf } from '../../circuit/parts.ts';
import type { Circuit } from '../../circuit/types.ts';
import { UNIT_MM } from '../../geometry.ts';

/** The port under the mouse and the way through the valve behind it */
export const PortGlow = ({
  port,
  circuit,
  bad,
}: {
  readonly port: PlacedPort;
  readonly circuit: Circuit;
  readonly bad: boolean;
}) => {
  const part = circuit.parts.find((p) => p.id === port.part);
  const flows = part ? (bodyOf(part)?.flows.filter((f) => f.ports.includes(port.id)) ?? []) : [];
  const joined = new Set(flows.flatMap((f) => f.ports));
  return (
    <>
      {part && flows.length > 0 && (
        <g transform={`matrix(${partMatrix(part).join(' ')})`}>
          {flows.map((f) => (
            <path key={f.d} className="flow" d={f.d} strokeWidth={0.7 / UNIT_MM} />
          ))}
        </g>
      )}
      {part &&
        portsOf(part)
          .filter((p) => joined.has(p.id) && p.id !== port.id)
          .map((p) => <circle key={p.id} className="spot" cx={p.x} cy={p.y} r="0.8" />)}
      <circle className={bad ? 'glow bad' : 'glow'} cx={port.x} cy={port.y} r="1.15" />
    </>
  );
};
