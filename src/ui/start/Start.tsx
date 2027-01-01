import { useCallback, useEffect, useRef, useState } from 'react';
import { findPart } from '../../catalog/index.ts';
import { titleOf } from '../../circuit/defaults.ts';
import type { Domain } from '../../circuit/types.ts';
import { AccountCorner } from '../account/AccountCorner.tsx';
import { Dialog } from '../common/Dialog.tsx';
import { Icon } from '../common/Icon.tsx';
import { LangChoice } from '../common/LangChoice.tsx';
import { PartSymbol } from '../common/PartSymbol.tsx';
import { REPOSITORY } from '../common/site.ts';
import { askVersion } from '../state/account.ts';
import { useAccount } from '../state/accountStore.ts';
import { goTo, openCircuit, useEditor } from '../state/editor.ts';
import { downloadCircuit, openFiles, saveAllCircuits } from '../state/files.ts';
import { chooseCircuit } from '../state/hotkeys.ts';
import { forget, type Kept, keep, listKept, moveTo, type Place } from '../state/keep.ts';
import { startProject } from '../state/project.ts';
import { DOMAIN_NAMES, DOMAINS, useLang, useT } from '../state/text.ts';
import { Preview } from './Preview.tsx';
import { UpdateBar } from './UpdateBar.tsx';

const COVER: Readonly<Record<Domain, readonly string[]>> = {
  pneumatic: ['air.double-acting-cylinder', 'air.5-2-way-solenoid-valve-spring-return'],
  hydraulic: ['oil.double-acting-cylinder', 'oil.4-3-way-solenoid-valve-closed-centre'],
  electric: ['el.breaker-3-pole', 'el.motor-three-phase'],
};

/** With one more button on the card there is no room for the year */
const SHORT_TIME = { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' } as const;

/** On the card: where the circuit lies, or what is wrong with it */
const PlaceSign = ({ kept }: { readonly kept: Kept }) => {
  const t = useT();
  const wrong = kept.twoVersions ? 'twoVersions' : kept.noRoom ? 'noRoom' : null;
  return (
    <span className={wrong ? 'place wrong' : 'place'}>
      <Icon name={wrong ? 'cloudOff' : kept.place === 'computer' ? 'computer' : 'cloud'} size={16} />
      {t(wrong ?? (kept.place === 'computer' ? 'onComputer' : 'inAccount'))}
    </span>
  );
};

const MoveWindow = ({
  kept,
  onClose,
  onDone,
}: {
  readonly kept: Kept;
  readonly onClose: () => void;
  readonly onDone: () => Promise<void>;
}) => {
  const t = useT();
  const lang = useLang();
  const [copy, setCopy] = useState(true);
  return (
    <Dialog title={t('moveToAccountAsk')} onClose={onClose}>
      <p>{t('moveToAccountText', titleOf(kept.circuit, lang))}</p>
      <label className="check big">
        <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} />
        {t('leaveCopy')}
      </label>
      <p className="hint-box">{t('workHint')}</p>
      <div className="dialog-end">
        <button type="button" className="plain" onClick={onClose}>
          {t('cancel')}
        </button>
        <button
          type="button"
          className="main"
          onClick={() => {
            void moveTo(kept, 'account', copy).then(onDone);
            onClose();
          }}
        >
          {t('move')}
        </button>
      </div>
    </Dialog>
  );
};

export const Start = () => {
  const t = useT();
  const lang = useLang();
  const storage = useEditor((s) => s.storage);
  const [saved, setSaved] = useState<readonly Kept[]>([]);
  const [doomed, setDoomed] = useState<Kept | null>(null);
  const [moving, setMoving] = useState<Kept | null>(null);
  const [shown, setShown] = useState<Place | 'all'>('all');
  const account = useAccount((s) => s.account);
  const changes = useAccount((s) => s.changes);

  const reload = useCallback(async (): Promise<void> => {
    try {
      setSaved(await listKept());
    } catch {
      useEditor.setState({ storage: false });
    }
  }, []);
  const notice = useEditor((s) => s.notice);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a notice tells that circuits were added, the account that it has news
  useEffect(() => void reload(), [reload, notice, account?.id, changes]);

  // asked once, the sign on the card stays
  const asked = useRef(false);
  useEffect(() => {
    const two = saved.find((s) => s.twoVersions);
    if (!two || asked.current || useEditor.getState().dialog) return;
    asked.current = true;
    askVersion(two.id);
  }, [saved]);

  const visible = account && shown !== 'all' ? saved.filter((s) => s.place === shown) : saved;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: files can be dropped anywhere, the button "Open from computer" does the same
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
        <span className="space" />
        <LangChoice />
        <AccountCorner named />
      </header>
      <UpdateBar />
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
          {account && saved.length > 0 && (
            // biome-ignore lint/a11y/useSemanticElements: buttons that switch
            <div className="places" role="group" aria-label={t('whereCircuits')}>
              {(['all', 'computer', 'account'] as const).map((place) => (
                <button key={place} type="button" aria-pressed={shown === place} onClick={() => setShown(place)}>
                  {t(place === 'all' ? 'allPlaces' : place === 'computer' ? 'onComputer' : 'inAccount')}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="link" onClick={chooseCircuit}>
            <Icon name="folder" size={20} />
            {t('openComputer')}
          </button>
          {saved.length > 1 && (
            <button type="button" className="link" onClick={() => void saveAllCircuits()}>
              <Icon name="download" size={20} />
              {t('saveAll')}
            </button>
          )}
        </div>
        {!storage && <p className="warning">{t('storageOff')}</p>}
        <ul className="saved">
          {visible.map((s) => (
            <li key={s.place + s.id} className={account ? `${s.circuit.domain} placed` : s.circuit.domain}>
              <button
                type="button"
                className="picture"
                aria-label={titleOf(s.circuit, lang)}
                onClick={() => (s.twoVersions ? askVersion(s.id) : openCircuit(s.circuit, s))}
              >
                <Preview circuit={s.circuit} />
              </button>
              {account && <PlaceSign kept={s} />}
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
                    void keep({ ...s, updatedAt: Date.now(), circuit: { ...s.circuit, name } }, s.updatedAt).then(
                      reload,
                    );
                  }}
                />
              </div>
              <div className="row">
                <time dateTime={new Date(s.updatedAt).toISOString()}>
                  {new Date(s.updatedAt).toLocaleString(
                    lang,
                    account ? SHORT_TIME : { dateStyle: 'short', timeStyle: 'short' },
                  )}
                </time>
                {account && (
                  <button
                    type="button"
                    aria-label={t(s.place === 'computer' ? 'moveToAccount' : 'moveToComputer')}
                    title={t(s.place === 'computer' ? 'moveToAccount' : 'moveToComputer')}
                    onClick={() => {
                      if (s.twoVersions) askVersion(s.id);
                      else if (s.place === 'computer') setMoving(s);
                      else void moveTo(s, 'computer', false).then(reload);
                    }}
                  >
                    <Icon name={s.place === 'computer' ? 'cloudUp' : 'computer'} size={18} />
                  </button>
                )}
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
      {moving && <MoveWindow kept={moving} onClose={() => setMoving(null)} onDone={reload} />}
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
                void forget(doomed).then(reload);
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
