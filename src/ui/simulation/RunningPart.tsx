import { memo, type ReactNode } from 'react';
import { CHOICES } from '../../catalog/choices.ts';
import { springPath } from '../../catalog/make.ts';
import { isModule, moduleBody } from '../../catalog/module.ts';
import type { Actuator, Moves, Shape } from '../../catalog/types.ts';
import { ACTUATOR_WIDTH, type ActuatorPiece } from '../../catalog/valve.ts';
import { RUNNING } from '../../circuit/colours.ts';
import { partMatrix } from '../../circuit/draw.ts';
import { terminalTexts } from '../../circuit/labels.ts';
import { bodyOf } from '../../circuit/parts.ts';
import { INK, LINE_MM } from '../../circuit/shapes.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import { UNIT_MM } from '../../geometry.ts';
import type { PartState } from '../../simulation/types.ts';
import { Items } from '../common/Items.tsx';
import { Jets } from './Jets.tsx';

const WIDTH = LINE_MM / UNIT_MM;
/** Colours that tell what works. The lines of a part stay black */
const CURRENT_FILL = RUNNING.coil;
const AIR_FILL = '#BBD3F5';

type Kind<K extends Moves['kind']> = Extract<Moves, { kind: K }>;

const Strokes = ({ shape, fill = 'none' }: { readonly shape: Shape; readonly fill?: string }) => (
  <>
    {shape.body && <path d={shape.body} fill="#fff" stroke="none" />}
    {shape.d && <path d={shape.d} fill={fill} />}
    {shape.dashed && <path d={shape.dashed} fill="none" strokeDasharray="3 2" />}
    {shape.solid && <path d={shape.solid} fill={INK} />}
  </>
);

const SPRINGS: readonly Actuator[] = ['spr', 'sprs', 'air'];

/** A button goes in, a spring is squeezed, a solenoid and a pilot piston light up */
const Piece = ({
  piece,
  on,
  squeeze,
}: {
  readonly piece: ActuatorPiece;
  readonly on: boolean;
  readonly squeeze: number;
}) => {
  const isSpring = SPRINGS.includes(piece.kind);
  const isElectric = piece.kind === 'sol' || piece.kind === 'prop';
  const scale = isSpring
    ? 1 - 0.45 * Math.max(0, Math.min(1, squeeze))
    : on && !isElectric && piece.kind !== 'pil' && piece.kind !== 'int'
      ? 0.72
      : 1;
  const fill = !on ? 'none' : isElectric ? CURRENT_FILL : piece.kind === 'pil' ? AIR_FILL : 'none';
  return (
    <g
      className={isSpring ? undefined : 'pressed'}
      style={{ transform: `translateX(${piece.edge}px) scaleX(${scale}) translateX(${-piece.edge}px)` }}
    >
      <path d={piece.d} fill={fill} />
      {piece.solid && <path d={piece.solid} fill={INK} />}
    </g>
  );
};

/** A pilot stage works together with the solenoid or the roller before it */
const works = (state: PartState, side: 'left' | 'right', kind: Actuator): boolean =>
  (state.by ?? '')
    .split(' ')
    .some((k) => k === `${side}/${kind}` || (kind === 'int' && k.startsWith(`${side}/`) && /sol|rol|idl/.test(k)));

const Valve = ({ moves, state }: { readonly moves: Kind<'valve'>; readonly state: PartState }) => {
  const slide = state.slide ?? moves.rest;
  const shift = (moves.rest - slide) * moves.cell;
  // springs are free in the rest position of three and more, or at their own end of two
  const { count, rest } = moves;
  const squeeze =
    count === 2
      ? { left: slide, right: 1 - slide }
      : { left: (slide - rest) / Math.max(1, count - 1 - rest), right: (rest - slide) / Math.max(1, rest) };
  // the tube to a pilot port stays, the body leaves it: the gap is closed with a line
  const pilots = [...moves.left, ...moves.right].filter((p) => p.kind === 'pil');
  return (
    <>
      <Strokes shape={moves.still} />
      {Math.abs(shift) > 0.01 &&
        pilots.map((p) => {
          const end = p.edge + p.sign * ACTUATOR_WIDTH.pil * p.k;
          return <path key={p.sign} d={`M${end} ${p.y}H${end + shift}`} fill="none" />;
        })}
      <g transform={`translate(${shift} 0)`}>
        <Strokes shape={moves.body} />
        {moves.left.map((p) => (
          <Piece key={`l${p.kind}`} piece={p} on={works(state, 'left', p.kind)} squeeze={squeeze.left} />
        ))}
        {moves.right.map((p) => (
          <Piece key={`r${p.kind}`} piece={p} on={works(state, 'right', p.kind)} squeeze={squeeze.right} />
        ))}
      </g>
    </>
  );
};

/** The rod can be moved without a simulation too: in the window of a cylinder */
export const Cylinder = ({ moves, state }: { readonly moves: Kind<'cylinder'>; readonly state: PartState }) => {
  const shift = moves.from + (moves.to - moves.from) * (state.stroke ?? 0);
  const { spring } = moves;
  const face = spring ? spring.piston + shift : 0;
  return (
    <>
      <Strokes shape={moves.still} />
      {/* the outer tube of a telescopic cylinder comes to its end at half of the stroke */}
      <g transform={`translate(${moves.inner ? Math.min(shift, moves.to / 2) : shift} 0)`}>
        <Strokes shape={moves.piston} />
      </g>
      {moves.first && (
        <g transform={`translate(${moves.first.to * (state.first ?? 0)} 0)`}>
          <Strokes shape={moves.first.shape} />
        </g>
      )}
      {moves.inner && (
        <g transform={`translate(${shift} 0)`}>
          <Strokes shape={moves.inner} />
        </g>
      )}
      {spring && (
        <path
          d={
            spring.side === 'right'
              ? springPath(face, spring.fixed, spring.height)
              : springPath(spring.fixed, face, spring.height)
          }
          transform={spring.middle ? `translate(0 ${spring.middle})` : undefined}
          fill="none"
        />
      )}
    </>
  );
};

const Contact = ({ moves, state }: { readonly moves: Kind<'contact'>; readonly state: PartState }) => {
  const on = state.on ?? 0;
  return (
    <>
      <Strokes shape={moves.still} />
      {moves.levers.map(({ d, pivot }) => (
        <path
          key={pivot.x}
          d={d}
          fill="none"
          transform={`rotate(${Math.round(on * moves.angle * 10) / 10} ${pivot.x} ${pivot.y})`}
        />
      ))}
      {moves.pusher && <path d={moves.pusher} fill="none" transform={`translate(${(moves.shift ?? 3.4) * on} 0)`} />}
    </>
  );
};

/** Marks that go round the symbol of a motor */
const Turning = ({ radius, turn }: { readonly radius: number; readonly turn: number }) => (
  <g transform={`rotate(${Math.round(turn) % 360})`}>
    {[0, 120, 240].map((a) => (
      <circle key={a} r="1.1" cx={radius * 0.74} transform={`rotate(${a})`} fill="#1259C3" stroke="none" />
    ))}
  </g>
);

/** White light on white paper is seen by the warm ring around it */
const WHITE_LIGHT = CHOICES.lampColour?.[0]?.colour;
const WHITE_GLOW = '#E3BC3F';

/** Colour a lamp shines in. What is not a lamp has none */
const lightOf = (part: PlacedPart): string | undefined =>
  CHOICES.lampColour?.find((c) => c.value === part.fields.lampColour)?.colour;

const picture = (shape: Shape, moves: Moves | undefined, state: PartState, light: string | undefined): ReactNode => {
  switch (moves?.kind) {
    case 'valve':
      return <Valve moves={moves} state={state} />;
    case 'cylinder':
      return <Cylinder moves={moves} state={state} />;
    case 'contact':
      return <Contact moves={moves} state={state} />;
    case 'coil':
    case 'lamp':
      return (
        <>
          {light && (state.on ?? 0) > 0 && (
            <g opacity={state.on} stroke={light === WHITE_LIGHT ? WHITE_GLOW : light} fill="none">
              <path d={moves.area} strokeWidth="16" strokeOpacity="0.14" />
              <path d={moves.area} strokeWidth="8" strokeOpacity="0.28" />
            </g>
          )}
          <path d={moves.area} fill={light ?? CURRENT_FILL} fillOpacity={state.on ?? 0} stroke="none" />
          <Strokes shape={shape} />
        </>
      );
    case 'motor':
      return (
        <>
          <Strokes shape={shape} />
          <Turning radius={moves.radius} turn={state.turn ?? 0} />
        </>
      );
    case 'vane': {
      const angle = ((moves.from + (moves.to - moves.from) * (state.stroke ?? 0)) * Math.PI) / 180;
      const { x, y } = moves.centre;
      return (
        <>
          <Strokes shape={shape} />
          <path
            d={`M${x} ${y}L${x + moves.radius * Math.cos(angle)} ${y + moves.radius * Math.sin(angle)}`}
            fill="none"
            strokeWidth={WIDTH * 2.4}
          />
        </>
      );
    }
    case 'fuse':
      return (
        <>
          <Strokes shape={moves.still} />
          {!state.on && <path d={moves.wires} fill="none" />}
        </>
      );
    case 'gate':
      return (
        <>
          <Strokes shape={moves.still} />
          <path
            d={moves.arrow}
            fill="none"
            transform={`translate(${Math.round((moves.closed + (moves.open - moves.closed) * (state.on ?? 0)) * 100) / 100} 0)`}
          />
        </>
      );
    case 'shut':
      return (
        <>
          <Strokes shape={shape} />
          <path d={moves.area} fill={INK} fillOpacity={state.on ?? 0} />
        </>
      );
    case 'store':
      return (
        <>
          <path
            d={moves.area}
            fill={AIR_FILL}
            stroke="none"
            style={{ clipPath: `inset(${Math.round(1000 * (1 - (state.on ?? 0))) / 10}% 0 0 0)` }}
          />
          <Strokes shape={shape} />
        </>
      );
    case 'gauge':
      return (
        <>
          <Strokes shape={moves.still} />
          {/* the needle is drawn at 45°, the scale goes from lower left to lower right */}
          <path
            d={moves.needle}
            fill="none"
            transform={`rotate(${Math.round((-180 + 270 * (state.needle ?? 0)) * 10) / 10} ${moves.centre.x} ${moves.centre.y})`}
          />
        </>
      );
    default:
      return <Strokes shape={shape} />;
  }
};

const same = (a: PartState, b: PartState): boolean => {
  const near = (x: number | undefined, y: number | undefined): boolean => Math.abs((x ?? 0) - (y ?? 0)) < 0.0008;
  const [p, q] = [a.jets ?? {}, b.jets ?? {}];
  return (
    near(a.slide, b.slide) &&
    a.by === b.by &&
    a.lit === b.lit &&
    near(a.stroke, b.stroke) &&
    near(a.first, b.first) &&
    near(a.on, b.on) &&
    near(a.turn, b.turn) &&
    near(a.needle, b.needle) &&
    Object.keys({ ...p, ...q }).every((k) => near(p[k], q[k]))
  );
};

/** Logic module: the terminals that have a signal are filled */
const Module = ({ part, lit }: { readonly part: PlacedPart; readonly lit: string }) => {
  const { names, cell, shape } = moduleBody(part.fields);
  const on = new Set(lit.split(' '));
  const [w, h] = [cell.w / UNIT_MM, cell.h / UNIT_MM];
  return (
    <>
      <path d={shape.body} fill="#fff" stroke="none" />
      {names
        .filter((n) => on.has(n.name))
        .map((n) => (
          <rect
            key={n.name}
            x={n.x / UNIT_MM - w / 2}
            y={n.y / UNIT_MM - h / 2}
            width={w}
            height={h}
            fill={CURRENT_FILL}
            stroke="none"
          />
        ))}
      <path d={shape.d} fill="none" />
    </>
  );
};

/** One part at work, drawn from the pieces of its symbol */
export const RunningPart = memo(
  ({ part, state }: { readonly part: PlacedPart; readonly state: PartState }) => {
    const body = bodyOf(part);
    if (!body) return null;
    return (
      <>
        <g
          transform={`matrix(${partMatrix(part).join(' ')})`}
          stroke={INK}
          strokeWidth={WIDTH}
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          {isModule(part.type) ? (
            <Module part={part} lit={state.lit ?? ''} />
          ) : (
            picture(body.shape, body.moves, state, lightOf(part))
          )}
        </g>
        {isModule(part.type) && <Items items={terminalTexts(part)} />}
        {state.jets && <Jets part={part} jets={state.jets} />}
      </>
    );
  },
  (a, b) => a.part === b.part && same(a.state, b.state),
);
RunningPart.displayName = 'RunningPart';
