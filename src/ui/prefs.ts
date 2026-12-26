import { z } from 'zod';
import { create } from 'zustand';
import { LANGS, type Lang } from '../i18n/lang.ts';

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

const schema = z.object({
  lang: z.enum(LANGS),
  connect: z.enum(['both', 'hold', 'click']).default('both'),
  snap: z.boolean().default(true),
  grid: z.boolean().default(true),
  portNumbers: z.boolean().default(true),
  partNames: z.boolean().default(true),
  library: z.boolean().default(true),
  /** Parts in one row of the library */
  libraryColumns: z.number().int().min(2).max(4).default(3),
  pdf: z
    .object({ frame: z.boolean(), settings: z.boolean(), partsList: z.boolean(), embed: z.boolean() })
    .default({ frame: true, settings: true, partsList: false, embed: true }),
  templates: z.array(z.object({ name: z.string(), rows: stampSchema })).default([]),
});

export type Prefs = z.infer<typeof schema>;

const KEY = 'pistonpad-settings';

const browserLang = (): Lang => LANGS.find((l) => navigator.language.toLowerCase().startsWith(l)) ?? 'en';

const read = (): Prefs => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const parsed = schema.safeParse({ lang: browserLang(), ...(typeof raw === 'object' ? raw : {}) });
    if (parsed.success) return parsed.data;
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
