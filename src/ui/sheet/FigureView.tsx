import { figureItems } from '../../circuit/draw.ts';
import type { Figure } from '../../circuit/types.ts';
import { Items } from '../common/Items.tsx';
import { figureBox } from './hit.ts';

/** A text, a shape or a picture with its handle when it is selected */
export const FigureView = ({
  figure,
  selected,
  hidden,
}: {
  readonly figure: Figure;
  readonly selected: boolean;
  readonly hidden: boolean;
}) => {
  if (hidden) return null;
  const b = figureBox(figure);
  return (
    <>
      <Items items={figureItems(figure)} />
      {selected && (
        <>
          <rect className="around" x={b.x0 - 0.8} y={b.y0 - 0.8} width={b.x1 - b.x0 + 1.6} height={b.y1 - b.y0 + 1.6} />
          {figure.kind !== 'text' && <circle className="handle" cx={b.x1} cy={b.y1} r="1.1" />}
        </>
      )}
    </>
  );
};
