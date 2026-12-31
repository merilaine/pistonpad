import type { CSSProperties } from 'react';
import type { Domain } from '../../catalog/types.ts';

/** Hydraulics is brown, everything else is blue */
export const coloursOf = (domain: Domain | undefined): CSSProperties => {
  const oil = domain === 'hydraulic';
  return { '--accent': oil ? '#A8430B' : '#1259C3', '--tint': oil ? '#FBEFE8' : '#EAF1FC' } as CSSProperties;
};
