import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { grafcetItems, layoutGrafcet } from '../../circuit/grafcet.ts';
import { Items } from '../common/Items.tsx';
import { windowOf } from '../common/windowOf.ts';
import { OutsideButton, useIsOutside } from '../outside/OutsideButton.tsx';
import { useEditor } from '../state/editor.ts';
import { chooseStep, insertStep, useGrafcet } from '../state/grafcet.ts';
import { useRun } from '../state/run.ts';
import { useLang, useT } from '../state/text.ts';

/** The chart on its paper. "over" stands above the drawing: places that can be clicked */
const Paper = ({
  active,
  plain = false,
  scale,
  children,
}: {
  readonly active?: number | undefined;
  readonly plain?: boolean;
  readonly scale: number;
  readonly children?: ReactNode;
}) => {
  const lang = useLang();
  const t = useT();
  const circuit = useEditor((s) => s.circuit);
  const layout = useMemo(() => layoutGrafcet(circuit.grafcet ?? { steps: [], back: '' }), [circuit.grafcet]);
  const items = useMemo(() => grafcetItems(circuit, { lang, active, plain }), [circuit, lang, active, plain]);
  const [w, h] = [plain ? layout.widthMm - 62 : layout.widthMm, layout.contentMm];
  return (
    <div className="chart-paper" style={{ width: w * scale, height: h * scale }}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width={w * scale}
        height={h * scale}
        strokeLinejoin="round"
        role="img"
        aria-label={t('grafcet')}
      >
        <Items items={items} />
      </svg>
      {children}
    </div>
  );
};

/** The sheet with the GRAFCET: a click chooses a step, "+" puts a new one between two others */
export const Chart = () => {
  const t = useT();
  const grafcet = useEditor((s) => s.circuit.grafcet);
  const editing = useEditor((s) => s.editing);
  const step = useGrafcet((s) => s.step);
  const scale = useGrafcet((s) => s.scale);
  if (!grafcet) return null;
  const { places } = layoutGrafcet(grafcet);
  return (
    <div className="stage chart">
      <Paper scale={scale}>
        {editing &&
          places.map((p) => {
            const box = (x: number, y: number, w: number, h: number) => ({
              left: x * scale,
              top: y * scale,
              width: w * scale,
              height: h * scale,
            });
            const isOn = p.step.id === step;
            return (
              <div key={p.step.id}>
                <button
                  type="button"
                  className={isOn ? 'chart-step on' : 'chart-step'}
                  aria-pressed={isOn}
                  aria-label={t('stepN', p.number)}
                  style={box(p.at.x - 9, p.at.y - 2.5, 92, p.whenY - p.at.y + 7.5)}
                  onClick={() => chooseStep(p.step.id)}
                />
                <button
                  type="button"
                  className="chart-add"
                  aria-label={t('stepAddAfter', p.number)}
                  title={t('stepAddAfter', p.number)}
                  style={{ left: p.at.x * scale, top: (p.whenY + 6.6) * scale }}
                  onClick={() => insertStep(p.step.id)}
                >
                  +
                </button>
              </div>
            );
          })}
      </Paper>
    </div>
  );
};

/** Pixels for a millimetre */
const SCALE = 2.7;

/** The same chart beside the running sheet: the step that works is green and stays in sight */
export const RunningChart = () => {
  const t = useT();
  const lang = useLang();
  const grafcet = useEditor((s) => s.circuit.grafcet);
  const now = useRun((s) => s.frame?.grafcet);
  const box = useRef<HTMLDivElement>(null);
  const active = now?.active;
  const isOut = useIsOutside();
  const [room, setRoom] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = box.current;
    if (!isOut || !el) return;
    const watch = new (windowOf(el).ResizeObserver)(() => setRoom({ width: el.clientWidth, height: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, [isOut]);
  const layout = useMemo(() => grafcet && layoutGrafcet(grafcet), [grafcet]);
  // a window of its own is filled, but the words stay readable
  const whole = layout ? Math.min((room.width - 24) / (layout.widthMm - 62), (room.height - 24) / layout.contentMm) : 0;
  const scale = isOut ? Math.min(7, Math.max(SCALE, whole)) : SCALE;
  useEffect(() => {
    const place = active === undefined ? undefined : layout?.places[active];
    const el = box.current;
    if (!place || !el) return;
    const [x, y] = [(place.at.x - 30) * scale, place.at.y * scale];
    if (y < el.scrollTop + 20 || y + 90 > el.scrollTop + el.clientHeight) el.scrollTop = y - el.clientHeight / 3;
    if (x < el.scrollLeft || x + 200 > el.scrollLeft + el.clientWidth) el.scrollLeft = x;
  }, [layout, active, scale]);
  if (!grafcet || active === undefined) return null;
  const tenths = Math.floor((now?.seconds ?? 0) * 10) / 10;
  return (
    <section className="run-chart" aria-label={t('grafcet')}>
      <p>
        <b>{t('stepN', active + 1)}</b>
        <span>
          {tenths.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} {t('secondsShort')}
        </span>
        <OutsideButton kind="grafcet" />
      </p>
      <div ref={box} className="run-chart-paper">
        <Paper active={active} plain scale={scale} />
      </div>
    </section>
  );
};
