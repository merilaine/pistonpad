import { useEffect, useMemo, useState } from 'react';
import { titleOf } from '../../circuit/defaults.ts';
import { drawCircuit } from '../../circuit/draw.ts';
import { blackAndWhite } from '../../circuit/shapes.ts';
import { sheetOfId, sheetsOf } from '../../circuit/sheet.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Dialog } from '../common/Dialog.tsx';
import { Items } from '../common/Items.tsx';
import { say, setDialog, useEditor } from '../state/editor.ts';
import { makePdf, savePdf } from '../state/files.ts';
import { type Prefs, setPrefs, usePrefs } from '../state/prefs.ts';
import { shownTracks, useRun } from '../state/run.ts';
import { useT } from '../state/text.ts';

const close = (): void => setDialog(null);

/** A page shown inside another page is not allowed to print */
const CAN_PRINT = window.self === window.top;

const PDF_PARTS: readonly (readonly [keyof Prefs['pdf'], MessageKey, MessageKey])[] = [
  ['frame', 'pdfFrame', 'pdfFrameText'],
  ['settings', 'pdfSettings', 'pdfSettingsText'],
  ['partsList', 'pdfList', 'pdfListText'],
  ['diagram', 'pdfDiagram', 'pdfDiagramText'],
  ['embed', 'pdfEmbed', 'pdfEmbedText'],
  ['colour', 'pdfColour', 'pdfColourText'],
];

export const PdfWindow = () => {
  const t = useT();
  const prefs = usePrefs();
  const circuit = useEditor((s) => s.circuit);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const page = useEditor((s) => s.page);
  const hasDiagram = useRun((s) => !!s.recording && shownTracks(s.recording, s.hiddenTracks).length > 0);
  const sheet = sheetOfId(circuit, page);
  const count = sheetsOf(circuit).length;
  const items = useMemo(
    () =>
      drawCircuit(
        circuit,
        {
          lang: prefs.lang,
          unit: prefs.pressureUnit,
          names: prefs.partNames,
          portLabels: prefs.portNumbers,
          paths: prefs.pathNumbers,
          tables: prefs.contactTables,
          frame: prefs.pdf.frame && circuit.stamp.visible,
          today: new Date(),
        },
        sheetOfId(circuit, page),
      ),
    [circuit, page, prefs],
  );
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const { x, widthMm, heightMm } = sheet;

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
            viewBox={`${x} 0 ${widthMm} ${heightMm}`}
            strokeLinejoin="round"
            strokeLinecap="round"
            role="img"
            aria-label={titleOf(circuit, prefs.lang)}
          >
            <rect x={x} width={widthMm} height={heightMm} fill="#fff" />
            <Items items={prefs.pdf.colour ? items : items.map(blackAndWhite)} />
          </svg>
        </div>
        <div className="pdf-side">
          {count > 1 && <p>{t('pdfSheets', count)}</p>}
          <h3>{t('pdfWhat')}</h3>
          {PDF_PARTS.map(([id, name, text]) => (
            <label key={id} className="check big">
              <input
                type="checkbox"
                checked={prefs.pdf[id] && (id !== 'diagram' || hasDiagram)}
                disabled={id === 'diagram' && !hasDiagram}
                onChange={(e) => setPrefs({ pdf: { ...prefs.pdf, [id]: e.target.checked } })}
              />
              <span>
                {t(name)}
                <small>{t(id === 'diagram' && !hasDiagram ? 'pdfNoDiagram' : text)}</small>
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
