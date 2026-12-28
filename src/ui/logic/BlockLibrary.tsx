import { useMemo, useState } from 'react';
import { BLOCK_GROUPS, BLOCKS, type BlockDef, blockDef, blockName, matchesBlock } from '../../catalog/blocks.ts';
import { SizeEdge } from '../common/SizeEdge.tsx';
import { FavouriteRow } from '../editor/Favourites.tsx';
import { Star } from '../editor/PartCell.tsx';
import type { Sorting } from '../editor/useSorting.ts';
import { blockOfFavourite, favouriteOf, placeBlock, useLogic } from '../state/logic.ts';
import { LIBRARY_WIDTH, PANEL_LEAST, PANEL_MOST, setPrefs, usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';
import { BlockIcon } from './BlockIcon.tsx';
import { BlockPanel } from './BlockPanel.tsx';

/** The panel under the library shows the settings of one block: they need more room than a part */
const PANEL_USUAL = 46;

/** Button with the picture of a block: in the library and among the favourites */
const BlockButton = ({
  def,
  named = true,
  sorting,
}: {
  readonly def: BlockDef;
  readonly named?: boolean;
  readonly sorting?: Sorting;
}) => {
  const lang = useLang();
  const isPlacing = useLogic((s) => s.placing === def.type);
  const id = favouriteOf(def.type);
  return (
    <button
      type="button"
      title={`${def.code}: ${blockName(def, lang)}. ${def.hint[lang]}`}
      aria-label={`${def.code}: ${blockName(def, lang)}`}
      aria-pressed={isPlacing}
      data-part={id}
      className={sorting?.held === id ? 'held' : undefined}
      onPointerDown={(e) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        if (e.button !== 0) return;
        if (sorting) sorting.onPress(id, e);
        else placeBlock(def.type);
      }}
      onMouseDown={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') placeBlock(def.type);
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      <BlockIcon def={def} />
      <b>{def.code}</b>
      {named && <span>{def.names[lang]}</span>}
    </button>
  );
};

const BlockCell = ({ def }: { readonly def: BlockDef }) => {
  const lang = useLang();
  return (
    <div className="part-cell" data-block={def.type}>
      <BlockButton def={def} />
      <Star id={favouriteOf(def.type)} name={`${def.code}, ${blockName(def, lang)}`} />
    </div>
  );
};

const useFavouriteBlocks = (): readonly BlockDef[] => {
  const ids = usePrefs((s) => s.favourites);
  return useMemo(
    () =>
      ids.flatMap((id) => {
        const type = blockOfFavourite(id);
        return type ? [blockDef(type)] : [];
      }),
    [ids],
  );
};

/** Favourite blocks above the sheet of a program */
export const FavouriteBlocks = () => {
  const t = useT();
  const all = useFavouriteBlocks().map((b) => favouriteOf(b.type));
  return (
    <FavouriteRow
      all={all}
      groups={[{ title: t('logicBlocks'), ids: all }]}
      button={(id, sorting, named) => {
        const type = blockOfFavourite(id);
        return type && <BlockButton def={blockDef(type)} named={named} sorting={sorting} />;
      }}
    />
  );
};

/** Blocks of the program: the search knows TON and the full name */
export const BlockLibrary = () => {
  const t = useT();
  const lang = useLang();
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const width = usePrefs((s) => s.libraryWidth) ?? LIBRARY_WIDTH;
  const pct = usePrefs((s) => s.panelPct);
  const columns = Math.min(10, Math.max(2, Math.floor((width - 40) / 92)));
  const favourites = useFavouriteBlocks().filter((b) => matchesBlock(b, query));
  const groups = [
    { id: 'favourites', name: t('favourites'), blocks: favourites },
    ...BLOCK_GROUPS.map((g) => ({
      id: g.id,
      name: g.names[lang],
      blocks: BLOCKS.filter((b) => b.group === g.id && matchesBlock(b, query)),
    })),
  ].filter((g) => g.blocks.length > 0);
  return (
    <aside className="library" aria-label={t('logicBlocks')}>
      <div className="library-top">
        <div className="search">
          <input
            id="find-part"
            type="search"
            placeholder={t('findBlock')}
            aria-label={t('findBlock')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div className="groups">
        {groups.length === 0 && <p>{t('noParts')}</p>}
        {groups.map((g) => {
          const isOpen = query.trim() !== '' || !closed.has(g.id);
          return (
            <section key={g.id}>
              <button
                type="button"
                className="group"
                aria-expanded={isOpen}
                onClick={() =>
                  setClosed((c) => {
                    const next = new Set(c);
                    if (!next.delete(g.id)) next.add(g.id);
                    return next;
                  })
                }
              >
                {g.name}
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d={isOpen ? 'M2 9l5-5 5 5' : 'M2 5l5 5 5-5'} />
                </svg>
              </button>
              {isOpen && (
                <div
                  className="cells blocks"
                  lang={lang}
                  style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                >
                  {g.blocks.map((b) => (
                    <BlockCell key={b.type} def={b} />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <SizeEdge
        label={t('dragDiagram')}
        axis="y"
        value={pct ?? PANEL_USUAL}
        min={PANEL_LEAST}
        max={PANEL_MOST}
        step={-4}
        valueAt={({ clientY }, edge) => {
          const all = edge.parentElement?.getBoundingClientRect();
          return all ? ((all.bottom - clientY) / all.height) * 100 : PANEL_USUAL;
        }}
        onChange={(panelPct) => setPrefs({ panelPct })}
        onReset={() => setPrefs({ panelPct: undefined })}
      />
      <div
        className="panel"
        style={pct ? { flex: `0 0 ${pct}%`, maxHeight: 'none' } : { maxHeight: `${PANEL_USUAL}%` }}
      >
        <BlockPanel />
      </div>
    </aside>
  );
};
