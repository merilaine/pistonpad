import { useState } from 'react';
import { renameSheet, sheetsOf } from '../../circuit/sheet.ts';
import { Icon } from '../common/Icon.tsx';
import { change, dropSheet, newSheet, showSheet, useEditor } from '../state/editor.ts';
import { useRun } from '../state/run.ts';
import { useT } from '../state/text.ts';

/** Sheets of the circuit: a click opens one, a double click writes its name */
export const SheetTabs = () => {
  const t = useT();
  const circuit = useEditor((s) => s.circuit);
  const page = useEditor((s) => s.page);
  const editing = useEditor((s) => s.editing);
  const running = useRun((s) => s.simulation !== null);
  const [writing, setWriting] = useState<string | null>(null);
  const sheets = sheetsOf(circuit);
  const current = sheets.find((s) => s.id === page) ?? sheets[0];
  const canChange = editing && !running;
  return (
    <div className="tabs" role="tablist" aria-label={t('sheets')}>
      {sheets.map((s) => {
        const name = s.name || t('sheetNumber', s.number);
        const isCurrent = s.id === current?.id;
        if (writing === s.id)
          return (
            <input
              key={s.id}
              // biome-ignore lint/a11y/noAutofocus: the user has just asked to write the name
              autoFocus
              className="text"
              aria-label={t('sheetName')}
              defaultValue={s.name}
              placeholder={t('sheetNumber', s.number)}
              maxLength={60}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.value = s.name;
                if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const written = e.currentTarget.value.trim();
                setWriting(null);
                if (written !== s.name) change((d) => renameSheet(d, s.id, written));
              }}
            />
          );
        return (
          <span key={s.id} className={isCurrent ? 'tab on' : 'tab'}>
            <button
              type="button"
              role="tab"
              aria-selected={isCurrent}
              title={canChange ? t('sheetHint') : undefined}
              onClick={() => showSheet(s.id)}
              onDoubleClick={() => canChange && setWriting(s.id)}
            >
              {name}
            </button>
            {isCurrent && canChange && sheets.length > 1 && (
              <button
                type="button"
                className="tab-close"
                aria-label={t('removeSheet', name)}
                title={t('removeSheet', name)}
                onClick={() => dropSheet(s.id)}
              >
                <Icon name="close" size={13} />
              </button>
            )}
          </span>
        );
      })}
      {canChange && (
        <button type="button" className="tab-add" aria-label={t('addSheet')} title={t('addSheet')} onClick={newSheet}>
          +
        </button>
      )}
    </div>
  );
};
