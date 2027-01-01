import { type PointerEvent as ReactPointerEvent, useMemo, useRef } from 'react';
import { elementAt, elementBox, ladderItems } from '../../circuit/ladder.ts';
import { isStrip, pageSize, wholePage } from '../../circuit/ladderColumns.ts';
import { sheetOfId } from '../../circuit/sheet.ts';
import type { Ladder } from '../../circuit/types.ts';
import { Items } from '../common/Items.tsx';
import { Paper } from '../sheet/Paper.tsx';
import { MAIN_VIEW, useSheetView, type ViewPlace } from '../sheet/view.ts';
import { programModule, setDialog, setView, useEditor, type View } from '../state/editor.ts';
import { choose, useLogic, useProgram } from '../state/logic.ts';
import { usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';

/** The ladder diagram of a program: to look at, and to change the settings of a timer or a counter */
export const LadderSheet = ({ ladder: strip }: { readonly ladder: Ladder }) => {
  const inColumns = usePrefs((s) => s.ladderColumns);
  const columns = useMemo(() => (inColumns && isStrip(strip) ? wholePage(strip) : undefined), [inColumns, strip]);
  const ladder = columns ?? strip;
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const page = useEditor((s) => s.page);
  const editing = useEditor((s) => s.editing);
  const view = useEditor((s) => s.view);
  const module = useEditor(programModule);
  const program = useProgram();
  const chosen = useLogic((s) => s.chosen);
  const sheet = useMemo(() => {
    const own = sheetOfId(circuit, page);
    return columns ? { ...own, format: 'custom' as const, ...pageSize(columns) } : own;
  }, [circuit, page, columns]);
  const place = useMemo(
    (): ViewPlace => ({ ...MAIN_VIEW, fitted: null, sheet: () => sheet, scrolls: !columns && isStrip(strip) }),
    [sheet, columns, strip],
  );
  const { svg, toSheet, panning, setPanning } = useSheetView(place);
  const pan = useRef<{ readonly x: number; readonly y: number; readonly view: View } | null>(null);
  const items = useMemo(
    () => ladderItems(program, ladder, { lang, chosen: new Set(chosen) }),
    [program, ladder, lang, chosen],
  );
  const blockUnder = (e: { readonly clientX: number; readonly clientY: number }): string | undefined =>
    elementAt(ladder, toSheet(e.clientX, e.clientY))?.block;
  const down = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (e.button > 1) return;
    pan.current = { x: e.clientX, y: e.clientY, view };
    svg.current?.setPointerCapture(e.pointerId);
    setPanning(true);
  };
  const up = (e: ReactPointerEvent<SVGSVGElement>): void => {
    const from = pan.current;
    pan.current = null;
    setPanning(false);
    if (!from || !editing || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 4) return;
    const block = blockUnder(e);
    choose(block ? [block] : []);
  };
  const boxes = ladder.elements.filter((e) => chosen.includes(e.block)).map((e) => ({ id: e.id, box: elementBox(e) }));
  return (
    <div className="stage">
      <svg
        ref={svg}
        className="sheet program"
        role="application"
        aria-label={t('ladderOf', module?.name ?? '')}
        style={{ cursor: panning ? 'grabbing' : 'grab' }}
        onPointerDown={down}
        onPointerMove={(e) => {
          const from = pan.current;
          if (from) setView({ ...from.view, x: from.view.x + e.clientX - from.x, y: from.view.y + e.clientY - from.y });
        }}
        onPointerUp={up}
        onPointerCancel={() => {
          pan.current = null;
          setPanning(false);
        }}
        onDoubleClick={(e) => {
          const block = editing && blockUnder(e);
          if (!block) return;
          choose([block]);
          setDialog('block');
        }}
      >
        <g
          transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <Paper sheet={sheet} dots={false} />
          <Items items={items} />
          {boxes.map(({ id, box }) => (
            <rect
              key={id}
              className="around"
              x={box.x0 - 0.8}
              y={box.y0 - 0.8}
              width={box.x1 - box.x0 + 1.6}
              height={box.y1 - box.y0 + 1.6}
            />
          ))}
        </g>
      </svg>
    </div>
  );
};
