import { useCallback, useEffect, useState } from 'react';
import { findPart } from '../../catalog/index.ts';
import { titleOf } from '../../circuit/defaults.ts';
import type { Domain } from '../../circuit/types.ts';
import { forgetCircuit, keepCircuit, listCircuits, type SavedCircuit } from '../../files/browser.ts';
import { Dialog } from '../common/Dialog.tsx';
import { Icon } from '../common/Icon.tsx';
import { LangChoice } from '../common/LangChoice.tsx';
import { PartSymbol } from '../common/PartSymbol.tsx';
import { REPOSITORY } from '../common/site.ts';
import { goTo, openCircuit, useEditor } from '../state/editor.ts';
import { downloadCircuit, openFiles, saveAllCircuits } from '../state/files.ts';
import { chooseCircuit } from '../state/hotkeys.ts';
import { startProject } from '../state/project.ts';
import { DOMAIN_NAMES, DOMAINS, useLang, useT } from '../state/text.ts';
import { Preview } from './Preview.tsx';

const COVER: Readonly<Record<Domain, readonly string[]>> = {
  pneumatic: ['air.double-acting-cylinder', 'air.5-2-way-solenoid-valve-spring-return'],
  hydraulic: ['oil.double-acting-cylinder', 'oil.4-3-way-solenoid-valve-closed-centre'],
  electric: ['el.breaker-3-pole', 'el.motor-three-phase'],
};

export const Start = () => {
  const t = useT();
  const lang = useLang();
  const storage = useEditor((s) => s.storage);
  const [saved, setSaved] = useState<readonly SavedCircuit[]>([]);
  const [doomed, setDoomed] = useState<SavedCircuit | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      setSaved(await listCircuits());
    } catch {
      useEditor.setState({ storage: false });
    }
  }, []);
  const notice = useEditor((s) => s.notice);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a notice tells that circuits were added
  useEffect(() => void reload(), [reload, notice]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: files can be dropped anywhere, the button "Open file" does the same
    <div
      className="start"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void openFiles(e.dataTransfer.files);
      }}
    >
      <header>
        <span className="logo">PistonPad</span>
        <button type="button" className="link" onClick={() => goTo('study')}>
          {t('study')}
        </button>
        <button type="button" className="link" onClick={() => goTo('guide')}>
          {t('howToUse')}
        </button>
        <a className="link" href={REPOSITORY} target="_blank" rel="noreferrer">
          GitHub
          <Icon name="outside" size={16} />
        </a>
        <LangChoice />
      </header>
      <main>
        <h1>{t('newCircuit')}</h1>
        <div className="domains">
          {DOMAINS.map((d) => (
            <button key={d} type="button" className={d} onClick={() => startProject(d)}>
              <span className="picture">
                {COVER[d].map((id) => {
                  const part = findPart(id);
                  return part && <PartSymbol key={id} part={part} />;
                })}
              </span>
              <span className="caption">
                {t(DOMAIN_NAMES[d])}
                <Icon name="arrow" />
              </span>
            </button>
          ))}
        </div>
        <div className="mine">
          {saved.length > 0 && <h2>{t('myCircuits')}</h2>}
          <button type="button" className="link" onClick={chooseCircuit}>
            <Icon name="folder" size={20} />
            {t('openFile')}
          </button>
          {saved.length > 1 && (
            <button type="button" className="link" onClick={() => void saveAllCircuits()}>
              {t('saveAll')}
            </button>
          )}
        </div>
        {!storage && <p className="warning">{t('storageOff')}</p>}
        <ul className="saved">
          {saved.map((s) => (
            <li key={s.id} className={s.circuit.domain}>
              <button
                type="button"
                className="picture"
                aria-label={titleOf(s.circuit, lang)}
                onClick={() => openCircuit(s.circuit, s.id)}
              >
                <Preview circuit={s.circuit} />
              </button>
              <div className="row">
                <input
                  aria-label={t('rename')}
                  key={lang}
                  defaultValue={titleOf(s.circuit, lang)}
                  maxLength={200}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    if (!name || name === titleOf(s.circuit, lang)) {
                      e.currentTarget.value = titleOf(s.circuit, lang);
                      return;
                    }
                    void keepCircuit({ ...s, circuit: { ...s.circuit, name } }).then(reload);
                  }}
                />
              </div>
              <div className="row">
                <time dateTime={new Date(s.updatedAt).toISOString()}>
                  {new Date(s.updatedAt).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' })}
                </time>
                <button
                  type="button"
                  aria-label={t('downloadCircuit')}
                  title={t('downloadCircuit')}
                  onClick={() => downloadCircuit(s.circuit)}
                >
                  <Icon name="download" size={18} />
                </button>
                <button
                  type="button"
                  className="bin"
                  aria-label={t('deleteCircuit')}
                  title={t('deleteCircuit')}
                  onClick={() => setDoomed(s)}
                >
                  <Icon name="delete" size={18} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </main>
      {doomed && (
        <Dialog title={t('deleteCircuit')} onClose={() => setDoomed(null)}>
          <p>{t('deleteAsk', titleOf(doomed.circuit, lang))}</p>
          <div className="dialog-end">
            <button type="button" className="plain" onClick={() => setDoomed(null)}>
              {t('cancel')}
            </button>
            <button
              type="button"
              className="main danger"
              onClick={() => {
                void forgetCircuit(doomed.id).then(reload);
                setDoomed(null);
              }}
            >
              {t('delete')}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
};
