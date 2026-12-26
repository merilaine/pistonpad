import { useEffect, useMemo, useRef, useState } from 'react';
import { version } from '../../package.json';
import type { MessageKey } from '../i18n/index.ts';
import { drawScheme } from '../scheme/draw.ts';
import { newId } from '../scheme/ops.ts';
import { schoolStamp, stampText } from '../scheme/scheme.ts';
import type { StampRow } from '../scheme/types.ts';
import { Dialog } from './Dialog.tsx';
import { makePdf, savePdf } from './files.ts';
import { HOTKEYS } from './hotkeys.ts';
import { Icon } from './Icon.tsx';
import { Items } from './Items.tsx';
import { NumberInput } from './Panel.tsx';
import { type Prefs, setPrefs, usePrefs } from './prefs.ts';
import { change, say, setDialog, useEditor } from './store.ts';
import { useLang, useT } from './t.ts';

const close = (): void => setDialog(null);

const CONNECT: readonly (readonly [Prefs['connect'], MessageKey, MessageKey, string])[] = [
  ['both', 'connectBoth', 'connectBothText', 'M10 34h26V12h26'],
  ['hold', 'connectHold', 'connectHoldText', 'M10 34h26V12h20'],
  ['click', 'connectClick', 'connectClickText', 'M10 34h26V12h26'],
];

const Settings = () => {
  const t = useT();
  const prefs = usePrefs();
  const pressure = useEditor((s) => s.scheme.settings.pressureBar);
  return (
    <Dialog title={t('settings').replace('…', '')} onClose={close}>
      <h3 id="how">{t('howToConnect')}</h3>
      <div className="cards" role="radiogroup" aria-labelledby="how">
        {CONNECT.map(([id, name, text, d]) => (
          <label key={id} className="card">
            <svg
              width="72"
              height="46"
              viewBox="0 0 72 46"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              aria-hidden="true"
            >
              <path d={d} strokeDasharray={id === 'click' ? '5 4' : undefined} />
              <circle cx="10" cy="34" r="4.5" fill="currentColor" stroke="none" />
              <circle cx="62" cy="12" r="4.5" fill={id === 'hold' ? '#fff' : 'currentColor'} />
            </svg>
            <span>
              <input
                type="radio"
                name="connect"
                checked={prefs.connect === id}
                onChange={() => setPrefs({ connect: id })}
              />
              {t(name)}
            </span>
            <small>{t(text)}</small>
          </label>
        ))}
      </div>
      <h3>{t('pressure')}</h3>
      <div className="fields">
        <NumberInput
          label={t('schemePressure')}
          value={pressure}
          max={1000}
          onChange={(v) =>
            change((s) => {
              s.settings.pressureBar = v;
            }, 'pressure')
          }
        />
      </div>
      <h3>{t('sheet')}</h3>
      <label className="check">
        <input type="checkbox" checked={prefs.snap} onChange={(e) => setPrefs({ snap: e.target.checked })} />
        {t('snapToGrid')}
      </label>
      <div className="dialog-end">
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};

const About = () => {
  const t = useT();
  return (
    <Dialog title="PistonPad" onClose={close}>
      <p>{t('aboutText')}</p>
      <p>{t('aboutTrade')}</p>
      <p className="faint">{t('version', version)}</p>
      <div className="dialog-end">
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};

/** Names of commands inside a sentence start with a small letter */
const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

export const HotkeyTable = () => {
  const t = useT();
  return (
    <table className="keys">
      <tbody>
        {HOTKEYS.map(([keys, what, kind]) => (
          <tr key={keys}>
            <th scope="row">{kind === 'key' ? t(keys as MessageKey) : keys}</th>
            <td>{what.map((k) => lowerFirst(t(k).replace('…', ''))).join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

const Hotkeys = () => {
  const t = useT();
  return (
    <Dialog title={t('hotkeys')} onClose={close}>
      <HotkeyTable />
    </Dialog>
  );
};

/** The table in the corner of the sheet: every field and row can be changed, added and removed */
const Stamp = () => {
  const t = useT();
  const lang = useLang();
  const scheme = useEditor((s) => s.scheme);
  const templates = usePrefs((s) => s.templates);
  const [asking, setAsking] = useState<string | null>(null);
  const { rows, visible } = scheme.stamp;
  const today = useMemo(() => new Date(), []);

  const edit = (
    recipe: (rows: { id: string; cells: { id: string; label: string; value: string }[] }[]) => void,
    tag = '',
  ): void => change((s) => recipe(s.stamp.rows as never), tag);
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
        <label className="chooser">
          {t('template')}
          <select
            value=""
            onChange={(e) => {
              const { value } = e.target;
              if (value === 'school') setRows(schoolStamp(lang).rows);
              else if (value === 'empty')
                setRows([{ id: newId('r'), cells: [{ id: newId('c'), label: '', value: '' }] }]);
              else {
                const chosen = templates[Number(value)];
                if (chosen) setRows(chosen.rows);
              }
            }}
          >
            <option value="">{t('templateCurrent')}</option>
            <option value="school">{t('templateSchool')}</option>
            <option value="empty">{t('templateEmpty')}</option>
            {templates.map((m, i) => (
              <option key={m.name} value={i}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="stamp">
        {rows.map((row, i) => (
          <div key={row.id} className="stamp-row">
            {row.cells.map((cell, j) => (
              <div key={cell.id} className="stamp-cell">
                <input
                  className="stamp-label"
                  aria-label={t('fieldName')}
                  placeholder={t('fieldName')}
                  value={cell.label}
                  maxLength={200}
                  onChange={(e) => {
                    const { value } = e.target;
                    edit((r) => {
                      const c = r[i]?.cells[j];
                      if (c) c.label = value;
                    }, `label${cell.id}`);
                  }}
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
                  aria-label={cell.label || t('fieldText')}
                  placeholder={cell.auto ? stampText({ ...cell, value: '' }, scheme, today) : t('fieldText')}
                  value={cell.value}
                  maxLength={500}
                  onChange={(e) => {
                    const { value } = e.target;
                    edit((r) => {
                      const c = r[i]?.cells[j];
                      if (c) c.value = value;
                    }, `value${cell.id}`);
                  }}
                />
              </div>
            ))}
            <button
              type="button"
              className="add"
              aria-label={t('addField')}
              title={t('addField')}
              disabled={row.cells.length >= 6}
              onClick={() =>
                edit((r) => {
                  r[i]?.cells.push({ id: newId('c'), label: '', value: '' });
                })
              }
            >
              +
            </button>
          </div>
        ))}
        <button
          type="button"
          className="add row-add"
          disabled={rows.length >= 12}
          onClick={() =>
            edit((r) => {
              r.push({ id: newId('r'), cells: [{ id: newId('c'), label: '', value: '' }] });
            })
          }
        >
          {t('addRow')}
        </button>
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

/** A page shown inside another page is not allowed to print */
const CAN_PRINT = window.self === window.top;

const PDF_PARTS: readonly (readonly [keyof Prefs['pdf'], MessageKey, MessageKey])[] = [
  ['frame', 'pdfFrame', 'pdfFrameText'],
  ['settings', 'pdfSettings', 'pdfSettingsText'],
  ['partsList', 'pdfList', 'pdfListText'],
  ['embed', 'pdfEmbed', 'pdfEmbedText'],
];

const Pdf = () => {
  const t = useT();
  const prefs = usePrefs();
  const scheme = useEditor((s) => s.scheme);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const items = useMemo(
    () =>
      drawScheme(scheme, {
        lang: prefs.lang,
        names: prefs.partNames,
        portLabels: prefs.portNumbers,
        frame: prefs.pdf.frame && scheme.stamp.visible,
        today: new Date(),
      }),
    [scheme, prefs],
  );
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const { widthMm, heightMm } = scheme.sheet;

  /** Prints the PDF itself, so that paper and screen are the same */
  const print = async (): Promise<void> => {
    setBusy(true);
    try {
      const bytes = await makePdf();
      setUrl(URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })));
    } catch {
      say('errSave');
    }
    setBusy(false);
  };

  return (
    <Dialog title={t('pdfTitle')} onClose={close} wide>
      <div className="pdf">
        <div className="pdf-page">
          <svg
            viewBox={`0 0 ${widthMm} ${heightMm}`}
            strokeLinejoin="round"
            strokeLinecap="round"
            role="img"
            aria-label={scheme.name}
          >
            <rect width={widthMm} height={heightMm} fill="#fff" />
            <Items items={items} />
          </svg>
        </div>
        <div className="pdf-side">
          <h3>{t('pdfWhat')}</h3>
          {PDF_PARTS.map(([id, name, text]) => (
            <label key={id} className="check big">
              <input
                type="checkbox"
                checked={prefs.pdf[id]}
                onChange={(e) => setPrefs({ pdf: { ...prefs.pdf, [id]: e.target.checked } })}
              />
              <span>
                {t(name)}
                <small>{t(text)}</small>
              </span>
            </label>
          ))}
          <p className="faint">{t('pdfRemember')}</p>
          <div className="dialog-end">
            {CAN_PRINT && (
              <button type="button" className="plain" disabled={busy} onClick={() => void print()}>
                {t('printNow')}
              </button>
            )}
            <button
              type="button"
              className="main"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void savePdf().then((ok) => {
                  setBusy(false);
                  if (ok) close();
                });
              }}
            >
              {t('pdfTitle')}
            </button>
          </div>
        </div>
      </div>
      {url && (
        <iframe
          className="printer"
          title={t('printNow')}
          src={url}
          onLoad={(e) => {
            try {
              e.currentTarget.contentWindow?.print();
            } catch {
              window.open(url);
            }
          }}
        />
      )}
    </Dialog>
  );
};

export const Dialogs = () => {
  const dialog = useEditor((s) => s.dialog);
  switch (dialog) {
    case 'settings':
      return <Settings />;
    case 'about':
      return <About />;
    case 'hotkeys':
      return <Hotkeys />;
    case 'stamp':
      return <Stamp />;
    case 'pdf':
      return <Pdf />;
    default:
      return null;
  }
};

export const Notice = () => {
  const t = useT();
  const notice = useEditor((s) => s.notice);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // shown again each time, so that the message lies above an open window
    if (box.current?.matches(':popover-open')) box.current.hidePopover();
    if (!notice) return;
    box.current?.showPopover();
    const timer = setTimeout(() => useEditor.setState({ notice: null }), 2800);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <div ref={box} className="notice" role="status" popover="manual">
      {notice && <span>{t(notice.key, ...notice.values)}</span>}
    </div>
  );
};

export const StorageWarning = () => {
  const t = useT();
  const storage = useEditor((s) => s.storage);
  return storage ? null : (
    <p className="warning" role="alert">
      <Icon name="folder" size={18} /> {t('storageOff')}
    </p>
  );
};
