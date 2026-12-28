import { useState } from 'react';
import { modulesOf } from '../../circuit/logic.ts';
import { renameSheet, sheetsOf } from '../../circuit/sheet.ts';
import { Icon } from '../common/Icon.tsx';
import {
  change,
  dropSheet,
  GRAFCET_PAGE,
  newSheet,
  openProgram,
  programModule,
  showSheet,
  useEditor,
} from '../state/editor.ts';
import { dropGrafcet, newGrafcet } from '../state/grafcet.ts';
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
  const isChart = page === GRAFCET_PAGE && circuit.grafcet !== undefined && !running;
  const modules = running ? [] : modulesOf(circuit);
  const module = useEditor(programModule);
  const current = isChart || (module && !running) ? undefined : (sheets.find((s) => s.id === page) ?? sheets[0]);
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
        <button type="button" className="tab-add" title={t('addSheet')} onClick={newSheet}>
          + {t('sheet')}
        </button>
      )}
      {(canChange || modules.length > 0 || (circuit.grafcet && !running)) && (
        <span className="tabs-line" aria-hidden="true" />
      )}
      {modules.map((p) => (
        <span key={p.id} className={p.id === module?.id ? 'tab tab-program on' : 'tab tab-program'}>
          <button type="button" role="tab" aria-selected={p.id === module?.id} onClick={() => openProgram(p.id)}>
            <Icon name="logic" size={17} />
            {t('programOf', p.name)}
          </button>
        </span>
      ))}
      {circuit.grafcet && !running && (
        <span className={isChart ? 'tab on' : 'tab'}>
          <button type="button" role="tab" aria-selected={isChart} onClick={() => showSheet(GRAFCET_PAGE)}>
            <Icon name="chart" size={17} />
            {t('grafcet')}
          </button>
          {isChart && canChange && (
            <button
              type="button"
              className="tab-close"
              aria-label={t('grafcetRemove')}
              title={t('grafcetRemove')}
              onClick={dropGrafcet}
            >
              <Icon name="close" size={13} />
            </button>
          )}
        </span>
      )}
      {!circuit.grafcet && canChange && (
        <button type="button" className="tab-add" title={t('grafcetAdd')} onClick={newGrafcet}>
          + {t('grafcet')}
        </button>
      )}
    </div>
  );
};
