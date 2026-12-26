import { useMemo, useState } from 'react';
import { isUntitled, stampLabel, titleOf } from '../../circuit/defaults.ts';
import { frameItems } from '../../circuit/draw.ts';
import { sheetOf } from '../../circuit/sheet.ts';
import { SHEET_FORMATS, type SheetFormat } from '../../circuit/types.ts';
import { Choice } from '../common/Choice.tsx';
import { Items } from '../common/Items.tsx';
import { LangChoice } from '../common/LangChoice.tsx';
import { NumberInput } from '../common/NumberInput.tsx';
import { PressureInput } from '../common/PressureInput.tsx';
import { StampLangChoice } from '../common/StampLangChoice.tsx';
import { StampTable } from '../common/StampTable.tsx';
import { currentSheet, goTo, useEditor } from '../state/editor.ts';
import { setPrefs, usePrefs } from '../state/prefs.ts';
import { applyProject, circuitOf, NO_STAMP, OWN, type Project, projectOf, SAVED, SHORT } from '../state/project.ts';
import { DOMAIN_NAMES, useLang, useT } from '../state/text.ts';

/** Name, sheet, supply and title block of the open circuit on one page */
export const CircuitSetup = () => {
  const t = useT();
  const lang = useLang();
  const open = useEditor((s) => s.circuit);
  const { domain } = open;
  const templates = usePrefs((s) => s.templates);
  const [project, setProject] = useState<Project>(() => projectOf(open, currentSheet(), usePrefs.getState().project));
  const [name, setName] = useState(open.name);
  const [keep, setKeep] = useState(true);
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

  const finish = (): void => {
    if (keep) setPrefs({ project });
    applyProject(circuit);
    goTo('editor');
  };

  return (
    <form
      className="project"
      onSubmit={(e) => {
        e.preventDefault();
        finish();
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
                  { value: SHORT, label: t('templateShort') },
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
          <label className="check">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            {t('setupKeep')}
          </label>
          <div className="project-end">
            <button type="button" className="plain" onClick={() => goTo('editor')}>
              {t('cancel')}
            </button>
            <button type="submit" className="main">
              {t('done')}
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
