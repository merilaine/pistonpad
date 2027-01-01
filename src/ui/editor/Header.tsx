import { useEffect, useRef, useState } from 'react';
import { isUntitled, titleOf } from '../../circuit/defaults.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { AccountCorner } from '../account/AccountCorner.tsx';
import { SyncState } from '../account/SyncState.tsx';
import { Icon } from '../common/Icon.tsx';
import { LangChoice } from '../common/LangChoice.tsx';
import { type MenuItem, MenuList } from '../common/MenuList.tsx';
import { zoomBy } from '../sheet/view.ts';
import {
  change,
  copySelection,
  duplicateSelection,
  GRAFCET_PAGE,
  goTo,
  groupSelection,
  mirrorSelection,
  pasteClip,
  programModule,
  redo,
  removeSelection,
  requestFit,
  saveNow,
  say,
  selectAll,
  setDialog,
  setEditing,
  undo,
  ungroupSelection,
  useEditor,
} from '../state/editor.ts';
import { saveCopy, saveFile, savePng, saveSvg } from '../state/files.ts';
import { dropStep } from '../state/grafcet.ts';
import { COPY_SUFFIX, chooseCircuit, chooseInsert, chooseLogo } from '../state/hotkeys.ts';
import { chooseAll, copyChosen, doubleChosen, pasteBlocks, removeChosen } from '../state/logic.ts';
import { saveLogo } from '../state/logo.ts';
import { type Prefs, setPrefs, usePrefs } from '../state/prefs.ts';
import { toggleDiagram, useRun } from '../state/run.ts';
import { DOMAIN_NAMES, useLang, useT } from '../state/text.ts';
import { turnSelection } from '../state/texts.ts';

const useMenus = (): readonly { readonly key: MessageKey; readonly items: readonly MenuItem[] }[] => {
  const editing = useEditor((s) => s.editing);
  const canUndo = useEditor((s) => s.past.length > 0);
  const some = useEditor((s) => s.selection.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const prefs = usePrefs();
  const running = useRun((s) => s.simulation !== null);
  const chart = useEditor((s) => s.page === GRAFCET_PAGE && s.circuit.grafcet !== undefined);
  const program = useEditor((s) => programModule(s) !== undefined);
  const off = !editing || running;
  /** Commands for parts of a sheet */
  const offPart = off || chart || program;
  /** Commands that blocks of a program know too */
  const offCopy = off || chart;
  const flip =
    (
      key: keyof Pick<
        Prefs,
        | 'library'
        | 'grid'
        | 'portNumbers'
        | 'partNames'
        | 'pathNumbers'
        | 'contactTables'
        | 'buttonsPanel'
        | 'programPanel'
      >,
    ): (() => void) =>
    () =>
      setPrefs({ [key]: !prefs[key] });
  return [
    {
      key: 'menuFile',
      items: [
        { key: 'newCircuit', hotkey: 'Alt+N', run: () => goTo('start') },
        { key: 'open', hotkey: 'Ctrl+O', run: chooseCircuit },
        { key: 'openLogo', run: chooseLogo },
        { key: 'insertFile', run: chooseInsert, off },
        { key: 'save', hotkey: 'Ctrl+S', run: saveFile, line: true },
        { key: 'saveCopy', hotkey: 'Ctrl+Shift+S', run: () => void saveCopy(COPY_SUFFIX) },
        { key: 'saveLogo', run: () => void saveLogo() },
        { key: 'savePdf', hotkey: 'Ctrl+P', run: () => setDialog('pdf'), line: true },
        { key: 'savePng', run: () => void savePng() },
        { key: 'saveSvg', run: () => void saveSvg() },
        { key: 'circuitSettings', run: () => goTo('project'), off, line: true },
        { key: 'titleBlock', run: () => setDialog('stamp'), off },
        { key: 'settings', run: () => setDialog('settings'), off: running },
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
            if (program ? copyChosen() : copySelection()) (program ? removeChosen : removeSelection)();
          },
          off: offCopy,
          line: true,
        },
        { key: 'copy', hotkey: 'Ctrl+C', run: program ? copyChosen : copySelection, off: offCopy },
        { key: 'paste', hotkey: 'Ctrl+V', run: program ? pasteBlocks : pasteClip, off: offCopy },
        { key: 'duplicate', hotkey: 'Ctrl+D', run: program ? doubleChosen : duplicateSelection, off: offCopy },
        { key: 'delete', hotkey: 'Delete', run: chart ? dropStep : program ? removeChosen : removeSelection, off },
        { key: 'rotate', hotkey: 'R', run: turnSelection, off: offPart, line: true },
        { key: 'mirror', hotkey: 'F', run: mirrorSelection, off: offPart },
        { key: 'group', hotkey: 'Ctrl+G', run: groupSelection, off: offPart, line: true },
        { key: 'ungroup', hotkey: 'Ctrl+Shift+G', run: ungroupSelection, off: offPart },
        { key: 'saveOwn', run: () => setDialog('own'), off: offPart || !some },
        { key: 'selectAll', hotkey: 'Ctrl+A', run: program ? chooseAll : selectAll, off: offCopy, line: true },
        {
          key: 'findPart',
          hotkey: 'Ctrl+F',
          run: () => document.querySelector<HTMLInputElement>('#find-part')?.focus(),
          off: offCopy,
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
        {
          key: prefs.librarySide === 'left' ? 'libraryToRight' : 'libraryToLeft',
          run: () => setPrefs({ librarySide: prefs.librarySide === 'left' ? 'right' : 'left' }),
          off: !prefs.library && !running,
        },
        {
          key: 'favourites',
          run: () => {
            setPrefs({ favouritesRow: !prefs.favouritesRow });
            if (!prefs.favouritesRow && prefs.favourites.length === 0) say('favouritesEmpty');
          },
          checked: prefs.favouritesRow,
          off,
        },
        { key: 'diagram', hotkey: 'D', run: toggleDiagram, checked: prefs.diagram },
        { key: 'buttonsPanel', run: flip('buttonsPanel'), checked: prefs.buttonsPanel },
        { key: 'programPanel', run: flip('programPanel'), checked: prefs.programPanel },
        { key: 'grid', run: flip('grid'), checked: prefs.grid },
        { key: 'portNumbers', run: flip('portNumbers'), checked: prefs.portNumbers },
        { key: 'partNames', run: flip('partNames'), checked: prefs.partNames },
        { key: 'pathNumbers', run: flip('pathNumbers'), checked: prefs.pathNumbers },
        { key: 'contactTables', run: flip('contactTables'), checked: prefs.contactTables },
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
        { key: 'study', run: () => goTo('study') },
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
  const circuit = useEditor((s) => s.circuit);
  const editing = useEditor((s) => s.editing);
  const running = useRun((s) => s.simulation !== null);
  const lang = useLang();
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
            {open === m.key && <MenuList label={t(m.key)} items={m.items} onDone={() => setOpen(null)} />}
          </div>
        ))}
      </nav>
      <div className="title">
        <input
          aria-label={t('circuit')}
          value={isUntitled(circuit.name) ? '' : circuit.name}
          placeholder={titleOf(circuit, lang)}
          maxLength={200}
          readOnly={!editing || running}
          onChange={(e) => {
            const { value } = e.target;
            change((s) => {
              s.name = value;
            }, 'name');
          }}
        />
        <span className="section">{t(DOMAIN_NAMES[circuit.domain])}</span>
        <SyncState />
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: two buttons that switch the mode */}
      <div className="modes" role="group" aria-label={t('mode')}>
        <button type="button" aria-pressed={editing} disabled={running} onClick={() => setEditing(true)}>
          <Icon name="pen" size={18} />
          <span>{t('editor')}</span>
        </button>
        <button type="button" aria-pressed={!editing} disabled={running} onClick={() => setEditing(false)}>
          <Icon name="eye" size={18} />
          <span>{t('viewer')}</span>
        </button>
      </div>
      <LangChoice />
      <AccountCorner />
    </header>
  );
};
