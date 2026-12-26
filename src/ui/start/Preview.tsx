import { useMemo } from 'react';
import { drawCircuit } from '../../circuit/draw.ts';
import { linePoints } from '../../circuit/edit.ts';
import { partBox } from '../../circuit/parts.ts';
import { onSheet, sheetsOf } from '../../circuit/sheet.ts';
import type { Circuit } from '../../circuit/types.ts';
import { boxOf, joinBoxes } from '../../geometry.ts';
import { Items } from '../common/Items.tsx';
import { figureBox } from '../sheet/hit.ts';
import { useLang } from '../state/text.ts';

/** Only what is drawn, without the empty part of the sheet */
export const Preview = ({
  circuit: whole,
  least = 70,
}: {
  readonly circuit: Circuit;
  /** Width in millimetres a small drawing is shown on at least */
  readonly least?: number;
}) => {
  const lang = useLang();
  // the first sheet that is not empty
  const circuit = useMemo(() => {
    const all = sheetsOf(whole).map((s) => onSheet(whole, s.id));
    return { ...(all.find((c) => c.parts.length + c.figures.length > 0) ?? whole), moreSheets: undefined };
  }, [whole]);
  const items = useMemo(
    () =>
      drawCircuit(circuit, {
        lang,
        names: false,
        portLabels: false,
        paths: false,
        tables: false,
        frame: false,
        today: new Date(),
      }),
    [circuit, lang],
  );
  const box = joinBoxes([
    ...circuit.parts.map(partBox),
    ...circuit.figures.map(figureBox),
    ...circuit.lines
      .map((l) => linePoints(circuit, l))
      .filter((p) => p.length > 0)
      .map(boxOf),
  ]) ?? { x0: 0, y0: 0, x1: 60, y1: 40 };
  // a small drawing is not blown up to the whole card
  const w = Math.max(least, box.x1 - box.x0 + 8);
  const h = Math.max(least * 0.63, box.y1 - box.y0 + 8);
  return (
    <svg
      viewBox={`${(box.x0 + box.x1 - w) / 2} ${(box.y0 + box.y1 - h) / 2} ${w} ${h}`}
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <Items items={items} />
    </svg>
  );
};
