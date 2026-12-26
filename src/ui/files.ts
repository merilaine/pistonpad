import regularUrl from '../assets/onest-400.ttf?url';
import boldUrl from '../assets/onest-600.ttf?url';
import type { PdfInput } from '../files/pdf.ts';
import { EXTENSION, fileName, type ReadResult, readText, writeCollection, writeScheme } from '../files/pstn.ts';
import { download } from '../files/save.ts';
import { keepScheme, listSchemes } from '../files/store.ts';
import { schemeSvg } from '../files/svg.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { DrawOptions } from '../scheme/draw.ts';
import { newId } from '../scheme/ops.ts';
import type { Scheme } from '../scheme/types.ts';
import { usePrefs } from './prefs.ts';
import { change, openScheme, saveNow, say, select, useEditor } from './store.ts';

const ERRORS: Readonly<Record<Extract<ReadResult, { ok: false }>['error'], MessageKey>> = {
  notJson: 'errNotJson',
  notPistonpad: 'errNotJson',
  newer: 'errNewer',
  broken: 'errBroken',
  noScheme: 'errNoScheme',
};

const drawOptions = (): DrawOptions => {
  const p = usePrefs.getState();
  return {
    lang: p.lang,
    names: p.partNames,
    portLabels: p.portNumbers,
    frame: useEditor.getState().scheme.stamp.visible,
    today: new Date(),
  };
};

export const saveFile = (): void => {
  const { scheme } = useEditor.getState();
  download(writeScheme(scheme), fileName(scheme.name, EXTENSION), 'application/json');
  void saveNow();
  say('saved');
};

/** The copy opens at once, so further changes do not touch the first scheme */
export const saveCopy = async (suffix: string): Promise<void> => {
  await saveNow();
  const { scheme } = useEditor.getState();
  const copy: Scheme = { ...scheme, name: `${scheme.name} ${suffix}`.trim() };
  openScheme(copy);
  change((s) => {
    s.name = copy.name;
  });
  await keepScheme({ id: useEditor.getState().fileId, updatedAt: Date.now(), scheme: copy }).catch(() => undefined);
  saveFile();
};

export const saveAllSchemes = async (): Promise<void> => {
  const all = await listSchemes();
  download(writeCollection(all.map((s) => s.scheme)), `PistonPad${EXTENSION}`, 'application/json');
};

export const openFiles = async (files: FileList | readonly File[]): Promise<void> => {
  const [file] = [...files];
  if (!file) return;
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const result = isPdf
    ? await (await import('../files/pdf.ts')).readPdf(await file.arrayBuffer())
    : readText(await file.text());
  if (!result.ok) return say(ERRORS[result.error]);
  const [first, ...more] = result.schemes;
  if (!first) return say('errBroken');
  await saveNow();
  if (more.length > 0) {
    for (const scheme of result.schemes)
      await keepScheme({ id: crypto.randomUUID(), updatedAt: Date.now(), scheme }).catch(() => undefined);
    useEditor.setState({ screen: 'start' });
    say('openedMany', result.schemes.length);
    return;
  }
  openScheme(first);
  await keepScheme({ id: useEditor.getState().fileId, updatedAt: Date.now(), scheme: first }).catch(() => undefined);
  if (result.unknownParts.length > 0) say('unknownParts', [...new Set(result.unknownParts)].join(', '));
};

const base64 = async (url: string): Promise<string> => {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};

/** The font goes inside, so the picture looks the same on every computer */
const svgText = async (): Promise<string> => {
  const [regular, bold] = await Promise.all([base64(regularUrl), base64(boldUrl)]);
  const face = (weight: number, data: string): string =>
    `@font-face{font-family:Onest;font-weight:${weight};src:url(data:font/ttf;base64,${data})}`;
  return schemeSvg(
    useEditor.getState().scheme,
    drawOptions(),
    `<style>${face(400, regular)}${face(600, bold)}</style>`,
  );
};

export const saveSvg = async (): Promise<void> => {
  download(await svgText(), fileName(useEditor.getState().scheme.name, '.svg'), 'image/svg+xml');
};

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image'));
    image.src = src;
  });

export const savePng = async (): Promise<void> => {
  const { scheme } = useEditor.getState();
  const { widthMm, heightMm } = scheme.sheet;
  // 200 dots per inch, less for very large sheets
  const k = Math.min(200 / 25.4, 8000 / Math.max(widthMm, heightMm));
  try {
    const svg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await svgText())}`;
    const image = await loadImage(svg);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(widthMm * k);
    canvas.height = Math.round(heightMm * k);
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    if (!blob) throw new Error('png');
    download(blob, fileName(scheme.name, '.png'), 'image/png');
  } catch {
    say('errSave');
  }
};

export const pdfInput = (): PdfInput => {
  const p = usePrefs.getState();
  return { ...p.pdf, lang: p.lang, names: p.partNames, portLabels: p.portNumbers, today: new Date() };
};

export const makePdf = async (): Promise<Uint8Array> =>
  (await import('../files/pdf.ts')).writePdf(useEditor.getState().scheme, pdfInput());

export const savePdf = async (): Promise<boolean> => {
  try {
    const bytes = await makePdf();
    download(bytes as Uint8Array<ArrayBuffer>, fileName(useEditor.getState().scheme.name, '.pdf'), 'application/pdf');
    return true;
  } catch (error) {
    console.error(error);
    say('errSave');
    return false;
  }
};

/** Puts a picture on the sheet. Everything but JPEG becomes PNG, because PDF knows only these two */
export const addPicture = async (file: Blob, at?: { x: number; y: number }): Promise<void> => {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const k = Math.min(1, 1600 / Math.max(image.naturalWidth || 800, image.naturalHeight || 600));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((image.naturalWidth || 800) * k));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || 600) * k));
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    const src = file.type === 'image/jpeg' ? canvas.toDataURL('image/jpeg', 0.9) : canvas.toDataURL('image/png');
    const { sheet } = useEditor.getState().scheme;
    const w = Math.min(60, sheet.widthMm / 3);
    const h = (w * canvas.height) / canvas.width;
    const place = at ?? { x: sheet.widthMm / 2, y: sheet.heightMm / 2 };
    const id = newId('f');
    change((s) => {
      s.figures.push({
        id,
        kind: 'image',
        x: place.x - w / 2,
        y: place.y - h / 2,
        w,
        h,
        stroke: '#17242B',
        lineMm: 0.35,
        fill: '',
        below: true,
        text: '',
        sizeMm: 4,
        src,
      });
    });
    select([id]);
    useEditor.setState({ tool: 'select' });
  } catch {
    say('errPicture');
  } finally {
    URL.revokeObjectURL(url);
  }
};
