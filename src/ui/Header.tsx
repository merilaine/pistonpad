import { useEffect, useRef, useState } from 'react';
import { LANG_NAMES, LANGS, type Lang, type MessageKey } from '../i18n/index.ts';
import { saveCopy, saveFile, savePng, saveSvg } from './files.ts';
import { COPY_SUFFIX, chooseScheme } from './hotkeys.ts';
import { Icon } from './Icon.tsx';
import { type Prefs, setPrefs, usePrefs } from './prefs.ts';
import { zoomBy } from './Sheet.tsx';
import {
  change,
  copySelection,
  duplicateSelection,
  goTo,
  mirrorSelection,
  pasteClip,
  redo,
  removeSelection,
  requestFit,
  rotateSelection,
  saveNow,
  selectAll,
  setDialog,
  setEditing,
  undo,
  useEditor,
} from './store.ts';
import { useT } from './t.ts';

interface Item {
  readonly key: MessageKey;
  readonly hotkey?: string;
  readonly run: () => void;
  readonly off?: boolean;
  readonly checked?: boolean;
  readonly line?: boolean;
}

export const LangSelect = () => {
  const lang = usePrefs((s) => s.lang);
  const t = useT();
  return (
    <select
      className="lang"
      aria-label={t('language')}
      value={lang}
      onChange={(e) => setPrefs({ lang: e.target.value as Lang })}
    >
      {LANGS.map((l) => (
        <option key={l} value={l}>
          {LANG_NAMES[l]}
        </option>
      ))}
    </select>
  );
};

const useMenus = (): readonly { readonly key: MessageKey; readonly items: readonly Item[] }[] => {
  const editing = useEditor((s) => s.editing);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const prefs = usePrefs();
  const off = !editing;
  const flip =
    (key: keyof Pick<Prefs, 'library' | 'grid' | 'portNumbers' | 'partNames'>): (() => void) =>
    () =>
      setPrefs({ [key]: !prefs[key] });
  return [
    {
      key: 'menuFile',
      items: [
        { key: 'newScheme', hotkey: 'Alt+N', run: () => goTo('start') },
        { key: 'open', hotkey: 'Ctrl+O', run: chooseScheme },
        { key: 'save', hotkey: 'Ctrl+S', run: saveFile, line: true },
        { key: 'saveCopy', hotkey: 'Ctrl+Shift+S', run: () => void saveCopy(COPY_SUFFIX) },
        { key: 'savePdf', hotkey: 'Ctrl+P', run: () => setDialog('pdf'), line: true },
        { key: 'savePng', run: () => void savePng() },
        { key: 'saveSvg', run: () => void saveSvg() },
        { key: 'titleBlock', run: () => setDialog('stamp'), off, line: true },
        { key: 'settings', run: () => setDialog('settings') },
      ],
    },
    {
      key: 'menuEdit',
      items: [
        { key: 'undo', hotkey: 'Ctrl+Z', run: undo, off: off || !canUndo },
        { key: 'redo', hotkey: 'Ctrl+Y', run: redo, off: off || !canRedo },
        {
          key: 'cut',
          hotkey: 'Ctrl+X',
          run: () => {
            if (copySelection()) removeSelection();
          },
          off,
          line: true,
        },
        { key: 'copy', hotkey: 'Ctrl+C', run: copySelection, off },
        { key: 'paste', hotkey: 'Ctrl+V', run: pasteClip, off },
        { key: 'duplicate', hotkey: 'Ctrl+D', run: duplicateSelection, off },
        { key: 'delete', hotkey: 'Delete', run: removeSelection, off },
        { key: 'rotate', hotkey: 'R', run: rotateSelection, off, line: true },
        { key: 'mirror', hotkey: 'F', run: mirrorSelection, off },
        { key: 'selectAll', hotkey: 'Ctrl+A', run: selectAll, off, line: true },
        {
          key: 'findPart',
          hotkey: 'Ctrl+F',
          run: () => document.querySelector<HTMLInputElement>('#find-part')?.focus(),
          off,
        },
      ],
    },
    {
      key: 'menuView',
      items: [
        { key: 'editor', hotkey: 'E', run: () => setEditing(true), checked: editing },
        { key: 'viewer', hotkey: 'E', run: () => setEditing(false), checked: !editing },
        { key: 'zoomIn', hotkey: 'Ctrl +', run: () => zoomBy(1.25), line: true },
        { key: 'zoomOut', hotkey: 'Ctrl −', run: () => zoomBy(0.8) },
        { key: 'fitSheet', hotkey: 'Ctrl+0', run: requestFit },
        { key: 'library', run: flip('library'), checked: prefs.library, off, line: true },
        { key: 'grid', run: flip('grid'), checked: prefs.grid },
        { key: 'portNumbers', run: flip('portNumbers'), checked: prefs.portNumbers },
        { key: 'partNames', run: flip('partNames'), checked: prefs.partNames },
        {
          key: 'fullScreen',
          run: () =>
            void (document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen().catch(() => undefined)),
          line: true,
        },
      ],
    },
    {
      key: 'menuHelp',
      items: [
        { key: 'howToUse', run: () => goTo('guide') },
        { key: 'allParts', run: () => goTo('parts') },
        { key: 'hotkeys', hotkey: 'F1', run: () => setDialog('hotkeys') },
        { key: 'about', run: () => setDialog('about'), line: true },
      ],
    },
  ];
};

export const Header = () => {
  const t = useT();
  const menus = useMenus();
  const scheme = useEditor((s) => s.scheme);
  const editing = useEditor((s) => s.editing);
  const [open, setOpen] = useState<MessageKey | null>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent): void => {
      if (!nav.current?.contains(e.target as globalThis.Node)) setOpen(null);
    };
    const onEscape = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(null);
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', onEscape);
    };
  }, [open]);

  return (
    <header className="top">
      <button
        type="button"
        className="logo"
        title={t('startScreen')}
        onClick={() => {
          void saveNow().then(() => goTo('start'));
        }}
      >
        PistonPad
      </button>
      <nav ref={nav} className="menus">
        {menus.map((m) => (
          <div key={m.key} className="menu">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={open === m.key}
              onClick={() => setOpen(open === m.key ? null : m.key)}
              onPointerEnter={(e) => {
                if (open && e.pointerType === 'mouse') setOpen(m.key);
              }}
            >
              {t(m.key)}
            </button>
            {open === m.key && (
              <div role="menu" aria-label={t(m.key)}>
                {m.items.map((i) => (
                  <button
                    key={i.key}
                    type="button"
                    role="menuitem"
                    className={i.line ? 'line' : undefined}
                    disabled={i.off}
                    onClick={() => {
                      setOpen(null);
                      i.run();
                    }}
                  >
                    <span className="tick">{i.checked && <Icon name="check" size={16} />}</span>
                    <span>{t(i.key)}</span>
                    <kbd>{i.hotkey}</kbd>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      <span className="section">{t(scheme.domain === 'pneumatic' ? 'pneumatics' : 'hydraulics')}</span>
      <label className="title">
        <span>{t('scheme')}</span>
        <input
          value={scheme.name}
          maxLength={200}
          readOnly={!editing}
          onChange={(e) => {
            const { value } = e.target;
            change((s) => {
              s.name = value;
            }, 'name');
          }}
        />
      </label>
      {/* biome-ignore lint/a11y/useSemanticElements: two buttons that switch the mode */}
      <div className="modes" role="group" aria-label={t('mode')}>
        <button type="button" aria-pressed={editing} onClick={() => setEditing(true)}>
          <Icon name="pen" size={18} />
          <span>{t('editor')}</span>
        </button>
        <button type="button" aria-pressed={!editing} onClick={() => setEditing(false)}>
          <Icon name="eye" size={18} />
          <span>{t('viewer')}</span>
        </button>
      </div>
      <LangSelect />
    </header>
  );
};
