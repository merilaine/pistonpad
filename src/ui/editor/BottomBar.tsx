import { isLandscape, resizeSheet, sheetOf, sheetOfId } from '../../circuit/sheet.ts';
import { SHEET_FORMATS, type SheetFormat } from '../../circuit/types.ts';
import { Choice } from '../common/Choice.tsx';
import { Icon } from '../common/Icon.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import { zoomBy } from '../sheet/view.ts';
import { change, goTo, REAL_SCALE, requestFit, useEditor } from '../state/editor.ts';
import { useRun } from '../state/run.ts';
import { useT } from '../state/text.ts';
import { SheetTabs } from './SheetTabs.tsx';

export const BottomBar = () => {
  const t = useT();
  const circuit = useEditor((s) => s.circuit);
  const page = useEditor((s) => s.page);
  const sheet = sheetOfId(circuit, page);
  const editing = useEditor((s) => s.editing);
  const running = useRun((s) => s.simulation !== null);
  const view = useEditor((s) => s.view);
  const landscape = isLandscape(sheet);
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
      {editing && !running && (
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
                max={5000}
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
        <button type="button" aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => zoomBy(0.8)}>
          −
        </button>
        <button type="button" title="100 %" onClick={() => zoomBy(REAL_SCALE / view.scale)}>
          {Math.round((view.scale / REAL_SCALE) * 100)} %
        </button>
        <button type="button" aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => zoomBy(1.25)}>
          +
        </button>
        <button type="button" className="fit" onClick={requestFit}>
          {t('fitSheet')}
        </button>
      </div>
    </div>
  );
};
