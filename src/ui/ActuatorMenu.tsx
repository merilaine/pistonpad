import type { Actuator, ValveSpec } from '../catalog/types.ts';
import { GRID_MM } from '../geometry.ts';
import type { MessageKey } from '../i18n/index.ts';
import { useT } from './t.ts';

export interface Control {
  readonly key: MessageKey;
  readonly kinds: readonly Actuator[];
}

/** Ways of operating a valve that can be chosen by hand */
export const controls = (oil: boolean): readonly Control[] => [
  { key: 'ctlSol', kinds: ['sol'] },
  { key: 'ctlPush', kinds: ['push'] },
  { key: 'ctlLever', kinds: ['sel'] },
  { key: 'ctlHand', kinds: ['lev'] },
  { key: 'ctlRoller', kinds: ['rol'] },
  { key: 'ctlIdle', kinds: ['idl'] },
  { key: oil ? 'ctlOil' : 'ctlAir', kinds: ['pil'] },
  { key: 'ctlSpring', kinds: ['spr'] },
  ...(oil ? [] : [{ key: 'ctlAirSpring', kinds: ['air'] } as const]),
];

/** Half of the body width in millimetres */
export const halfWidth = (spec: ValveSpec): number => {
  const cell = spec.ports === '8' ? 8 : Number(spec.ports) >= 5 ? 6 : 4;
  return (spec.cells.length * cell * GRID_MM) / 2;
};

export const ActuatorMenu = ({
  x,
  y,
  oil,
  onPick,
}: {
  readonly x: number;
  readonly y: number;
  readonly oil: boolean;
  readonly onPick: (kinds: readonly Actuator[]) => void;
}) => {
  const t = useT();
  return (
    <div className="popup" role="menu" aria-label={t('addControl')} style={{ left: x, top: y + 14 }}>
      {controls(oil).map((c) => (
        <button key={c.key} type="button" role="menuitem" onClick={() => onPick(c.kinds)}>
          {t(c.key)}
        </button>
      ))}
    </div>
  );
};
