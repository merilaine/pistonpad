import { STAMP_LABELS } from '../../circuit/defaults.ts';
import { emptyCircuit, isLandscape, resizeSheet, schoolStamp, sheetOf, shortStamp } from '../../circuit/sheet.ts';
import type { Circuit, Domain, Sheet, StampRow } from '../../circuit/types.ts';
import type { Lang } from '../../i18n/index.ts';
import { change, currentSheet, openCircuit, requestFit } from './editor.ts';
import { type Prefs, usePrefs } from './prefs.ts';

/* Sheet, supply and title block: what a new circuit begins with and what the page "Circuit settings" changes */

export type Project = Prefs['project'];

export const NO_STAMP = 'none';
export const OWN = 'own';
export const SHORT = 'short';
export const SAVED = '=';

/** An own title block begins as a copy of the school one */
const ownRows = (p: Project, lang: Lang): readonly StampRow[] => (p.own.length > 0 ? p.own : schoolStamp(lang).rows);

const rowsFor = (p: Project, templates: Prefs['templates'], lang: Lang): readonly StampRow[] =>
  p.stamp === OWN
    ? ownRows(p, lang)
    : p.stamp === SHORT
      ? shortStamp(lang).rows
      : (templates.find((m) => SAVED + m.name === p.stamp)?.rows ?? schoolStamp(lang).rows);

/** The circuit these settings make */
export const circuitOf = (
  domain: Domain,
  name: string,
  p: Project,
  templates: Prefs['templates'],
  lang: Lang,
): Circuit => {
  const empty = emptyCircuit(domain, name.trim(), lang);
  return {
    ...empty,
    sheet: sheetOf(p.format, p.landscape, p.widthMm, p.heightMm),
    settings: {
      pressureBar: domain === 'electric' ? empty.settings.pressureBar : p.pressure[domain],
      voltageV: p.voltageV,
    },
    stamp: {
      visible: p.stamp !== NO_STAMP,
      ...(p.stampLang === 'auto' ? {} : { lang: p.stampLang }),
      rows: rowsFor(p, templates, lang).map((row) => ({
        ...row,
        // the texts of an own title block are written right in its table
        cells: row.cells.map((cell) => ({
          ...cell,
          value: cell.auto || p.stamp === OWN ? cell.value : (p.texts[cell.id] ?? cell.value),
        })),
      })),
    },
  };
};

/** true for a title block of the program with nothing written over its own values */
const isLike = (rows: readonly StampRow[], school: readonly StampRow[]): boolean => {
  return (
    rows.length === school.length &&
    rows.every((row, i) => {
      const same = school[i]?.cells ?? [];
      return (
        row.cells.length === same.length &&
        row.cells.every((cell, j) => {
          const labels: readonly string[] = Object.values(STAMP_LABELS[cell.id as keyof typeof STAMP_LABELS] ?? {});
          return cell.id === same[j]?.id && labels.includes(cell.label) && !(cell.auto && cell.value);
        })
      );
    })
  );
};

/** The settings an open circuit has now */
export const projectOf = ({ domain, settings, stamp }: Circuit, sheet: Sheet, known: Project): Project => ({
  ...known,
  format: sheet.format,
  landscape: isLandscape(sheet),
  widthMm: sheet.widthMm,
  heightMm: sheet.heightMm,
  pressure: domain === 'electric' ? known.pressure : { ...known.pressure, [domain]: settings.pressureBar },
  voltageV: settings.voltageV,
  stampLang: stamp.lang ?? 'auto',
  stamp: !stamp.visible
    ? NO_STAMP
    : isLike(stamp.rows, schoolStamp('en').rows)
      ? 'school'
      : isLike(stamp.rows, shortStamp('en').rows)
        ? SHORT
        : OWN,
  own: structuredClone(stamp.rows) as Project['own'],
  texts: Object.fromEntries(stamp.rows.flatMap((r) => r.cells.filter((c) => !c.auto).map((c) => [c.id, c.value]))),
});

/** A new circuit opens at once with the settings of the last one */
export const startProject = (domain: Domain): void => {
  const { project, templates, lang } = usePrefs.getState();
  openCircuit(circuitOf(domain, '', project, templates, lang));
};

/** Puts the chosen settings into the open circuit */
export const applyProject = (made: Circuit): void => {
  const { id } = currentSheet();
  change((d) => {
    d.name = made.name;
    resizeSheet(d, id, made.sheet);
    d.settings = { ...made.settings };
    // a hidden title block keeps what is written in it
    if (made.stamp.visible) d.stamp = structuredClone(made.stamp) as typeof d.stamp;
    else d.stamp.visible = false;
  });
  requestFit();
};
