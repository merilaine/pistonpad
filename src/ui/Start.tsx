import { useCallback, useEffect, useMemo, useState } from 'react';
import { findPart } from '../catalog/index.ts';
import { forgetScheme, keepScheme, listSchemes, type SavedScheme } from '../files/store.ts';
import { boxOf, joinBoxes } from '../geometry.ts';
import { drawScheme } from '../scheme/draw.ts';
import { linePoints } from '../scheme/ops.ts';
import { partBox } from '../scheme/parts.ts';
import type { Domain, Scheme } from '../scheme/types.ts';
import { Dialog } from './Dialog.tsx';
import { openFiles, saveAllSchemes } from './files.ts';
import { LangSelect } from './Header.tsx';
import { figureBox } from './hit.ts';
import { chooseScheme } from './hotkeys.ts';
import { Icon } from './Icon.tsx';
import { Items } from './Items.tsx';
import { PartSymbol } from './Library.tsx';
import { goTo, newScheme, openScheme, useEditor } from './store.ts';
import { useLang, useT } from './t.ts';

/** Only what is drawn, without the empty part of the sheet */
export const Preview = ({ scheme }: { readonly scheme: Scheme }) => {
  const lang = useLang();
  const items = useMemo(
    () => drawScheme(scheme, { lang, names: false, portLabels: false, frame: false, today: new Date() }),
    [scheme, lang],
  );
  const box = joinBoxes([
    ...scheme.parts.map(partBox),
    ...scheme.figures.map(figureBox),
    ...scheme.lines
      .map((l) => linePoints(scheme, l))
      .filter((p) => p.length > 0)
      .map(boxOf),
  ]) ?? { x0: 0, y0: 0, x1: 60, y1: 40 };
  // a small drawing is not blown up to the whole card
  const w = Math.max(70, box.x1 - box.x0 + 8);
  const h = Math.max(44, box.y1 - box.y0 + 8);
  return (
    <svg
      viewBox={`${(box.x0 + box.x1 - w) / 2} ${(box.y0 + box.y1 - h) / 2} ${w} ${h}`}
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <Items items={items} />
    </svg>
  );
};

const COVER: Readonly<Record<Domain, readonly string[]>> = {
  pneumatic: ['air.double-acting-cylinder', 'air.5-2-way-solenoid-valve-spring-return'],
  hydraulic: ['oil.double-acting-cylinder', 'oil.4-3-way-solenoid-valve-closed-centre'],
};

export const Start = () => {
  const t = useT();
  const lang = useLang();
  const storage = useEditor((s) => s.storage);
  const [saved, setSaved] = useState<readonly SavedScheme[]>([]);
  const [doomed, setDoomed] = useState<SavedScheme | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      setSaved(await listSchemes());
    } catch {
      useEditor.setState({ storage: false });
    }
  }, []);
  const notice = useEditor((s) => s.notice);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a notice tells that schemes were added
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
        <button type="button" className="link" onClick={() => goTo('guide')}>
          {t('howToUse')}
        </button>
        <LangSelect />
      </header>
      <main>
        <h1>{t('newScheme')}</h1>
        <div className="domains">
          {(['pneumatic', 'hydraulic'] as const).map((d) => (
            <button key={d} type="button" className={d} onClick={() => newScheme(d, t('untitled'))}>
              <span className="picture">
                {COVER[d].map((id) => {
                  const part = findPart(id);
                  return part && <PartSymbol key={id} part={part} />;
                })}
              </span>
              <span className="caption">
                {t(d === 'pneumatic' ? 'pneumatics' : 'hydraulics')}
                <Icon name="arrow" />
              </span>
            </button>
          ))}
        </div>
        <div className="mine">
          {saved.length > 0 && <h2>{t('mySchemes')}</h2>}
          <button type="button" className="link" onClick={chooseScheme}>
            <Icon name="folder" size={20} />
            {t('openFile')}
          </button>
          {saved.length > 1 && (
            <button type="button" className="link" onClick={() => void saveAllSchemes()}>
              {t('saveAll')}
            </button>
          )}
        </div>
        {!storage && <p className="warning">{t('storageOff')}</p>}
        <ul className="saved">
          {saved.map((s) => (
            <li key={s.id} className={s.scheme.domain}>
              <button
                type="button"
                className="picture"
                aria-label={s.scheme.name}
                onClick={() => openScheme(s.scheme, s.id)}
              >
                <Preview scheme={s.scheme} />
              </button>
              <div className="row">
                <input
                  aria-label={t('rename')}
                  defaultValue={s.scheme.name}
                  maxLength={200}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    if (!name || name === s.scheme.name) {
                      e.currentTarget.value = s.scheme.name;
                      return;
                    }
                    void keepScheme({ ...s, scheme: { ...s.scheme, name } }).then(reload);
                  }}
                />
                <button
                  type="button"
                  aria-label={t('deleteScheme')}
                  title={t('deleteScheme')}
                  onClick={() => setDoomed(s)}
                >
                  <Icon name="delete" size={18} />
                </button>
              </div>
              <time dateTime={new Date(s.updatedAt).toISOString()}>
                {new Date(s.updatedAt).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' })}
              </time>
            </li>
          ))}
        </ul>
      </main>
      {doomed && (
        <Dialog title={t('deleteScheme')} onClose={() => setDoomed(null)}>
          <p>{t('deleteAsk', doomed.scheme.name)}</p>
          <div className="dialog-end">
            <button type="button" className="plain" onClick={() => setDoomed(null)}>
              {t('cancel')}
            </button>
            <button
              type="button"
              className="main danger"
              onClick={() => {
                void forgetScheme(doomed.id).then(reload);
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
