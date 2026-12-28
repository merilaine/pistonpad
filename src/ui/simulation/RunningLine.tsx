import { memo } from 'react';
import type { Medium } from '../../catalog/types.ts';
import { RUNNING } from '../../circuit/colours.ts';
import { pathOf } from '../../circuit/draw.ts';
import { EARTH_COLOUR } from '../../circuit/wires.ts';
import type { Point } from '../../geometry.ts';

/** From pale to dark blue: the higher the pressure, the darker and thicker the line */
const PALE = [143, 184, 232] as const;
const DARK = [11, 58, 150] as const;
const EMPTY = '#8A989F';

const mix = (k: number): string => `rgb(${PALE.map((v, i) => Math.round(v + ((DARK[i] ?? 0) - v) * k)).join(' ')})`;

const look = (
  medium: Medium,
  share: number,
  flows: boolean,
  colour?: string,
  hot = false,
): { stroke: string; width: number; dash: string } => {
  if (medium === 'electric') {
    // a wire with a colour keeps it: voltage makes it thicker, the current shows as dashes
    if (hot) return { stroke: RUNNING.hot, width: 1.05, dash: '#fff' };
    if (colour) return { stroke: colour, width: flows ? 0.95 : share > 0.4 ? 0.65 : 0.45, dash: '#fff' };
    if (flows) return { stroke: RUNNING.current, width: 0.95, dash: '#fff' };
    return share > 0.4
      ? { stroke: RUNNING.live, width: 0.55, dash: '#fff' }
      : { stroke: '#17242B', width: 0.4, dash: '#fff' };
  }
  if (share < 0.01) return { stroke: flows ? mix(0) : EMPTY, width: 0.45, dash: '#1259C3' };
  return { stroke: mix(share), width: 0.55 + 0.6 * share, dash: share > 0.35 ? '#fff' : '#1259C3' };
};

/** A tube or a wire at work: its colour shows the pressure, dashes run where the air or the current goes */
export const RunningLine = memo(
  ({
    points,
    medium,
    share,
    dash,
    flows,
    pilot,
    colour,
    hot = false,
  }: {
    readonly points: readonly Point[];
    readonly medium: Medium;
    /** Pressure or voltage, 1 is the supply */
    readonly share: number;
    /** How far the dashes have run, millimetres */
    readonly dash: number;
    readonly flows: boolean;
    readonly pilot: boolean;
    readonly colour?: string | undefined;
    /** Hotter than its insulation carries */
    readonly hot?: boolean;
  }) => {
    const d = pathOf(points);
    const { stroke, width, dash: light } = look(medium, share, flows, colour, hot);
    return (
      <>
        <path d={d} fill="none" stroke={stroke} strokeWidth={width} strokeDasharray={pilot ? '2.6 1.1' : undefined} />
        {colour === EARTH_COLOUR && !flows && (
          <path d={d} fill="none" stroke="#F2C200" strokeWidth={width} strokeDasharray="2 2" />
        )}
        {flows && (
          <path
            className="running-dash"
            d={d}
            fill="none"
            stroke={light}
            strokeWidth={Math.max(0.3, width * 0.42)}
            strokeDasharray="1.5 2.6"
            strokeDashoffset={-dash}
          />
        )}
      </>
    );
  },
);
RunningLine.displayName = 'RunningLine';
