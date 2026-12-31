import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { drawDiagram, NAMES_MM } from '../../circuit/diagram.ts';
import { stepsOf } from '../../simulation/record.ts';
import { Icon } from '../common/Icon.tsx';
import { Items } from '../common/Items.tsx';
import { SizeEdge } from '../common/SizeEdge.tsx';
import { windowOf } from '../common/windowOf.ts';
import { OutsideButton, useIsOutside } from '../outside/OutsideButton.tsx';
import { DIAGRAM_LEAST, DIAGRAM_MOST, DIAGRAM_PCT, setPrefs, usePrefs } from '../state/prefs.ts';
import { isTrackShown, shownTracks, toggleDiagram, useRun } from '../state/run.ts';
import { useLang, useT } from '../state/text.ts';

/** Pixels for one millimetre of the drawing at its usual size */
const SCALE = 3.4;
const ZOOM = 1.25;
/** Time and steps get at least so much room, millimetres. A longer diagram can be scrolled */
const SECOND_MM = 9;
const STEP_MM = 20;
/** Half of the first and of the last number sticks out */
const LEFT_MM = 4;
const RIGHT_MM = 5;

/** Displacement-step diagram under the sheet. It grows while the simulation runs and stays after "Stop" */
export const DiagramPanel = () => {
  const t = useT();
  const isOut = useIsOutside();
  const lang = useLang();
  const mode = usePrefs((s) => s.diagramMode);
  const zoom = usePrefs((s) => s.diagramZoom);
  const pct = usePrefs((s) => s.diagramPct);
  const scale = SCALE * zoom;
  const recording = useRun((s) => s.recording);
  const hidden = useRun((s) => s.hiddenTracks);
  const running = useRun((s) => s.simulation !== null);
  const list = useId();
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(200);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new (windowOf(el).ResizeObserver)(() => setRoom(el.clientWidth / scale - LEFT_MM - RIGHT_MM));
    watch.observe(el);
    return () => watch.disconnect();
  }, [scale]);

  const tracks = useMemo(() => (recording ? shownTracks(recording, hidden) : []), [recording, hidden]);
  const drawing = useMemo(() => {
    if (!recording) return undefined;
    const steps = stepsOf(recording);
    const least = mode === 'step' ? steps.length * STEP_MM : (recording.endS - recording.startS) * SECOND_MM;
    const width = Math.max(room, Math.min(least, 4000));
    return drawDiagram({ ...recording, tracks }, { mode, steps, lang, width });
  }, [recording, tracks, mode, lang, room]);

  // the newest moment stays in sight
  const width = drawing?.width ?? 0;
  useLayoutEffect(() => {
    if (running && box.current && width > 0) box.current.scrollLeft = box.current.scrollWidth;
  }, [running, width]);

  return (
    <section className="diagram" aria-label={t('pdfDiagram')} style={isOut ? undefined : { height: `${pct}%` }}>
      {!isOut && (
        <SizeEdge
          label={t('dragDiagram')}
          axis="y"
          value={pct}
          min={DIAGRAM_LEAST}
          max={DIAGRAM_MOST}
          step={-4}
          valueAt={({ clientY }, edge) => {
            const all = edge.closest('main')?.getBoundingClientRect();
            const own = edge.closest('.diagram')?.getBoundingClientRect();
            return all && own ? ((own.bottom - clientY) / all.height) * 100 : DIAGRAM_PCT;
          }}
          onChange={(diagramPct) => setPrefs({ diagramPct })}
          onReset={() => setPrefs({ diagramPct: DIAGRAM_PCT })}
        />
      )}
      <div className="diagram-top">
        <h2>{t('pdfDiagram')}</h2>
        {/* biome-ignore lint/a11y/useSemanticElements: two buttons that choose the axis */}
        <div className="switch" role="group" aria-label={t('diagram')}>
          {(['step', 'time'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setPrefs({ diagramMode: m })}>
              {t(m === 'step' ? 'overSteps' : 'overTime')}
            </button>
          ))}
        </div>
        {recording && recording.tracks.length > 0 && (
          <>
            <button type="button" className="plain" popoverTarget={list}>
              {t('diagramTracks')}
              <Icon name="down" size={16} />
            </button>
            <div id={list} popover="auto" className="diagram-tracks">
              {recording.tracks.map((track) => {
                const isShown = isTrackShown(track, recording.tracks, hidden);
                return (
                  <label key={track.id} className="check">
                    <input
                      type="checkbox"
                      checked={isShown}
                      onChange={() => useRun.setState({ hiddenTracks: new Map([...hidden, [track.id, isShown]]) })}
                    />
                    {track.name}
                  </label>
                );
              })}
            </div>
          </>
        )}
        <div className="zoom">
          <button
            type="button"
            aria-label={t('diagramSmaller')}
            title={t('diagramSmaller')}
            disabled={zoom / ZOOM < 0.5}
            onClick={() => setPrefs({ diagramZoom: zoom / ZOOM })}
          >
            −
          </button>
          <button type="button" title="100 %" onClick={() => setPrefs({ diagramZoom: 1 })}>
            {Math.round(zoom * 100)} %
          </button>
          <button
            type="button"
            aria-label={t('diagramLarger')}
            title={t('diagramLarger')}
            disabled={zoom * ZOOM > 3}
            onClick={() => setPrefs({ diagramZoom: zoom * ZOOM })}
          >
            +
          </button>
        </div>
        <OutsideButton kind="diagram" />
        {!isOut && (
          <button type="button" className="diagram-close" aria-label={t('close')} onClick={toggleDiagram}>
            <Icon name="close" size={18} />
          </button>
        )}
      </div>
      <div className="diagram-body">
        {drawing && (
          <svg
            width={NAMES_MM * scale}
            height={drawing.height * scale}
            viewBox={`0 0 ${NAMES_MM} ${drawing.height}`}
            aria-hidden="true"
          >
            <Items items={drawing.names} />
          </svg>
        )}
        <div ref={box} className="diagram-lines">
          {drawing ? (
            <svg
              width={(drawing.width - NAMES_MM + LEFT_MM) * scale}
              height={drawing.height * scale}
              viewBox={`${NAMES_MM - LEFT_MM} 0 ${drawing.width - NAMES_MM + LEFT_MM} ${drawing.height}`}
              role="img"
              aria-label={`${t('pdfDiagram')}: ${tracks.map((x) => x.name).join(', ')}`}
            >
              <Items items={drawing.items} />
            </svg>
          ) : (
            <p className="faint">{t('diagramEmpty')}</p>
          )}
        </div>
      </div>
    </section>
  );
};
