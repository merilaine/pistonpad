import { Fragment } from 'react';
import type { Actuator } from '../../catalog/types.ts';
import { ActuatorPicture, controlGroups } from '../common/ActuatorPicture.tsx';
import { useT } from '../state/text.ts';
import { type Avoid, useInside } from './useInside.ts';

/** List of ways to operate a valve that opens at its edge */
export const ActuatorMenu = ({
  x,
  y,
  oil,
  side,
  avoid,
  onPick,
}: {
  readonly x: number;
  readonly y: number;
  readonly oil: boolean;
  readonly side: 'left' | 'right';
  /** Left and right side of the valve */
  readonly avoid: Avoid;
  readonly onPick: (kinds: readonly Actuator[]) => void;
}) => {
  const t = useT();
  const place = useInside(x - 168, y + 14, avoid);
  return (
    <div ref={place} className="popup" role="menu" aria-label={t('addControl')}>
      {controlGroups(oil).map((g) => (
        <Fragment key={g.key}>
          <h3>{t(g.key)}</h3>
          {g.controls.map((c) => (
            <button key={c.key} type="button" role="menuitem" onClick={() => onPick(c.kinds)}>
              <ActuatorPicture kinds={c.kinds} side={side} />
              <span>{t(c.key)}</span>
            </button>
          ))}
        </Fragment>
      ))}
    </div>
  );
};
