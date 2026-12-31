import { PROGRAM_MOST_MM } from '../../circuit/logicPlace.ts';
import { isLandscape, resizeSheet, sheetOf, sheetOfId, sheetsOf } from '../../circuit/sheet.ts';
import { SHEET_FORMATS, type SheetFormat } from '../../circuit/types.ts';
import { Choice } from '../common/Choice.tsx';
import { Icon } from '../common/Icon.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import { LadderSwitch } from '../logic/LadderSwitch.tsx';
import { zoomBy } from '../sheet/view.ts';
import {
  change,
  GRAFCET_PAGE,
  goTo,
  programModule,
  REAL_SCALE,
  requestFit,
  showSheet,
  useEditor,
} from '../state/editor.ts';
import { chartPct, resetChart, useGrafcet, zoomChart } from '../state/grafcet.ts';
import { openOutside, useOutside } from '../state/outside.ts';
import { useRun } from '../state/run.ts';
import { useT } from '../state/text.ts';
import { SheetTabs } from './SheetTabs.tsx';

/** The sheet goes into a window of its own, and the main one turns to a sheet that cannot be seen yet */
const takeOut = (page: string): void => {
  const seen = new Set([page, ...useOutside.getState().open.map((w) => w.page)]);
  if (!openOutside('sheet', page)) return;
  const next = sheetsOf(useEditor.getState().circuit).find((s) => !seen.has(s.id));
  if (next) showSheet(next.id);
};

export const BottomBar = () => {
  const t = useT();
  const circuit = useEditor((s) => s.circuit);
  const page = useEditor((s) => s.page);
  const sheet = sheetOfId(circuit, page);
  const module = useEditor(programModule);
  const editing = useEditor((s) => s.editing);
  const running = useRun((s) => s.simulation !== null);
  const view = useEditor((s) => s.view);
  const landscape = isLandscape(sheet);
  const chart = useEditor((s) => s.page === GRAFCET_PAGE && s.circuit.grafcet !== undefined) && !running;
  const scale = useGrafcet((s) => s.scale);
  const zoom = chart ? zoomChart : zoomBy;
  const size = (format: SheetFormat): string => {
    if (format === 'custom') return t('customSize');
    const s = sheetOf(format, false);
    return `${format}, ${s.widthMm} × ${s.heightMm}`;
  };
  const setSize = (widthMm: number, heightMm: number): void =>
    change((s) => {
      resizeSheet(s, sheet.id, { format: 'custom', widthMm, heightMm });
    }, 'sheet');
  return (
    <div className="bottom">
      <SheetTabs />
      {!running && <LadderSwitch program={module?.program} />}
      {editing && !running && !chart && (
        <>
          <div className="chooser">
            <Choice
              label={t('sheetSize')}
              value={sheet.format}
              options={SHEET_FORMATS.map((f) => ({ value: f, label: size(f) }))}
              onChange={(format) => {
                change((s) => {
                  resizeSheet(s, sheet.id, sheetOf(format, landscape, sheet.widthMm, sheet.heightMm));
                });
                requestFit();
              }}
            />
          </div>
          {sheet.format === 'custom' ? (
            <>
              <NumberInput
                label={t('width')}
                value={sheet.widthMm}
                min={20}
                max={5000}
                onChange={(v) => setSize(v, sheet.heightMm)}
              />
              <NumberInput
                label={t('height')}
                value={sheet.heightMm}
                min={20}
                max={module ? PROGRAM_MOST_MM : 5000}
                onChange={(v) => setSize(sheet.widthMm, v)}
              />
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                change((s) => {
                  resizeSheet(s, sheet.id, sheetOf(sheet.format, !landscape));
                });
                requestFit();
              }}
            >
              {t(landscape ? 'landscape' : 'portrait')}
            </button>
          )}
          <button type="button" className="gear" onClick={() => goTo('project')}>
            <Icon name="sliders" size={18} />
            <span>{t('circuitSettings')}</span>
          </button>
        </>
      )}
      <div className="zoom">
        <button type="button" aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => zoom(0.8)}>
          −
        </button>
        <button type="button" title="100 %" onClick={() => (chart ? resetChart() : zoomBy(REAL_SCALE / view.scale))}>
          {chart ? chartPct(scale) : Math.round((view.scale / REAL_SCALE) * 100)} %
        </button>
        <button type="button" aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => zoom(1.25)}>
          +
        </button>
        <button type="button" className="fit" onClick={chart ? resetChart : requestFit}>
          {t('fitSheet')}
        </button>
        {running && (
          <button type="button" className="take-out-sheet" onClick={() => takeOut(sheet.id)}>
            <Icon name="window" size={17} />
            {t('windowOut')}
          </button>
        )}
      </div>
    </div>
  );
};
