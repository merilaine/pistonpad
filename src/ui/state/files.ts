import { titleOf } from '../../circuit/defaults.ts';
import type { DrawOptions } from '../../circuit/draw.ts';
import { newId } from '../../circuit/edit.ts';
import { layoutGrafcet } from '../../circuit/grafcet.ts';
import { FONT_FAMILIES, weightOf } from '../../circuit/textFigure.ts';
import type { Circuit } from '../../circuit/types.ts';
import { download } from '../../files/download.ts';
import { FONT_FILES, fontsOf } from '../../files/fonts.ts';
import { pack } from '../../files/pack.ts';
import type { PdfInput } from '../../files/pdf.ts';
import { EXTENSION, fileName, type ReadResult, readText, writeCircuit, writeCollection } from '../../files/pstn.ts';
import { circuitSvg, grafcetSvg, programSvg } from '../../files/svg.ts';
import type { MessageKey } from '../../i18n/index.ts';
import {
  change,
  currentSheet,
  isChart,
  keepOpen,
  openCircuit,
  programModule,
  saveNow,
  say,
  select,
  setDialog,
  useEditor,
} from './editor.ts';
import { type Kept, keep, listKept, placeOfNew } from './keep.ts';
import { useLogo } from './logo.ts';
import { insertCircuit } from './ownParts.ts';
import { usePrefs } from './prefs.ts';
import { diagramOf, shownTracks, useRun } from './run.ts';

const ERRORS: Readonly<Record<Extract<ReadResult, { ok: false }>['error'], MessageKey>> = {
  notJson: 'errNotJson',
  notPistonpad: 'errNotJson',
  newer: 'errNewer',
  broken: 'errBroken',
  noCircuit: 'errNoCircuit',
};

/** A circuit without a name is called "New circuit" in the language of the program */
const nameOf = (circuit: Circuit): string => titleOf(circuit, usePrefs.getState().lang);

const drawOptions = (): DrawOptions => {
  const p = usePrefs.getState();
  return {
    lang: p.lang,
    unit: p.pressureUnit,
    names: p.partNames,
    portLabels: p.portNumbers,
    paths: p.pathNumbers,
    tables: p.contactTables,
    frame: useEditor.getState().circuit.stamp.visible,
    today: new Date(),
  };
};

/** One circuit as a .pstn file, without opening it */
export const downloadCircuit = (circuit: Circuit): void =>
  download(writeCircuit(circuit), fileName(nameOf(circuit), EXTENSION), 'application/json');

export const saveFile = (): void => {
  downloadCircuit(useEditor.getState().circuit);
  void saveNow();
  say('saved');
};

/** The copy opens at once, so further changes do not touch the first circuit */
export const saveCopy = async (suffix: string): Promise<void> => {
  await saveNow();
  const { circuit } = useEditor.getState();
  const copy: Circuit = { ...circuit, name: `${nameOf(circuit)} ${suffix}`.trim() };
  openCircuit(copy);
  change((s) => {
    s.name = copy.name;
  });
  await keepOpen();
  saveFile();
};

const saveMany = async (all: readonly Kept[]): Promise<void> =>
  download(writeCollection(all.map((s) => s.circuit)), `PistonPad${EXTENSION}`, 'application/json');

export const saveAllCircuits = async (): Promise<void> => saveMany(await listKept());

/** Only those of the account, before it is deleted for example */
export const saveAccountCircuits = async (): Promise<void> => {
  await saveNow();
  await saveMany((await listKept()).filter((k) => k.place === 'account'));
};

/** A program from LOGO!Soft Comfort becomes a new circuit with a test stand, a window tells what came over */
const openLogoFile = async (file: File): Promise<void> => {
  const { readLogo } = await import('../../files/logo.ts');
  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 200);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = readLogo(bytes, name, usePrefs.getState().lang);
  if (!result.ok) {
    useLogo.setState({ name: file.name, report: null, problem: result.problem });
    return setDialog('logo');
  }
  const { report } = result;
  // the file itself goes along, so that changed settings can be put back into it
  const origin = { name: file.name.slice(-250), data: await pack(bytes) };
  const circuit: Circuit = {
    ...result.circuit,
    parts: result.circuit.parts.map((p) => (p.program ? { ...p, program: { ...p.program, origin } } : p)),
  };
  await saveNow();
  openCircuit(circuit);
  await keepOpen();
  useLogo.setState({ name: file.name, report, problem: null });
  setDialog('logo');
};
/** Files of LOGO!Soft Comfort: function block and ladder diagrams */
const isLogoFile = (file: File): boolean => /\.(lsc|lld)$/i.test(file.name);

const readFile = async (file: File): Promise<ReadResult> => {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  return isPdf
    ? await (await import('../../files/pdf.ts')).readPdf(await file.arrayBuffer())
    : readText(await file.text());
};

/** Puts the circuit of a file onto the sheet on the screen */
export const insertFile = async (files: FileList | readonly File[]): Promise<void> => {
  const [file] = [...files];
  if (!file) return;
  if (isLogoFile(file)) return openLogoFile(file);
  const result = await readFile(file);
  if (!result.ok) return say(ERRORS[result.error]);
  const [first] = result.circuits;
  if (first) insertCircuit(first);
};

export const openFiles = async (files: FileList | readonly File[]): Promise<void> => {
  const [file] = [...files];
  if (!file) return;
  if (isLogoFile(file)) return openLogoFile(file);
  const result = await readFile(file);
  if (!result.ok) return say(ERRORS[result.error]);
  const [first, ...more] = result.circuits;
  if (!first) return say('errBroken');
  await saveNow();
  if (more.length > 0) {
    for (const circuit of result.circuits)
      await keep({ id: crypto.randomUUID(), updatedAt: Date.now(), circuit, place: placeOfNew() }).catch(
        () => undefined,
      );
    useEditor.setState({ screen: 'start' });
    say('openedMany', result.circuits.length);
    return;
  }
  openCircuit(first);
  await keepOpen();
  if (result.unknownParts.length > 0) say('unknownParts', [...new Set(result.unknownParts)].join(', '));
};

const base64 = async (url: string): Promise<string> => {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};

/** The fonts go inside, so the picture looks the same on every computer */
const svgText = async (): Promise<string> => {
  const { circuit } = useEditor.getState();
  const faces = fontsOf(circuit).flatMap((font) =>
    FONT_FILES[font].map(async (url, i) => {
      const family = FONT_FAMILIES[font].split(',')[0];
      const weight = weightOf(font, i === 1);
      return `@font-face{font-family:${family};font-weight:${weight};src:url(data:font/ttf;base64,${await base64(url)})}`;
    }),
  );
  const style = `<style>${(await Promise.all(faces)).join('')}</style>`;
  if (isChart()) return grafcetSvg(circuit, usePrefs.getState().lang, style);
  const module = programModule();
  if (module) return programSvg(circuit, module, usePrefs.getState().lang, style, usePrefs.getState().ladder);
  return circuitSvg(circuit, drawOptions(), style, currentSheet());
};

export const saveSvg = async (): Promise<void> => {
  download(await svgText(), fileName(nameOf(useEditor.getState().circuit), '.svg'), 'image/svg+xml');
};

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image'));
    image.src = src;
  });

export const savePng = async (): Promise<void> => {
  const { circuit } = useEditor.getState();
  const chart = isChart() && circuit.grafcet ? layoutGrafcet(circuit.grafcet) : undefined;
  const { widthMm, heightMm } = chart ? { ...chart, heightMm: chart.contentMm } : currentSheet();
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
    download(blob, fileName(nameOf(circuit), '.png'), 'image/png');
  } catch {
    say('errSave');
  }
};

export const pdfInput = (): PdfInput => {
  const p = usePrefs.getState();
  const { recording, hiddenTracks } = useRun.getState();
  return {
    ...p.pdf,
    lang: p.lang,
    unit: p.pressureUnit,
    names: p.partNames,
    portLabels: p.portNumbers,
    paths: p.pathNumbers,
    tables: p.contactTables,
    today: new Date(),
    ladder: p.ladder,
    drawing: recording && shownTracks(recording, hiddenTracks).length > 0 ? diagramOf : undefined,
  };
};

export const makePdf = async (): Promise<Uint8Array> =>
  (await import('../../files/pdf.ts')).writePdf(useEditor.getState().circuit, pdfInput());

export const savePdf = async (): Promise<boolean> => {
  try {
    const bytes = await makePdf();
    download(
      bytes as Uint8Array<ArrayBuffer>,
      fileName(nameOf(useEditor.getState().circuit), '.pdf'),
      'application/pdf',
    );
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
    const sheet = currentSheet();
    const w = Math.min(60, sheet.widthMm / 3);
    const h = (w * canvas.height) / canvas.width;
    const place = at ?? { x: sheet.x + sheet.widthMm / 2, y: sheet.heightMm / 2 };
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
