import { useMemo, useState } from 'react';
import { isUntitled, stampLabel, titleOf } from '../../circuit/defaults.ts';
import { frameItems } from '../../circuit/draw.ts';
import { emptyCircuit, schoolStamp, sheetOf } from '../../circuit/sheet.ts';
import { type Circuit, type Domain, SHEET_FORMATS, type SheetFormat, type StampRow } from '../../circuit/types.ts';
import type { Lang } from '../../i18n/index.ts';
import { Choice } from '../common/Choice.tsx';
import { Icon } from '../common/Icon.tsx';
import { Items } from '../common/Items.tsx';
import { LangChoice } from '../common/LangChoice.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import { PressureInput } from '../common/PressureInput.tsx';
import { StampLangChoice } from '../common/StampLangChoice.tsx';
import { StampTable } from '../common/StampTable.tsx';
import { goTo, openCircuit, useEditor } from '../state/editor.ts';
import { type Prefs, setPrefs, usePrefs } from '../state/prefs.ts';
import { DOMAIN_NAMES, useLang, useT } from '../state/text.ts';

type Project = Prefs['project'];

const NO_STAMP = 'none';
const OWN = 'own';
const SAVED = '=';

/** An own title block begins as a copy of the school one */
const ownRows = (p: Project, lang: Lang): readonly StampRow[] => (p.own.length > 0 ? p.own : schoolStamp(lang).rows);

const rowsFor = (p: Project, templates: Prefs['templates'], lang: Lang): readonly StampRow[] =>
  p.stamp === OWN
    ? ownRows(p, lang)
    : (templates.find((m) => SAVED + m.name === p.stamp)?.rows ?? schoolStamp(lang).rows);

/** The circuit these settings make: shown at the side and opened with "Create" */
const circuitOf = (domain: Domain, name: string, p: Project, templates: Prefs['templates'], lang: Lang): Circuit => {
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

/** First page of a new circuit: name, sheet, supply and title block. The empty sheet opens after it */
export const NewProject = () => {
  const t = useT();
  const lang = useLang();
  const domain = useEditor((s) => s.newDomain);
  const templates = usePrefs((s) => s.templates);
  const [project, setProject] = useState<Project>(() => usePrefs.getState().project);
  const [name, setName] = useState('');
  const edit = (values: Partial<Project>): void => setProject((p) => ({ ...p, ...values }));

  const circuit = useMemo(
    () => circuitOf(domain, name, project, templates, lang),
    [domain, name, project, templates, lang],
  );
  const { sheet, stamp } = circuit;
  const written = stamp.rows.flatMap((r) => r.cells).filter((c) => !c.auto);
  const size = (format: SheetFormat): string => {
    if (format === 'custom') return t('customSize');
    const s = sheetOf(format, false);
    return `${format}, ${s.widthMm} × ${s.heightMm}`;
  };

  const create = (): void => {
    setPrefs({ project });
    openCircuit(circuit);
  };

  return (
    <form
      className="project"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <header className="top">
        <button type="button" className="logo" onClick={() => goTo('start')}>
          PistonPad
        </button>
        <span className="space" />
        <LangChoice />
      </header>
      <main>
        <div className="project-form">
          <h1>{t('setupTitle')}</h1>
          <p className="lead">{t(DOMAIN_NAMES[domain])}</p>
          <label className="field">
            {t('circuitName')}
            <input
              // biome-ignore lint/a11y/noAutofocus: the page is opened to write this name
              autoFocus
              value={name}
              placeholder={titleOf({ name: '' }, lang)}
              maxLength={200}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <h2>{t('sheet')}</h2>
          <div className="fields">
            <div className="field">
              {t('sheetSize')}
              <Choice
                label={t('sheetSize')}
                value={project.format}
                options={SHEET_FORMATS.map((f) => ({ value: f, label: size(f) }))}
                onChange={(format) => edit({ format })}
              />
            </div>
            {project.format === 'custom' ? (
              <div className="fields">
                <NumberInput
                  label={t('width')}
                  value={project.widthMm}
                  min={20}
                  max={5000}
                  onChange={(widthMm) => edit({ widthMm })}
                />
                <NumberInput
                  label={t('height')}
                  value={project.heightMm}
                  min={20}
                  max={5000}
                  onChange={(heightMm) => edit({ heightMm })}
                />
              </div>
            ) : (
              <div className="field">
                {t('orientation')}
                {/* biome-ignore lint/a11y/useSemanticElements: two buttons that turn the sheet */}
                <div className="switch" role="group" aria-label={t('orientation')}>
                  {([true, false] as const).map((landscape) => (
                    <button
                      key={String(landscape)}
                      type="button"
                      aria-pressed={project.landscape === landscape}
                      onClick={() => edit({ landscape })}
                    >
                      {t(landscape ? 'landscape' : 'portrait')}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <h2>{t('supply')}</h2>
          <div className="fields">
            {domain !== 'electric' && (
              <PressureInput
                label={domain === 'pneumatic' ? 'airPressure' : 'oilPressure'}
                value={project.pressure[domain]}
                onChange={(v) => edit({ pressure: { ...project.pressure, [domain]: v } })}
              />
            )}
            <NumberInput
              label={t('voltage')}
              value={project.voltageV}
              min={1}
              max={1000}
              onChange={(voltageV) => edit({ voltageV })}
            />
          </div>

          <h2>{t('stampTitle')}</h2>
          <div className="fields">
            <div className="field">
              {t('template')}
              <Choice
                label={t('template')}
                value={project.stamp}
                options={[
                  { value: 'school', label: t('templateSchool') },
                  { value: OWN, label: t('ownStamp') },
                  ...templates.map((m) => ({ value: SAVED + m.name, label: m.name })),
                  { value: NO_STAMP, label: t('noStamp') },
                ]}
                onChange={(s) => edit({ stamp: s })}
              />
            </div>
            {stamp.visible && (
              <div className="field">
                {t('stampLang')}
                <StampLangChoice value={project.stampLang} onChange={(stampLang) => edit({ stampLang })} />
              </div>
            )}
            {stamp.visible &&
              project.stamp !== OWN &&
              written.map((cell) => (
                <label key={cell.id} className="field">
                  {stampLabel(stamp, cell, lang) || t('fieldText')}
                  <input
                    value={cell.value}
                    maxLength={500}
                    onChange={(e) => edit({ texts: { ...project.texts, [cell.id]: e.target.value } })}
                  />
                </label>
              ))}
          </div>
          {project.stamp === OWN && (
            <>
              <StampTable
                circuit={circuit}
                onChange={(rows) => edit({ own: structuredClone(rows) as Project['own'] })}
              />
              <p className="faint">{t('stampNote')}</p>
            </>
          )}
          <p className="faint">{t('setupNote')}</p>
          <div className="project-end">
            <button type="button" className="plain" onClick={() => goTo('start')}>
              {t('back')}
            </button>
            <button type="submit" className="main">
              {t('createCircuit')}
              <Icon name="arrow" size={18} />
            </button>
          </div>
        </div>
        <div className="project-view">
          <svg
            viewBox={`0 0 ${sheet.widthMm} ${sheet.heightMm}`}
            role="img"
            aria-label={isUntitled(name) ? titleOf({ name: '' }, lang) : name}
          >
            <rect width={sheet.widthMm} height={sheet.heightMm} fill="#fff" />
            {stamp.visible && <Items items={frameItems(circuit, new Date(), lang)} />}
          </svg>
        </div>
      </main>
    </form>
  );
};
