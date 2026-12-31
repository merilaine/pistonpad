import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { sheetAt, sheetOfId, sheetsOf } from '../../circuit/sheet.ts';
import { type ViewPlace, zoomAt } from '../sheet/view.ts';
import { RunningSheet } from '../simulation/RunningSheet.tsx';
import { flash, REAL_SCALE, useEditor, type View } from '../state/editor.ts';
import { type OutsideWindow, turnOutside, useOutside } from '../state/outside.ts';
import { useT } from '../state/text.ts';
import { OutsideButton } from './OutsideButton.tsx';

/** One sheet in its own window: it has its own tabs and its own size of the drawing */
export const OutsideSheet = ({ own }: { readonly own: OutsideWindow }) => {
  const t = useT();
  const circuit = useEditor((s) => s.circuit);
  const sheets = sheetsOf(circuit);
  const current = sheetOfId(circuit, own.page).id;
  const [useOwn] = useState(() =>
    create<{ readonly view: View; readonly fit: number }>()(() => ({ view: useEditor.getState().view, fit: 0 })),
  );
  const { view, fit } = useOwn();
  const place = useMemo(
    (): ViewPlace => ({
      fitted: null,
      get: () => useOwn.getState().view,
      set: (v) => useOwn.setState({ view: v }),
      sheet: () => {
        const page = useOutside.getState().open.find((w) => w.id === own.id)?.page ?? '';
        return sheetOfId(useEditor.getState().circuit, page);
      },
    }),
    [useOwn, own.id],
  );
  const refit = (): void => useOwn.setState((s) => ({ fit: s.fit + 1 }));
  // biome-ignore lint/correctness/useExhaustiveDependencies: another sheet is shown as a whole
  useEffect(refit, [current]);
  const zoom = (k: number): void => {
    const box = own.body.querySelector('.sheet');
    zoomAt(place, k, { x: (box?.clientWidth ?? 0) / 2, y: (box?.clientHeight ?? 0) / 2 });
  };
  return (
    <>
      <div className="outside-top">
        <div className="tabs" role="tablist" aria-label={t('sheets')}>
          {sheets.map((s) => (
            <span key={s.id} className={s.id === current ? 'tab on' : 'tab'}>
              <button
                type="button"
                role="tab"
                aria-selected={s.id === current}
                onClick={() => turnOutside(own.id, s.id)}
              >
                {s.name || t('sheetNumber', s.number)}
              </button>
            </span>
          ))}
        </div>
        <div className="zoom">
          <button type="button" aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => zoom(0.8)}>
            −
          </button>
          <button type="button" title={t('fitSheet')} onClick={refit}>
            {Math.round((view.scale / REAL_SCALE) * 100)} %
          </button>
          <button type="button" aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => zoom(1.25)}>
            +
          </button>
        </div>
        <OutsideButton kind="sheet" />
      </div>
      <RunningSheet
        page={current}
        view={view}
        fit={fit}
        place={place}
        onJump={(part) => {
          turnOutside(own.id, sheetAt(circuit, part.x));
          flash(part.id);
        }}
      />
    </>
  );
};
