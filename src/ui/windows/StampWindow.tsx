import { useState } from 'react';
import { newId } from '../../circuit/edit.ts';
import { schoolStamp, shortStamp } from '../../circuit/sheet.ts';
import type { StampRow } from '../../circuit/types.ts';
import { Choice } from '../common/Choice.tsx';
import { Dialog } from '../common/Dialog.tsx';
import { StampLangChoice } from '../common/StampLangChoice.tsx';
import { StampTable } from '../common/StampTable.tsx';
import { change, say, setDialog, useEditor } from '../state/editor.ts';
import { type Prefs, setPrefs, usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';

const close = (): void => setDialog(null);

/** The table in the corner of the sheet: every field and row can be changed, added and removed */
export const StampWindow = () => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const templates = usePrefs((s) => s.templates);
  const [asking, setAsking] = useState<string | null>(null);
  const { rows, visible } = circuit.stamp;

  const applyTemplate = (value: string): void => {
    if (value === 'school') setRows(schoolStamp(lang).rows);
    else if (value === 'short') setRows(shortStamp(lang).rows);
    else if (value === 'empty') setRows([{ id: newId('r'), cells: [{ id: newId('c'), label: '', value: '' }] }]);
    else setRows(templates.find((m) => m.name === value.slice(1))?.rows ?? rows);
  };
  const setRows = (next: readonly StampRow[]): void =>
    change((s) => {
      s.stamp.rows = structuredClone(next) as never;
    });

  return (
    <Dialog title={t('stampTitle')} onClose={close}>
      <div className="row between">
        <label className="check">
          <input
            type="checkbox"
            checked={visible}
            onChange={(e) => {
              const { checked } = e.target;
              change((s) => {
                s.stamp.visible = checked;
              });
            }}
          />
          {t('stampShow')}
        </label>
        <div className="chooser">
          {t('template')}
          <Choice
            label={t('template')}
            value=""
            text={t('templateCurrent')}
            options={[
              { value: 'school', label: t('templateSchool') },
              { value: 'short', label: t('templateShort') },
              { value: 'empty', label: t('templateEmpty') },
              ...templates.map((m) => ({ value: `=${m.name}`, label: m.name })),
            ]}
            onChange={applyTemplate}
          />
        </div>
      </div>
      <StampTable
        circuit={circuit}
        onChange={(next, tag) =>
          change((d) => {
            d.stamp.rows = next as never;
          }, tag)
        }
      />
      <div className="field narrow">
        {t('stampLang')}
        <StampLangChoice
          value={circuit.stamp.lang ?? 'auto'}
          onChange={(l) =>
            change((s) => {
              if (l === 'auto') delete s.stamp.lang;
              else s.stamp.lang = l;
            })
          }
        />
      </div>
      <p className="faint">{t('stampNote')}</p>
      <div className="dialog-end between">
        {asking === null ? (
          <button type="button" className="plain" disabled={rows.length === 0} onClick={() => setAsking('')}>
            {t('saveTemplate')}
          </button>
        ) : (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const name = asking.trim();
              if (!name) return;
              setPrefs({
                templates: [
                  ...templates.filter((m) => m.name !== name),
                  { name, rows: structuredClone(rows) as Prefs['templates'][number]['rows'] },
                ],
              });
              setAsking(null);
              say('templateSaved');
            }}
          >
            <input
              autoFocus
              className="text"
              placeholder={t('templateName')}
              aria-label={t('templateName')}
              value={asking}
              maxLength={60}
              onChange={(e) => setAsking(e.target.value)}
            />
            <button type="submit" className="plain">
              {t('save')}
            </button>
          </form>
        )}
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};
