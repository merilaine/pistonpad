import { type DrawOptions, drawCircuit } from '../circuit/draw.ts';
import { grafcetItems, layoutGrafcet } from '../circuit/grafcet.ts';
import { programItems } from '../circuit/programPage.ts';
import type { DrawItem } from '../circuit/shapes.ts';
import { firstSheet, programPage, sheetOfId } from '../circuit/sheet.ts';
import { FONT_FAMILIES, weightOf } from '../circuit/textFigure.ts';
import type { Circuit, PlacedPart } from '../circuit/types.ts';
import type { Lang } from '../i18n/lang.ts';

const escapeXml = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

export const itemSvg = (item: DrawItem): string => {
  switch (item.kind) {
    case 'path': {
      const stroke = item.stroke
        ? ` stroke="${item.stroke}" stroke-width="${Number(item.width.toFixed(3))}"${item.dash ? ` stroke-dasharray="${item.dash.join(' ')}"` : ''}`
        : '';
      const matrix = item.matrix
        ? ` transform="matrix(${item.matrix.map((v) => Number(v.toFixed(5))).join(' ')})"`
        : '';
      return `<path d="${item.d}" fill="${item.fill || 'none'}"${stroke}${matrix}/>`;
    }
    case 'text': {
      const line = [item.underline && 'underline', item.strike && 'line-through'].filter(Boolean).join(' ');
      const extra = [
        item.font && `font-family="${escapeXml(FONT_FAMILIES[item.font])}"`,
        item.italic && 'font-style="italic"',
        line && `text-decoration="${line}"`,
        item.angle && `transform="rotate(${item.angle} ${item.x} ${item.y})"`,
      ].filter(Boolean);
      return `<text x="${item.x}" y="${item.y}" font-size="${item.size}" font-weight="${weightOf(item.font, item.bold)}" text-anchor="${item.anchor}" fill="${item.fill}"${extra.map((e) => ` ${e}`).join('')}>${escapeXml(item.text)}</text>`;
    }
    case 'image':
      return `<image x="${item.x}" y="${item.y}" width="${item.w}" height="${item.h}" href="${escapeXml(item.src)}" preserveAspectRatio="none"/>`;
  }
};

/** The GRAFCET as an SVG file of real size */
export const grafcetSvg = (circuit: Circuit, lang: Lang, style = ''): string => {
  const { widthMm: w, contentMm: h } = layoutGrafcet(circuit.grafcet ?? { steps: [], back: '' });
  return page(0, w, h, grafcetItems(circuit, { lang }), style);
};

/** The program of a logic module */
export const programSvg = (circuit: Circuit, module: PlacedPart, lang: Lang, style = '', isLadder = false): string => {
  const { widthMm: w, heightMm: h } = sheetOfId(circuit, programPage(module.id));
  return page(0, w, h, programItems(circuit, module, lang, isLadder), style);
};

const page = (x: number, w: number, h: number, items: readonly DrawItem[], style: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="${x} 0 ${w} ${h}" font-family="${FONT_FAMILIES.onest}" stroke-linejoin="round" stroke-linecap="round">${style}
<rect x="${x}" width="${w}" height="${h}" fill="#ffffff"/>
${items.map(itemSvg).join('\n')}
</svg>
`;

/** One sheet as an SVG file of real size */
export const circuitSvg = (circuit: Circuit, options: DrawOptions, style = '', sheet = firstSheet(circuit)): string => {
  const { x, widthMm: w, heightMm: h } = sheet;
  return page(x, w, h, drawCircuit(circuit, options, sheet), style);
};
