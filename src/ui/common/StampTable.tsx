import { produce } from 'immer';
import { useId, useMemo, useRef } from 'react';
import { STAMP_LABELS, stampLabel } from '../../circuit/defaults.ts';
import { newId } from '../../circuit/edit.ts';
import { stampText } from '../../circuit/sheet.ts';
import type { Circuit, StampAuto, StampCell, StampRow } from '../../circuit/types.ts';
import { useLang, useT } from '../state/text.ts';
import { OptionList } from './OptionList.tsx';

const MAX_CELLS = 6;
const MAX_ROWS = 12;
/** Fields the program fills in by itself */
const AUTOS: readonly StampAuto[] = ['title', 'date', 'scale', 'sheet'];

/** "+" at the end of a row: an empty field, or one that fills itself in */
const AddField = ({ disabled, onAdd }: { readonly disabled: boolean; readonly onAdd: (auto?: StampAuto) => void }) => {
  const t = useT();
  const lang = useLang();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        className="add"
        aria-label={t('addField')}
        title={t('addField')}
        aria-haspopup="listbox"
        disabled={disabled}
        popoverTarget={id}
      >
        +
      </button>
      <OptionList<StampAuto | ''>
        id={id}
        label={t('addField')}
        value={'none' as ''}
        options={[
          { value: '', label: t('emptyField') },
          ...AUTOS.map((a) => ({ value: a, label: STAMP_LABELS[a][lang], note: t('autoField') })),
        ]}
        onChange={(auto) => onAdd(auto || undefined)}
        anchor={button}
      />
    </>
  );
};

/** The title block as a table: every name, text, field and row can be changed, added and removed */
export const StampTable = ({
  circuit,
  onChange,
}: {
  readonly circuit: Circuit;
  /** "tag" is the same while one field is being typed: this is one step of undo */
  readonly onChange: (rows: readonly StampRow[], tag: string) => void;
}) => {
  const t = useT();
  const lang = useLang();
  const { stamp } = circuit;
  const { rows } = stamp;
  const today = useMemo(() => new Date(), []);

  const setCell = (id: string, values: Partial<StampCell>, tag: string): void =>
    onChange(
      rows.map((r) => ({ ...r, cells: r.cells.map((c) => (c.id === id ? { ...c, ...values } : c)) })),
      tag + id,
    );
  const edit = (recipe: (rows: { id: string; cells: StampCell[] }[]) => void): void =>
    onChange(
      produce(rows, (d) => {
        recipe(d as unknown as { id: string; cells: StampCell[] }[]);
      }),
      '',
    );
  const newCell = (auto?: StampAuto): StampCell => {
    const used = rows.some((r) => r.cells.some((c) => c.id === auto));
    return {
      // a standard field has a standard id: its name follows the language
      id: auto && !used ? auto : newId('c'),
      label: auto ? STAMP_LABELS[auto][stamp.lang ?? lang] : '',
      value: '',
      ...(auto ? { auto } : {}),
    };
  };

  return (
    <div className="stamp">
      {rows.map((row, i) => (
        <div key={row.id} className="stamp-row">
          {row.cells.map((cell, j) => (
            <div key={cell.id} className="stamp-cell">
              <input
                className="stamp-label"
                aria-label={t('fieldName')}
                placeholder={t('fieldName')}
                value={stampLabel(stamp, cell, lang)}
                maxLength={200}
                onChange={(e) => setCell(cell.id, { label: e.target.value }, 'label')}
              />
              <button
                type="button"
                aria-label={t('removeField')}
                title={t('removeField')}
                onClick={() =>
                  edit((r) => {
                    r[i]?.cells.splice(j, 1);
                    if (r[i]?.cells.length === 0) r.splice(i, 1);
                  })
                }
              >
                −
              </button>
              <input
                className="stamp-value"
                aria-label={stampLabel(stamp, cell, lang) || t('fieldText')}
                placeholder={
                  cell.auto
                    ? stampText({ ...cell, value: '' }, circuit, today, circuit.stamp.lang ?? lang)
                    : t('fieldText')
                }
                value={cell.value}
                maxLength={500}
                onChange={(e) => setCell(cell.id, { value: e.target.value }, 'value')}
              />
            </div>
          ))}
          <AddField
            disabled={row.cells.length >= MAX_CELLS}
            onAdd={(auto) => edit((r) => r[i]?.cells.push(newCell(auto)))}
          />
        </div>
      ))}
      <button
        type="button"
        className="add row-add"
        disabled={rows.length >= MAX_ROWS}
        onClick={() => edit((r) => r.push({ id: newId('r'), cells: [newCell()] }))}
      >
        {t('addRow')}
      </button>
    </div>
  );
};
