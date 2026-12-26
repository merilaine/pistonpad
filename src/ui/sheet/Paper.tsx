import type { PlacedSheet } from '../../circuit/sheet.ts';
import { GRID_MM } from '../../geometry.ts';

/** The white sheet with the points of the grid */
export const Paper = ({
  sheet,
  dots,
  step = GRID_MM,
}: {
  readonly sheet: PlacedSheet;
  readonly dots: boolean;
  readonly step?: number;
}) => (
  <>
    <defs>
      <pattern id="grid" width={step} height={step} patternUnits="userSpaceOnUse">
        <circle cx="0" cy="0" r="0.16" />
        <circle cx={step} cy="0" r="0.16" />
        <circle cx="0" cy={step} r="0.16" />
        <circle cx={step} cy={step} r="0.16" />
      </pattern>
    </defs>
    <rect className="paper" x={sheet.x} width={sheet.widthMm} height={sheet.heightMm} />
    {dots && <rect className="dots" x={sheet.x} width={sheet.widthMm} height={sheet.heightMm} fill="url(#grid)" />}
  </>
);
