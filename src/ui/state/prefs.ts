import { z } from 'zod';
import { create } from 'zustand';
import { SHEET_FORMATS } from '../../circuit/types.ts';
import { PRESSURE_UNITS } from '../../circuit/units.ts';
import { textStyleSchema } from '../../files/pstn.ts';
import { GRID_MM } from '../../geometry.ts';
import { LANGS, type Lang } from '../../i18n/lang.ts';

const stampSchema = z.array(
  z.object({
    id: z.string(),
    cells: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        value: z.string(),
        auto: z.enum(['title', 'date', 'scale', 'sheet']).exactOptional(),
      }),
    ),
  }),
);

const projectSchema = z.object({
  format: z.enum(SHEET_FORMATS),
  landscape: z.boolean(),
  widthMm: z.number(),
  heightMm: z.number(),
  pressure: z.object({ pneumatic: z.number(), hydraulic: z.number() }),
  voltageV: z.number(),
  /** 'school', 'own', 'none', or "=" with the name of a saved template */
  stamp: z.string(),
  /** The title block the user has made on this page */
  own: stampSchema.default([]),
  stampLang: z.enum(['auto', ...LANGS]),
  /** Texts of the title block by the id of the field: designer, group, teacher, school */
  texts: z.record(z.string(), z.string()),
});

/** Usual width of the library in pixels and how far it can be dragged. It never takes more than half of the window */
export const LIBRARY_WIDTH = 328;
export const LIBRARY_LEAST = 214;
export const LIBRARY_MOST = 900;
/** Height of the panel of the selected part, percent of the library */
export const PANEL_PCT = 45;
export const PANEL_LEAST = 12;
export const PANEL_MOST = 80;
export const DIAGRAM_PCT = 42;
/** The program of a logic module beside the running sheet, percent of the width */
export const PROGRAM_LEAST = 18;
export const PROGRAM_MOST = 80;
export const PROGRAM_PCT = 42;
export const DIAGRAM_LEAST = 18;
export const DIAGRAM_MOST = 75;

const schema = z.object({
  lang: z.enum(LANGS),
  connect: z.enum(['both', 'hold', 'click']).default('both'),
  snap: z.boolean().default(true),
  grid: z.boolean().default(true),
  portNumbers: z.boolean().default(true),
  partNames: z.boolean().default(true),
  /** Numbers of current paths */
  pathNumbers: z.boolean().default(true),
  /** In which paths the contacts of a relay stand, under its coil */
  contactTables: z.boolean().default(true),
  library: z.boolean().default(true),
  /** Displacement-step diagram under the sheet */
  diagram: z.boolean().default(false),
  diagramMode: z.enum(['time', 'step']).default('step'),
  /** Side of the window where the library stands */
  librarySide: z.enum(['left', 'right']).default('right'),
  /** Parts in one row of the library */
  libraryColumns: z.number().int().min(2).max(4).default(3),
  /** Width of the library the user has dragged it to, pixels. Without it the width follows the window */
  libraryWidth: z.number().min(LIBRARY_LEAST).max(LIBRARY_MOST).optional(),
  /** Height the user has dragged the panel of the selected part to. Without it the panel is as high as what is in it */
  panelPct: z.number().min(PANEL_LEAST).max(PANEL_MOST).optional(),
  /** Shortcuts the user has changed: the usual keys of a command and the ones it has now */
  keys: z.record(z.string(), z.string()).default({}),
  /** Parts with a star, in the order they were chosen */
  favourites: z.array(z.string()).default([]),
  /** They stand in a row under the tools */
  favouritesRow: z.boolean().default(true),
  /** Buttons of the circuit under the running sheet, and whether they are held or go in with a click */
  buttonsPanel: z.boolean().default(true),
  /** The program of a module beside the running sheet */
  programPanel: z.boolean().default(true),
  buttonsMode: z.enum(['hold', 'press']).default('hold'),
  /** A program that came as a ladder diagram is shown as one, not as blocks */
  ladder: z.boolean().default(true),
  /** A long ladder diagram stands in columns. Usually it is one strip, read from top to bottom as in LOGO! */
  ladderColumns: z.boolean().default(false),
  /** Height of the diagram, percent of the place it shares with the sheet, and the size of its drawing */
  programPct: z.number().min(PROGRAM_LEAST).max(PROGRAM_MOST).default(PROGRAM_PCT),
  diagramPct: z.number().min(DIAGRAM_LEAST).max(DIAGRAM_MOST).default(DIAGRAM_PCT),
  diagramZoom: z.number().min(0.5).max(3).default(1),
  pdf: z
    .object({
      frame: z.boolean(),
      settings: z.boolean(),
      partsList: z.boolean(),
      /** What the user has written about parts and blocks */
      comments: z.boolean().default(true),
      diagram: z.boolean().default(false),
      /** Programs of logic modules and the GRAFCET, every one on its own page */
      programs: z.boolean().default(true),
      embed: z.boolean(),
      colour: z.boolean().default(true),
    })
    .default({
      frame: true,
      settings: true,
      partsList: false,
      comments: true,
      diagram: false,
      programs: true,
      embed: true,
      colour: true,
    }),
  /** Where a new circuit is saved by the one who has an account */
  newPlace: z.enum(['computer', 'account']).default('computer'),
  /** Distance of the points parts snap to, millimetres */
  gridMm: z.number().min(0.5).max(50).default(GRID_MM),
  pressureUnit: z.enum(PRESSURE_UNITS).default('bar'),
  /** Pieces of circuits the user has saved: a name and a small .pstn */
  ownParts: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        domain: z.enum(['pneumatic', 'hydraulic', 'electric']),
        text: z.string(),
      }),
    )
    .default([]),
  /** Look of the last text on a sheet, the next one begins with it */
  text: z
    .object({
      sizeMm: z.number().min(0.5).max(200),
      stroke: z.string(),
      fill: z.string(),
      style: textStyleSchema,
    })
    .default({ sizeMm: 4.233, stroke: '#17242B', fill: '', style: {} }),
  /** Choices of the last new circuit, offered for the next one */
  project: projectSchema.default({
    format: 'A4',
    landscape: true,
    widthMm: 297,
    heightMm: 210,
    pressure: { pneumatic: 6, hydraulic: 50 },
    voltageV: 24,
    stamp: 'school',
    stampLang: 'auto',
    own: [],
    texts: {},
  }),
  /** Tasks the program has found right */
  tasksDone: z.array(z.string()).default([]),
  templates: z.array(z.object({ name: z.string(), rows: stampSchema })).default([]),
});

export type Prefs = z.infer<typeof schema>;

const KEY = 'pistonpad-settings';

const browserLang = (): Lang => LANGS.find((l) => navigator.language.toLowerCase().startsWith(l)) ?? 'en';

const read = (): Prefs => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const saved = (typeof raw === 'object' ? raw : {}) as Partial<Prefs> | null;
    // the tables of contacts used to be shown and hidden together with the numbers of paths
    const tables = saved?.pathNumbers === false ? { contactTables: false } : {};
    const all: Record<string, unknown> = { lang: browserLang(), ...tables, ...saved };
    const parsed = schema.safeParse(all);
    if (parsed.success) return parsed.data;
    // one value that makes no sense does not take the others with it
    for (const issue of parsed.error.issues) delete all[String(issue.path[0])];
    return schema.parse({ lang: browserLang(), ...all });
  } catch {
    // no storage in this browser: the settings live until the page is closed
  }
  return schema.parse({ lang: browserLang() });
};

export const usePrefs = create<Prefs>()(() => read());

usePrefs.subscribe((prefs) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // see read()
  }
});

export const setPrefs = (change: Partial<Prefs>): void => usePrefs.setState(change);
