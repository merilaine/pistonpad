import { useMemo, useState } from 'react';
import { groups, partsOfGroup } from '../../catalog/index.ts';
import { isWireMark } from '../../catalog/links.ts';
import type { PartDef } from '../../catalog/types.ts';
import { partTitle } from '../../circuit/title.ts';
import { Icon } from '../common/Icon.tsx';
import { goToPart } from '../sheet/jump.ts';
import { Preview } from '../start/Preview.tsx';
import { useEditor } from '../state/editor.ts';
import { circuitOfOwn, type OwnPart, placingOf, removeOwn } from '../state/ownParts.ts';
import { LIBRARY_WIDTH, setPrefs, usePrefs } from '../state/prefs.ts';
import { DOMAIN_NAMES, useLang, useT } from '../state/text.ts';
import { useFavourites } from './Favourites.tsx';
import { Panel } from './Panel.tsx';
import { PartCell } from './PartCell.tsx';

const FAVOURITES = 'favourites';

/** One of "My parts": put on the sheet like any other part */
const OwnCell = ({ part, size }: { readonly part: OwnPart; readonly size: number }) => {
  const t = useT();
  const id = placingOf(part);
  const placing = useEditor((s) => s.placing);
  const circuit = circuitOfOwn(part);
  const start = (): void =>
    useEditor.setState({ placing: id, placingFor: null, placingName: null, tool: 'select', selection: [] });
  return (
    <div className="own-cell">
      <button
        type="button"
        title={part.name}
        aria-label={part.name}
        aria-pressed={placing === id}
        onPointerDown={(e) => {
          e.currentTarget.releasePointerCapture(e.pointerId);
          if (e.button === 0) start();
        }}
        onMouseDown={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') start();
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        {circuit && <Preview circuit={circuit} least={34} />}
        {size < 4 && <span>{part.name}</span>}
      </button>
      <button
        type="button"
        className="remove"
        aria-label={t('ownRemove', part.name)}
        title={t('ownRemove', part.name)}
        onClick={() => removeOwn(part.id)}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
};

export const Library = () => {
  const t = useT();
  const lang = useLang();
  const domain = useEditor((s) => s.circuit.domain);
  const size = usePrefs((s) => s.libraryColumns);
  const width = usePrefs((s) => s.libraryWidth);
  // a wider library shows more parts in a row, not larger ones
  const columns = Math.min(12, Math.max(2, Math.floor((size * (width ?? LIBRARY_WIDTH)) / LIBRARY_WIDTH + 0.1)));
  const isLeft = usePrefs((s) => s.librarySide === 'left');
  const [chosen, setElectric] = useState(false);
  const electric = chosen || domain === 'electric';
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());

  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      groups
        .filter((g) =>
          q ? g.domain === 'electric' || g.domain === domain : g.domain === (electric ? 'electric' : domain),
        )
        .map((g) => ({
          group: g,
          parts: partsOfGroup(g.id).filter(
            (p) => !q || Object.values(p.names).some((n) => n.toLowerCase().includes(q)),
          ),
        }))
        .filter((g) => g.parts.length > 0),
    [q, domain, electric],
  );

  const parts = useEditor((s) => s.circuit.parts);
  const onSheet = q
    ? parts
        .filter((p) => !isWireMark(p.type))
        .filter((p) => p.name.toLowerCase().includes(q) || partTitle(p, lang).toLowerCase().includes(q))
        .slice(0, 30)
    : [];
  const ownParts = usePrefs((s) => s.ownParts);
  const own = ownParts.filter(
    (p) => (p.domain === domain || p.domain === 'electric') && (!q || p.name.toLowerCase().includes(q)),
  );

  const favourites = useFavourites().filter(
    (p) => !q || Object.values(p.names).some((name) => name.toLowerCase().includes(q)),
  );
  /** A group with its parts. A click on the name closes it */
  const fold = (id: string, name: string, list: readonly PartDef[]) => {
    const open = q !== '' || !closed.has(id);
    return (
      <section key={id}>
        <button
          type="button"
          className="group"
          aria-expanded={open}
          onClick={() => {
            const next = new Set(closed);
            if (!next.delete(id)) next.add(id);
            setClosed(next);
          }}
        >
          {name}
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d={open ? 'M2 9l5-5 5 5' : 'M2 5l5 5 5-5'} />
          </svg>
        </button>
        {open && (
          <div className="cells" lang={lang} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {list.map((p) => (
              <PartCell key={p.id} part={p} size={size} />
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <aside className="library" aria-label={t('library')}>
      <div className="library-top">
        {domain !== 'electric' && (
          // biome-ignore lint/a11y/useSemanticElements: two buttons that switch the list
          <div className="switch" role="group" aria-label={t('library')}>
            <button type="button" aria-pressed={!electric} onClick={() => setElectric(false)}>
              {t(DOMAIN_NAMES[domain])}
            </button>
            <button type="button" aria-pressed={electric} onClick={() => setElectric(true)}>
              {t('electrics')}
            </button>
          </div>
        )}
        <div className="search">
          <input
            id="find-part"
            type="search"
            placeholder={t('findPart')}
            aria-label={t('findPart')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            title={t('smallerIcons')}
            aria-label={t('smallerIcons')}
            disabled={size >= 4}
            onClick={() => setPrefs({ libraryColumns: size + 1 })}
          >
            −
          </button>
          <button
            type="button"
            title={t('largerIcons')}
            aria-label={t('largerIcons')}
            disabled={size <= 2}
            onClick={() => setPrefs({ libraryColumns: size - 1 })}
          >
            +
          </button>
          <button
            type="button"
            className="move-side"
            title={t(isLeft ? 'libraryToRight' : 'libraryToLeft')}
            aria-label={t(isLeft ? 'libraryToRight' : 'libraryToLeft')}
            onClick={() => setPrefs({ librarySide: isLeft ? 'right' : 'left' })}
          >
            <Icon name={isLeft ? 'toRight' : 'toLeft'} size={20} />
          </button>
        </div>
      </div>
      <div className="groups">
        {onSheet.length > 0 && (
          <section>
            <h2 className="group">{t('onTheSheet')}</h2>
            <ul className="found">
              {onSheet.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => goToPart(p)}>
                    <b>{p.name}</b> {partTitle(p, lang)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {favourites.length > 0 && fold(FAVOURITES, t('favourites'), favourites)}
        {own.length > 0 && (
          <section>
            <h2 className="group">{t('ownParts')}</h2>
            <div className="cells own" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
              {own.map((p) => (
                <OwnCell key={p.id} part={p} size={size} />
              ))}
            </div>
          </section>
        )}
        {shown.length + own.length + favourites.length + onSheet.length === 0 && <p>{t('noParts')}</p>}
        {shown.map(({ group, parts }) => fold(group.id, group.names[lang], parts))}
      </div>
      <Panel />
    </aside>
  );
};
