import { type Mark, strokeLine } from '../../circuit/labels.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import { useT } from '../state/text.ts';

/** Shows that the mark of a limit switch can be dragged: the way along the stroke, two arrows and the percent */
export const MarkHandle = ({
  cylinder,
  mark,
  active,
}: {
  readonly cylinder: PlacedPart;
  readonly mark: Mark;
  /** The mouse is on it: the text says what to do */
  readonly active: boolean;
}) => {
  const t = useT();
  const way = strokeLine(cylinder);
  if (!way) return null;
  const [a, b] = way;
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
  const c = { x: (mark.from.x + mark.to.x) / 2, y: (mark.from.y + mark.to.y) / 2 };
  const arrow = (s: 1 | -1): string => {
    const [x, y] = [c.x + ux * s * 2.4, c.y + uy * s * 2.4];
    return `M${c.x + ux * s * 0.9} ${c.y + uy * s * 0.9}L${x} ${y}M${x - ux * s * 0.9 - uy * 0.7} ${y - uy * s * 0.9 + ux * 0.7}L${x} ${y}L${x - ux * s * 0.9 + uy * 0.7} ${y - uy * s * 0.9 - ux * 0.7}`;
  };
  const upright = Math.abs(uy) > 0.5;
  // the text stands behind the names, away from the cylinder
  const out = { x: mark.text.x - mark.from.x, y: mark.text.y - mark.from.y };
  const far = Math.hypot(out.x, out.y) || 1;
  const at = upright
    ? { x: mark.text.x + (out.x / far) * 6, y: mark.text.y + 1 }
    : { x: mark.text.x, y: mark.text.y + (out.y < 0 ? -2.8 : 4) };
  return (
    <g className="mark-handle">
      <path className="way" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} />
      <path d={arrow(-1) + arrow(1)} />
      <text x={at.x} y={at.y} textAnchor={upright ? (out.x > 0 ? 'start' : 'end') : 'middle'} fontSize="2.6">
        {active ? t('dragMark', mark.pct) : `${mark.pct} %`}
      </text>
    </g>
  );
};
