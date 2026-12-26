import { memo, useMemo, useState } from 'react';
import { groups, partsOfGroup, shortName } from '../catalog/index.ts';
import type { PartDef } from '../catalog/types.ts';
import { Panel } from './Panel.tsx';
import { setPrefs, usePrefs } from './prefs.ts';
import { useEditor } from './store.ts';
import { useLang, useT } from './t.ts';

/** The symbol in the middle of a 96 × 60 field, as on the sheet of all parts */
export const PartSymbol = memo(({ part }: { readonly part: PartDef }) => {
  const { shape, box } = part.thumb;
  const [w, h] = [box.x1 - box.x0, box.y1 - box.y0];
  // small symbols are not blown up: a part must look the same size as its neighbours
  const k = Math.min(92 / w, 56 / h, 1.35);
  const [vw, vh] = [96 / k, 60 / k];
  return (
    <svg
      viewBox={`${(box.x0 + box.x1 - vw) / 2} ${(box.y0 + box.y1 - vh) / 2} ${vw} ${vh}`}
      fill="none"
      stroke="#17242B"
      strokeWidth={1.4 / k}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={shape.d} />
      {shape.dashed && <path d={shape.dashed} strokeDasharray={`${4 / k} ${3 / k}`} />}
      {shape.solid && <path d={shape.solid} fill="#17242B" />}
    </svg>
  );
});
PartSymbol.displayName = 'PartSymbol';

export const Library = () => {
  const t = useT();
  const lang = useLang();
  const domain = useEditor((s) => s.scheme.domain);
  const placing = useEditor((s) => s.placing);
  const columns = usePrefs((s) => s.libraryColumns);
  const [electric, setElectric] = useState(false);
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());

  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      groups
        .filter((g) =>
          q
            ? g.domain !== (domain === 'pneumatic' ? 'hydraulic' : 'pneumatic')
            : g.domain === (electric ? 'electric' : domain),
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

  return (
    <aside className="library" aria-label={t('library')}>
      <div className="library-top">
        {/* biome-ignore lint/a11y/useSemanticElements: two buttons that switch the list */}
        <div className="switch" role="group" aria-label={t('library')}>
          <button type="button" aria-pressed={!electric} onClick={() => setElectric(false)}>
            {t(domain === 'pneumatic' ? 'pneumatics' : 'hydraulics')}
          </button>
          <button type="button" aria-pressed={electric} onClick={() => setElectric(true)}>
            {t('electrics')}
          </button>
        </div>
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
            disabled={columns >= 4}
            onClick={() => setPrefs({ libraryColumns: columns + 1 })}
          >
            −
          </button>
          <button
            type="button"
            title={t('largerIcons')}
            aria-label={t('largerIcons')}
            disabled={columns <= 2}
            onClick={() => setPrefs({ libraryColumns: columns - 1 })}
          >
            +
          </button>
        </div>
      </div>
      <div className="groups">
        {shown.length === 0 && <p>{t('noParts')}</p>}
        {shown.map(({ group, parts }) => {
          const open = q !== '' || !closed.has(group.id);
          return (
            <section key={group.id}>
              <button
                type="button"
                className="group"
                aria-expanded={open}
                onClick={() => {
                  const next = new Set(closed);
                  if (!next.delete(group.id)) next.add(group.id);
                  setClosed(next);
                }}
              >
                {group.names[lang]}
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
                <div
                  className="cells"
                  lang={lang}
                  style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                >
                  {parts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      title={p.names[lang]}
                      aria-label={p.names[lang]}
                      aria-pressed={placing === p.id}
                      data-part={p.id}
                      onPointerDown={(e) => {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                        if (e.button === 0) useEditor.setState({ placing: p.id, tool: 'select', selection: [] });
                      }}
                      onMouseDown={(e) => e.preventDefault()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ')
                          useEditor.setState({ placing: p.id, tool: 'select', selection: [] });
                      }}
                      onDragStart={(e) => e.preventDefault()}
                    >
                      <PartSymbol part={p} />
                      {columns < 4 && <span>{columns === 2 ? p.names[lang] : shortName(p, lang)}</span>}
                    </button>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <Panel />
    </aside>
  );
};
