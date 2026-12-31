import { Fragment, useMemo } from 'react';
import { isContinuation, isWireMark } from '../../catalog/links.ts';
import { marksOf, NAME_MM, namePlace, textScale, valueText } from '../../circuit/labels.ts';
import { linkedParts, onOtherSheets } from '../../circuit/linked.ts';
import { isCylinder } from '../../circuit/links.ts';
import { partBox, portsOf, valveOf } from '../../circuit/parts.ts';
import type { Circuit, PlacedPart } from '../../circuit/types.ts';
import type { Point } from '../../geometry.ts';
import { useLang, useT } from '../state/text.ts';
import { goToPart, sheetName } from './jump.ts';

const SIZE_MM = 2.3;
/** At the arrow of a line the link is what one looks for */
const ARROW_SIZE_MM = 3;
/** Width of a letter of the names, as a part of its size */
const LETTER = 0.66;

interface Jump {
  readonly key: string;
  readonly at: Point;
  readonly anchor: 'start' | 'end';
  readonly size: number;
  readonly to: PlacedPart;
}

/** Links "→ Sheet 2" beside parts that go on at another sheet: a relay and its contacts, a cylinder and its switches */
export const Jumps = ({
  circuit,
  parts,
  onJump = goToPart,
}: {
  readonly circuit: Circuit;
  readonly parts: readonly PlacedPart[];
  /** A sheet in a window of its own turns there */
  readonly onJump?: ((to: PlacedPart) => void) | undefined;
}) => {
  const t = useT();
  const lang = useLang();
  const jumps = useMemo((): Jump[] => {
    if (!circuit.moreSheets?.length) return [];
    return parts.flatMap((part): Jump[] => {
      if (isWireMark(part.type)) return [];
      const linked = linkedParts(circuit.parts, part);
      const marks = isCylinder(part) ? marksOf(circuit, part) : [];
      const own = linked.filter((p) => !marks.some((m) => m.names.includes(p.name)));
      const at = namePlace(circuit, part);
      const size = isContinuation(part.type) ? ARROW_SIZE_MM * textScale(circuit, part) : SIZE_MM;
      const row = Math.max(3, size * 1.25);
      const value = valueText(part, lang);
      const isValve = valveOf(part) !== undefined;
      const k = textScale(circuit, part);
      // under a large name there can be the number of a contact, then the link stands behind the name
      const isCrowded =
        k > 1.15 && portsOf(part).some((p) => p.dir === 'd' && at.x > p.x - 1 && at.x < p.x + 1.1 + 4 * k);
      const isAbove = (at.y < partBox(part).y0 || isValve || isCrowded) && at.anchor === 'start';
      // a centring spring stands where the name of a valve would end
      const down = (isValve ? -3.6 : value ? 6.6 : 3.3) * k;
      const after = (part.name.length * NAME_MM + (value ? value.length * 2 + 2 : 0)) * LETTER * k + 1.2;
      return [
        ...onOtherSheets(circuit, part, own).map(
          (to, i): Jump => ({
            key: `${part.id}${to.id}`,
            at: isAbove
              ? { x: at.x + after, y: at.y - i * row }
              : { x: at.x, y: at.y + down + i * Math.sign(down) * row },
            anchor: at.anchor === 'end' ? 'end' : 'start',
            size,
            to,
          }),
        ),
        ...marks.flatMap((m) =>
          onOtherSheets(
            circuit,
            part,
            linked.filter((p) => m.names.includes(p.name)),
          ).map(
            (to, i): Jump => ({
              key: `${part.id}${m.pct}${to.id}`,
              at: { x: m.text.x - 2, y: m.text.y - 3 * k - i * 3 },
              anchor: 'start',
              size: SIZE_MM,
              to,
            }),
          ),
        ),
      ];
    });
  }, [circuit, parts, lang]);
  return (
    <>
      {jumps.map(({ key, at, anchor, size, to }) => {
        const label = `→ ${sheetName(circuit, to, t)}`;
        const width = label.length * size * 0.62;
        return (
          <Fragment key={key}>
            {/* biome-ignore lint/a11y/useSemanticElements: a button element cannot live inside SVG */}
            <g
              className="jump"
              role="button"
              tabIndex={0}
              aria-label={t('jumpTo', to.name, sheetName(circuit, to, t))}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (e.button === 0) onJump(to);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onJump(to);
              }}
            >
              <title>{t('jumpTo', to.name, sheetName(circuit, to, t))}</title>
              <rect
                x={anchor === 'end' ? at.x - width : at.x}
                y={at.y - size * 1.05}
                width={width}
                height={size * 1.35}
              />
              <text x={at.x} y={at.y} textAnchor={anchor} fontSize={size}>
                {label}
              </text>
            </g>
          </Fragment>
        );
      })}
    </>
  );
};
