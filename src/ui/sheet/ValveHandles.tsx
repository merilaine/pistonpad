import type { ValveSpec } from '../../catalog/types.ts';
import { bodyEdges } from '../../catalog/valve.ts';
import { pathOf } from '../../circuit/draw.ts';
import { partBox, valveOf } from '../../circuit/parts.ts';
import type { Circuit, PlacedPart } from '../../circuit/types.ts';
import { type Point, transformPoint, UNIT_MM } from '../../geometry.ts';
import { useEditor } from '../state/editor.ts';
import { useT } from '../state/text.ts';

/** Edge of the body in millimetres from the middle of the part */
export const edgeOf = (spec: ValveSpec, side: 'left' | 'right'): number =>
  bodyEdges(spec)[side === 'left' ? 0 : 1] * UNIT_MM;

/** The mouse on its way from a valve to the settings button keeps the button in place */
export const overHandles = (circuit: Circuit, p: Point): PlacedPart | undefined =>
  circuit.parts.find((part) => {
    const b = partBox(part);
    return valveOf(part) !== undefined && p.x > b.x1 - 6 && p.x < b.x1 + 5 && p.y > b.y0 - 9 && p.y < b.y0;
  });

/** Small "+" on an empty edge of a valve and the button that opens all its settings */
export const ValveHandles = ({
  part,
  mouse,
  onAdd,
}: {
  readonly part: PlacedPart;
  readonly mouse: Point | null;
  readonly onAdd: (side: 'left' | 'right') => void;
}) => {
  const t = useT();
  const spec = valveOf(part);
  if (!spec || !mouse) return null;
  const at = (x: number, y: number): Point => {
    const p = transformPoint({ x, y }, part.rotation, part.mirrored);
    return { x: part.x + p.x, y: part.y + p.y };
  };
  const box = partBox(part);
  // above the name, so that it does not cover it
  const button = { x: box.x1 + 1, y: box.y0 - 5.4 };
  return (
    <>
      {(['left', 'right'] as const)
        .filter((side) => spec[side].length === 0)
        .map((side) => {
          const x = edgeOf(spec, side);
          const c = at(x, 0);
          if (Math.hypot(c.x - mouse.x, c.y - mouse.y) > 5.5) return null;
          return (
            // biome-ignore lint/a11y/useSemanticElements: a button element cannot live inside SVG
            <g
              key={side}
              className="plus"
              role="button"
              tabIndex={-1}
              aria-label={t('addControl')}
              onPointerDown={(e) => {
                e.stopPropagation();
                onAdd(side);
              }}
            >
              <path d={pathOf([at(x, -5), at(x, 5)])} />
              <circle cx={c.x} cy={c.y} r="1.7" />
              <path className="cross" d={`M${c.x - 0.8} ${c.y}h1.6M${c.x} ${c.y - 0.8}v1.6`} />
              <circle className="area" cx={c.x} cy={c.y} r="2.6" />
            </g>
          );
        })}
      {/* biome-ignore lint/a11y/useSemanticElements: a button element cannot live inside SVG */}
      <g
        className="tune"
        role="button"
        tabIndex={-1}
        aria-label={t('setUpValve')}
        transform={`translate(${button.x - 2.6} ${button.y - 2.6})`}
        onPointerDown={(e) => {
          e.stopPropagation();
          useEditor.setState({ valveOf: part.id, selection: [part.id] });
        }}
      >
        <rect width="5.2" height="5.2" rx="1.1" />
        <path d="M1.1 1.9h1.6M3.7 1.9h.5M1.1 3.3h.5M2.6 3.3h1.6M3.2 1.3v1.2M2.1 2.7v1.2" />
      </g>
    </>
  );
};
