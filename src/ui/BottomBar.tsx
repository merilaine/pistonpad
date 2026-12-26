import { isLandscape, sheetOf } from '../scheme/scheme.ts';
import { SHEET_FORMATS, type SheetFormat } from '../scheme/types.ts';
import { NumberInput } from './Panel.tsx';
import { zoomBy } from './Sheet.tsx';
import { change, REAL_SCALE, requestFit, useEditor } from './store.ts';
import { useT } from './t.ts';

export const BottomBar = () => {
  const t = useT();
  const sheet = useEditor((s) => s.scheme.sheet);
  const editing = useEditor((s) => s.editing);
  const view = useEditor((s) => s.view);
  const landscape = isLandscape(sheet);
  const size = (format: SheetFormat): string => {
    if (format === 'custom') return t('customSize');
    const s = sheetOf(format, false);
    return `${format}, ${s.widthMm} × ${s.heightMm}`;
  };
  const setSize = (widthMm: number, heightMm: number): void =>
    change((s) => {
      s.sheet = { format: 'custom', widthMm, heightMm };
    }, 'sheet');
  return (
    <div className="bottom">
      {editing && (
        <>
          <label>
            {t('sheet')}
            <select
              value={sheet.format}
              onChange={(e) => {
                const format = e.target.value as SheetFormat;
                change((s) => {
                  s.sheet = sheetOf(format, landscape, sheet.widthMm, sheet.heightMm);
                });
                requestFit();
              }}
            >
              {SHEET_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {size(f)}
                </option>
              ))}
            </select>
          </label>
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
                  s.sheet = sheetOf(sheet.format, !landscape);
                });
                requestFit();
              }}
            >
              {t(landscape ? 'landscape' : 'portrait')}
            </button>
          )}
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
