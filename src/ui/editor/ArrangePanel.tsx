import { ARRANGEMENTS, type Arrangement, arrange } from '../../circuit/arrange.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { change, groupSelection, ungroupSelection, useEditor } from '../state/editor.ts';
import { useT } from '../state/text.ts';

const PICTURES: Readonly<Record<Arrangement, string>> = {
  left: 'M3 2v18M6 5h12v4H6zM6 13h7v4H6z',
  centre: 'M11 2v3M11 9v4M11 17v3M5 5h12v4H5zM7.5 13h7v4h-7z',
  right: 'M19 2v18M4 5h12v4H4zM9 13h7v4H9z',
  top: 'M2 3h18M5 6h4v12H5zM13 6h4v7h-4z',
  middle: 'M2 11h3M9 11h4M17 11h3M5 5h4v12H5zM13 7.5h4v7h-4z',
  bottom: 'M2 19h18M5 4h4v12H5zM13 9h4v7h-4z',
  gapsAcross: 'M2 3v16M20 3v16M6 6h3v10H6zM13 6h3v10h-3z',
  gapsDown: 'M3 2h16M3 20h16M6 6h10v3H6zM6 13h10v3H6z',
};
const NAMES: Readonly<Record<Arrangement, MessageKey>> = {
  left: 'alignLeft',
  centre: 'arrangeColumn',
  right: 'alignRight',
  top: 'arrangeTop',
  middle: 'arrangeRow',
  bottom: 'arrangeBottom',
  gapsAcross: 'gapsAcross',
  gapsDown: 'gapsDown',
};

/** Shown when several things are selected: put them in line, join them into a group */
export const ArrangePanel = () => {
  const t = useT();
  const selection = useEditor((s) => s.selection);
  const isGrouped = useEditor((s) => {
    const ids = new Set(s.selection);
    return [...s.circuit.parts, ...s.circuit.figures].some((i) => i.group && ids.has(i.id));
  });
  return (
    <>
      <fieldset className="arrange">
        <legend>{t('arrange')}</legend>
        {ARRANGEMENTS.map((how) => (
          <button
            key={how}
            type="button"
            title={t(NAMES[how])}
            aria-label={t(NAMES[how])}
            onClick={() => change((s) => arrange(s, selection, how))}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 22 22"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path d={PICTURES[how]} />
            </svg>
          </button>
        ))}
      </fieldset>
      <button type="button" className="plain" onClick={isGrouped ? ungroupSelection : groupSelection}>
        {t(isGrouped ? 'ungroup' : 'group')}
      </button>
    </>
  );
};
