import { useEffect, useMemo, useState } from 'react';
import { titleOf } from '../../circuit/defaults.ts';
import { drawCircuit } from '../../circuit/draw.ts';
import { grafcetItems, layoutGrafcet } from '../../circuit/grafcet.ts';
import { modulesOf } from '../../circuit/logic.ts';
import { grafcetTitle } from '../../circuit/logicDraw.ts';
import { programPages } from '../../circuit/programPage.ts';
import { blackAndWhite, type DrawItem } from '../../circuit/shapes.ts';
import { programPage, sheetsOf } from '../../circuit/sheet.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Dialog } from '../common/Dialog.tsx';
import { Icon } from '../common/Icon.tsx';
import { Items } from '../common/Items.tsx';
import { GRAFCET_PAGE, say, setDialog, useEditor } from '../state/editor.ts';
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
  ['comments', 'pdfComments', 'pdfCommentsText'],
  ['programs', 'pdfPrograms', 'pdfProgramsText'],
  ['diagram', 'pdfDiagram', 'pdfDiagramText'],
  ['embed', 'pdfEmbed', 'pdfEmbedText'],
  ['colour', 'pdfColour', 'pdfColourText'],
];

/** One page of the file as it is shown before it is saved */
interface Page {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly draw: () => readonly DrawItem[];
}

export const PdfWindow = () => {
  const t = useT();
  const prefs = usePrefs();
  const circuit = useEditor((s) => s.circuit);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const page = useEditor((s) => s.page);
  const [shown, setShown] = useState(page);
  const hasDiagram = useRun((s) => !!s.recording && shownTracks(s.recording, s.hiddenTracks).length > 0);
  const programs = modulesOf(circuit).filter((m) => m.program?.blocks.length);
  const hasPrograms = programs.length > 0 || circuit.grafcet !== undefined;
  const hasComments =
    circuit.parts.some((p) => p.comment) || programs.some((m) => m.program?.blocks.some((b) => b.comment));
  const chart = circuit.grafcet && layoutGrafcet(circuit.grafcet);
  const { lang } = prefs;
  const pages: readonly Page[] = [
    ...sheetsOf(circuit).map((sheet) => ({
      ...sheet,
      name: sheet.name || t('sheetNumber', sheet.number),
      draw: () =>
        drawCircuit(
          circuit,
          {
            lang,
            unit: prefs.pressureUnit,
            names: prefs.partNames,
            portLabels: prefs.portNumbers,
            paths: prefs.pathNumbers,
            tables: prefs.contactTables,
            frame: prefs.pdf.frame && circuit.stamp.visible,
            today: new Date(),
          },
          sheet,
        ),
    })),
    ...(prefs.pdf.programs
      ? programs.flatMap((module) =>
          programPages(circuit, module, lang, prefs.ladder).map((page, i) => ({
            id: i === 0 ? programPage(module.id) : `${programPage(module.id)}/${i + 1}`,
            name: t('programOf', module.name),
            x: 0,
            widthMm: page.widthMm,
            heightMm: page.heightMm,
            draw: () => page.items,
          })),
        )
      : []),
    ...(chart && prefs.pdf.programs
      ? [
          {
            id: GRAFCET_PAGE,
            name: t('grafcet'),
            x: 0,
            widthMm: chart.widthMm,
            heightMm: chart.heightMm,
            draw: () => [grafcetTitle(circuit, lang), ...grafcetItems(circuit, { lang })],
          },
        ]
      : []),
  ];
  const at = Math.max(
    0,
    pages.findIndex((p) => p.id === shown),
  );
  const now = pages[at] as Page;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the pages follow from these
  const items = useMemo(() => now.draw(), [circuit, now.id, prefs]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const { x, widthMm, heightMm } = now;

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
          {pages.length > 1 && (
            <div className="pdf-turn">
              <button
                type="button"
                aria-label={t('pdfBack')}
                title={t('pdfBack')}
                disabled={at === 0}
                onClick={() => setShown(pages[at - 1]?.id ?? '')}
              >
                <Icon name="down" size={20} />
              </button>
              <span>
                <b>{now.name}</b> {t('pdfPageOf', at + 1, pages.length)}
              </span>
              <button
                type="button"
                aria-label={t('pdfNext')}
                title={t('pdfNext')}
                disabled={at === pages.length - 1}
                onClick={() => setShown(pages[at + 1]?.id ?? '')}
              >
                <Icon name="down" size={20} />
              </button>
            </div>
          )}
        </div>
        <div className="pdf-side">
          <h3>{t('pdfWhat')}</h3>
          {PDF_PARTS.filter(([id]) => (id !== 'programs' || hasPrograms) && (id !== 'comments' || hasComments)).map(
            ([id, name, text]) => (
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
            ),
          )}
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
