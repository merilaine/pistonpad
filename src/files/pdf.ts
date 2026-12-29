import {
  AFRelationship,
  type Color,
  degrees,
  LineCapStyle,
  PDFDocument,
  type PDFFont,
  type PDFPage,
  rgb,
} from '@cantoo/pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { blockDef, blockName } from '../catalog/blocks.ts';
import { CHOICES } from '../catalog/choices.ts';
import type { FieldId } from '../catalog/types.ts';
import { titleOf } from '../circuit/defaults.ts';
import { type DiagramDrawing, NAMES_MM } from '../circuit/diagram.ts';
import { drawCircuit } from '../circuit/draw.ts';
import { grafcetItems, layoutGrafcet } from '../circuit/grafcet.ts';
import { formatNumber } from '../circuit/labels.ts';
import { modulesOf, nameOfBlock } from '../circuit/logic.ts';
import { grafcetTitle } from '../circuit/logicDraw.ts';
import { programPages } from '../circuit/programPage.ts';
import { blackAndWhite, type DrawItem, moveItem, text } from '../circuit/shapes.ts';
import { sheetsOf } from '../circuit/sheet.ts';
import { partTitle } from '../circuit/title.ts';
import type { Circuit, TextFont } from '../circuit/types.ts';
import { fromBar, type PressureUnit, pressureName } from '../circuit/units.ts';
import { type Lang, translate } from '../i18n/index.ts';
import { FONT_FILES, fontsOf } from './fonts.ts';
import { EXTENSION, fileName, type ReadResult, readText, writeCircuit } from './pstn.ts';

export interface PdfOptions {
  /** Programs of logic modules and the GRAFCET */
  readonly programs: boolean;
  readonly frame: boolean;
  readonly settings: boolean;
  readonly partsList: boolean;
  readonly comments: boolean;
  readonly diagram: boolean;
  readonly embed: boolean;
}

export interface PdfInput extends PdfOptions {
  readonly lang: Lang;
  readonly names: boolean;
  readonly unit?: PressureUnit;
  /** Without it coloured wires and figures become black and grey */
  readonly colour: boolean;
  readonly paths: boolean;
  readonly tables: boolean;
  readonly portLabels: boolean;
  readonly today: Date;
  /** Programs that came as a ladder diagram are printed as one */
  readonly ladder?: boolean;
  /** Displacement-step diagram of the last run */
  readonly drawing?: ((width: number) => DiagramDrawing) | undefined;
}

const PT = 72 / 25.4;

const colour = (hex: string): Color => {
  const v = Number.parseInt(hex.slice(1), 16);
  return rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255);
};

const load = async (url: string): Promise<ArrayBuffer> => (await fetch(url)).arrayBuffer();

interface Fonts {
  readonly regular: PDFFont;
  readonly bold: PDFFont;
}
type AllFonts = Partial<Record<TextFont, Fonts>> & { readonly onest: Fonts };

/** Italic letters are ordinary ones that lean: the same as on the screen */
const LEAN = 14;

/** Draws in millimetres from the top left corner, like the screen */
const drawItem = async (
  doc: PDFDocument,
  page: PDFPage,
  item: DrawItem,
  all: AllFonts,
  left: number,
): Promise<void> => {
  const h = page.getHeight();
  if (item.kind === 'text') {
    const fonts = all[item.font ?? 'onest'] ?? all.onest;
    const font = item.bold ? fonts.bold : fonts.regular;
    const size = item.size * PT;
    const known = [...item.text].filter((c) => c >= ' ').join('');
    const width = font.widthOfTextAtSize(known, size);
    const shift = item.anchor === 'end' ? width : item.anchor === 'middle' ? width / 2 : 0;
    const a = ((item.angle ?? 0) * Math.PI) / 180;
    /** Place on the page of a point beside the beginning of the text, "up" is above the letters' line */
    const at = (along: number, up: number): { x: number; y: number } => ({
      x: (item.x - left) * PT + (along - shift) * Math.cos(a) + up * Math.sin(a),
      y: h - item.y * PT - (along - shift) * Math.sin(a) + up * Math.cos(a),
    });
    page.drawText(known, {
      ...at(0, 0),
      size,
      font,
      color: colour(item.fill),
      ...(item.angle ? { rotate: degrees(-item.angle) } : {}),
      ...(item.italic ? { ySkew: degrees(LEAN) } : {}),
    });
    for (const up of [...(item.underline ? [-0.12] : []), ...(item.strike ? [0.27] : [])])
      page.drawLine({
        start: at(0, up * size),
        end: at(width, up * size),
        thickness: size * (item.bold ? 0.08 : 0.055),
        color: colour(item.fill),
      });
    return;
  }
  if (item.kind === 'image') {
    if (!item.src) return;
    const image = item.src.startsWith('data:image/jpeg') ? await doc.embedJpg(item.src) : await doc.embedPng(item.src);
    page.drawImage(image, {
      x: (item.x - left) * PT,
      y: h - (item.y + item.h) * PT,
      width: item.w * PT,
      height: item.h * PT,
    });
    return;
  }
  // drawSvgPath turns the y axis over by itself, so the matrix is given for an axis that looks up
  const [a, b, c, d, e, f] = item.matrix ?? [1, 0, 0, 1, 0, 0];
  page.drawSvgPath(item.d, {
    x: 0,
    y: 0,
    matrix: [a * PT, -b * PT, -c * PT, d * PT, (e - left) * PT, h - f * PT],
    borderLineCap: LineCapStyle.Round,
    ...(item.stroke ? { borderColor: colour(item.stroke), borderWidth: item.width } : { borderWidth: 0 }),
    ...(item.fill ? { color: colour(item.fill) } : {}),
    ...(item.dash ? { borderDashArray: [...item.dash] } : {}),
  });
};

type Table = {
  readonly title: string;
  readonly head: readonly string[];
  /** Widths of the columns, parts of the whole */
  readonly shares: readonly number[];
  readonly rows: readonly (readonly string[])[];
};

const settingText = (field: FieldId, value: number, lang: Lang, unit: PressureUnit): string => {
  const chosen = CHOICES[field]?.find((c) => c.value === value)?.names?.[lang];
  const isPressure = field === 'pressureBar';
  const name = translate(lang, field, pressureName(unit, lang));
  return `${name}: ${chosen ?? formatNumber(isPressure ? fromBar(value, unit) : value, lang)}`;
};

/** Settings of every part that has a name and something to set */
export const settingsTable = (circuit: Circuit, lang: Lang, unit: PressureUnit = 'bar'): Table => ({
  title: translate(lang, 'pdfSettings'),
  head: [translate(lang, 'part'), translate(lang, 'setting')],
  shares: [0.28, 0.72],
  rows: circuit.parts
    .filter((p) => Object.keys(p.fields).length > 0)
    .toSorted((p, q) => p.name.localeCompare(q.name, lang, { numeric: true }))
    .map((p) => [
      p.name || partTitle(p, lang),
      (Object.entries(p.fields) as [FieldId, number][]).map(([k, v]) => settingText(k, v, lang, unit)).join('; '),
    ]),
});

export const partsTable = (circuit: Circuit, lang: Lang): Table => {
  const byTitle = new Map<string, string[]>();
  for (const p of circuit.parts) {
    const title = partTitle(p, lang);
    byTitle.set(title, [...(byTitle.get(title) ?? []), p.name]);
  }
  return {
    title: translate(lang, 'pdfList'),
    head: [translate(lang, 'name'), translate(lang, 'part'), translate(lang, 'quantity')],
    shares: [0.28, 0.54, 0.18],
    rows: [...byTitle]
      .map(([title, names]) => [
        [...new Set(names.filter(Boolean))].toSorted((a, b) => a.localeCompare(b, lang, { numeric: true })).join(', '),
        title,
        String(names.length),
      ])
      .toSorted((a, b) => (a[0] || '\uffff').localeCompare(b[0] || '\uffff', lang, { numeric: true })),
  };
};

/** Everything the user has written about parts, and about blocks of the programs: "A1, B7" */
export const commentsTable = (circuit: Circuit, lang: Lang): Table => ({
  title: translate(lang, 'pdfComments'),
  head: [translate(lang, 'name'), translate(lang, 'part'), translate(lang, 'comment')],
  shares: [0.16, 0.32, 0.52],
  rows: [
    ...circuit.parts
      .filter((p) => p.comment)
      .toSorted((p, q) => p.name.localeCompare(q.name, lang, { numeric: true }))
      .map((p) => [p.name, partTitle(p, lang), p.comment?.text ?? '']),
    ...modulesOf(circuit).flatMap((m) =>
      (m.program?.blocks ?? [])
        .filter((b) => b.comment)
        .map((b) => [
          [m.name, nameOfBlock(b)].filter(Boolean).join(', '),
          blockName(blockDef(b.type), lang),
          b.comment?.text ?? '',
        ]),
    ),
  ],
});

const wrapLine = (value: string, font: PDFFont, size: number, width: number): string[] => {
  const rows: string[] = [];
  let row = '';
  for (const word of value.split(' ')) {
    const next = row ? `${row} ${word}` : word;
    if (row && font.widthOfTextAtSize(next, size) > width) {
      rows.push(row);
      row = word;
    } else row = next;
  }
  rows.push(row);
  return rows;
};

const wrap = (value: string, font: PDFFont, size: number, width: number): string[] =>
  value.split('\n').flatMap((line) => wrapLine(line, font, size, width));

/** Tables go on their own A4 pages, as many as needed */
const drawTables = (doc: PDFDocument, tables: readonly Table[], fonts: Fonts): void => {
  const [w, h, m] = [210 * PT, 297 * PT, 15 * PT];
  const ink = colour('#17242B');
  const size = 10;
  let page: PDFPage | undefined;
  let y = 0;
  const need = (space: number): PDFPage => {
    if (!page || y - space < m) {
      page = doc.addPage([w, h]);
      y = h - m;
    }
    return page;
  };
  for (const table of tables) {
    if (table.rows.length === 0) continue;
    need(60).drawText(table.title, { x: m, y: y - 14, size: 14, font: fonts.bold, color: ink });
    y -= 26;
    const { shares } = table;
    const inner = w - 2 * m;
    for (const [i, row] of [table.head, ...table.rows].entries()) {
      const font = i === 0 ? fonts.bold : fonts.regular;
      const cells = row.map((value, j) => wrap(value, font, size, inner * (shares[j] ?? 0) - 10));
      const height = Math.max(...cells.map((c) => c.length)) * 13 + 7;
      const p = need(height);
      let x = m;
      cells.forEach((lines, j) => {
        const cw = inner * (shares[j] ?? 0);
        p.drawRectangle({ x, y: y - height, width: cw, height, borderColor: ink, borderWidth: 0.6 });
        lines.forEach((line, k) => {
          p.drawText(line, { x: x + 5, y: y - 14 - k * 13, size, font, color: ink });
        });
        x += cw;
      });
      y -= height;
    }
    y -= 26;
  }
};

export const writePdf = async (circuit: Circuit, input: PdfInput): Promise<Uint8Array> => {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  // whole files: they already hold only the letters of the three languages
  const embed = async (font: TextFont): Promise<Fonts> => {
    const [regular, bold] = await Promise.all(FONT_FILES[font].map(load));
    return {
      regular: await doc.embedFont(regular as ArrayBuffer),
      bold: await doc.embedFont(bold as ArrayBuffer),
    };
  };
  const fonts: AllFonts = { onest: await embed('onest') };
  for (const font of fontsOf(circuit)) fonts[font] ??= await embed(font);
  doc.setTitle(titleOf(circuit, input.lang));
  doc.setCreator('PistonPad');
  doc.setProducer('PistonPad');
  doc.setLanguage(input.lang);
  const options = {
    lang: input.lang,
    names: input.names,
    ...(input.unit ? { unit: input.unit } : {}),
    paths: input.paths,
    tables: input.tables,
    portLabels: input.portLabels,
    frame: input.frame && circuit.stamp.visible,
    today: input.today,
  };
  // every sheet is a page
  for (const sheet of sheetsOf(circuit)) {
    const page = doc.addPage([sheet.widthMm * PT, sheet.heightMm * PT]);
    for (const item of drawCircuit(circuit, options, sheet))
      await drawItem(doc, page, input.colour ? item : blackAndWhite(item), fonts, sheet.x);
  }
  for (const module of input.programs ? modulesOf(circuit) : []) {
    if (!module.program?.blocks.length) continue;
    for (const { widthMm, heightMm, items } of programPages(circuit, module, input.lang, input.ladder ?? false)) {
      const page = doc.addPage([widthMm * PT, heightMm * PT]);
      for (const item of items) await drawItem(doc, page, item, fonts, 0);
    }
  }
  if (circuit.grafcet && input.programs) {
    const { widthMm, heightMm } = layoutGrafcet(circuit.grafcet);
    const page = doc.addPage([widthMm * PT, heightMm * PT]);
    for (const item of [grafcetTitle(circuit, input.lang), ...grafcetItems(circuit, { lang: input.lang })])
      await drawItem(doc, page, item, fonts, 0);
  }
  if (input.diagram && input.drawing) {
    const [w, h, margin] = [297, 210, 15];
    const drawing = input.drawing(w - 2 * margin - NAMES_MM - 4);
    const page = doc.addPage([w * PT, Math.max(h, drawing.height + 2 * margin + 12) * PT]);
    const title = text(margin, margin + 5, translate(input.lang, 'pdfDiagram'), 5, true);
    await drawItem(doc, page, title, fonts, 0);
    for (const item of [...drawing.names, ...drawing.items])
      await drawItem(doc, page, moveItem(item, margin, margin + 12), fonts, 0);
  }
  const tables = [
    ...(input.settings ? [settingsTable(circuit, input.lang, input.unit)] : []),
    ...(input.partsList ? [partsTable(circuit, input.lang)] : []),
    ...(input.comments ? [commentsTable(circuit, input.lang)] : []),
  ];
  drawTables(doc, tables, fonts.onest);
  if (input.embed) {
    await doc.attach(new TextEncoder().encode(writeCircuit(circuit)), `circuit${EXTENSION}`, {
      mimeType: 'application/json',
      description: fileName(titleOf(circuit, input.lang), EXTENSION),
      afRelationship: AFRelationship.Source,
    });
  }
  return doc.save();
};

/** Takes the circuit out of a PDF made by PistonPad */
export const readPdf = async (bytes: ArrayBuffer): Promise<ReadResult> => {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const found = doc.getAttachments().find((a) => a.name.endsWith(EXTENSION));
    if (!found) return { ok: false, error: 'noCircuit' };
    return readText(new TextDecoder().decode(found.data));
  } catch {
    return { ok: false, error: 'broken' };
  }
};
