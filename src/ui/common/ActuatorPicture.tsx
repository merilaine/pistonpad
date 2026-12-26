import type { Actuator } from '../../catalog/types.ts';
import { ACTUATOR_WIDTH, drawActuator } from '../../catalog/valve.ts';
import type { MessageKey } from '../../i18n/index.ts';

export interface Control {
  readonly key: MessageKey;
  /** Pieces beside the valve, the nearest one first: a pilot stage stands between the valve and its solenoid */
  readonly kinds: readonly Actuator[];
}

export interface ControlGroup {
  readonly key: MessageKey;
  readonly controls: readonly Control[];
}

const one = (key: MessageKey, ...kinds: readonly Actuator[]): Control => ({ key, kinds });

/** Ways of operating a valve that can be chosen by hand. A side can have one of every group */
export const controlGroups = (oil: boolean): readonly ControlGroup[] => [
  {
    key: 'byHand',
    controls: [
      one('ctlPush', 'push'),
      one('ctlPushD', 'sel'),
      one('ctlDome', 'dome'),
      one('ctlDomeD', 'domeD'),
      one('ctlHand', 'lev'),
      one('ctlHandD', 'levD'),
      one('ctlPedal', 'ped'),
      one('ctlPedalD', 'pedD'),
    ],
  },
  {
    key: 'byMachine',
    controls: [
      one('ctlPlunger', 'plu'),
      one('ctlRoller', 'rol'),
      ...(oil ? [] : [one('ctlRollerPilot', 'int', 'rol')]),
      one('ctlIdle', 'idl'),
      one('ctlIdleBack', 'idr'),
      ...(oil ? [] : [one('ctlMagnet', 'mag')]),
    ],
  },
  {
    key: oil ? 'bySignalOil' : 'bySignal',
    controls: [
      one('ctlSol', 'sol'),
      ...(oil ? [] : [one('ctlSolPilot', 'int', 'sol')]),
      one(oil ? 'ctlOil' : 'ctlAir', 'pil'),
    ],
  },
  { key: 'bySpring', controls: [one('ctlSpring', 'spr'), ...(oil ? [] : [one('ctlAirSpring', 'air')])] },
];

/** A way of operating a valve with the edge of the valve it stands at */
export const ActuatorPicture = ({
  kinds,
  side,
}: {
  readonly kinds: readonly Actuator[];
  readonly side: 'left' | 'right';
}) => {
  const sign = side === 'left' ? -1 : 1;
  let edge = 0;
  const drawn = kinds.map((kind) => {
    const piece = drawActuator(kind, edge, sign, 0);
    edge += sign * ACTUATOR_WIDTH[kind];
    return { kind, ...piece };
  });
  return (
    <svg
      className="actuator"
      viewBox={side === 'left' ? '-26 -14 36 28' : '-10 -14 36 28'}
      width="51"
      height="40"
      fill="none"
      stroke="#17242B"
      strokeWidth="1.2"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={`M${-7 * sign} -8.5H0V8.5H${-7 * sign}`} />
      {drawn.map((p) => (
        <g key={p.kind}>
          <path d={p.d} />
          {p.solid && <path d={p.solid} fill="#17242B" />}
        </g>
      ))}
    </svg>
  );
};
