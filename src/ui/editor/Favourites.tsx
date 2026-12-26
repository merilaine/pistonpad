import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { findPart, shortName } from '../../catalog/index.ts';
import type { Domain, PartDef } from '../../catalog/types.ts';
import { Icon } from '../common/Icon.tsx';
import { useEditor } from '../state/editor.ts';
import { usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';
import { PartButton } from './PartCell.tsx';

const PREFIX: Readonly<Record<Domain, string>> = { pneumatic: 'air.', hydraulic: 'oil.', electric: 'el.' };

/** Favourite parts that can be used in the open circuit */
export const useFavourites = (): readonly PartDef[] => {
  const domain = useEditor((s) => s.circuit.domain);
  const ids = usePrefs((s) => s.favourites);
  return useMemo(
    () =>
      ids.flatMap((id) => findPart(id) ?? []).filter((p) => p.id.startsWith('el.') || p.id.startsWith(PREFIX[domain])),
    [ids, domain],
  );
};

/** Pixels one favourite takes above the sheet, with its gap */
const CELL = 68;
const MORE = 52;

/** Favourite parts between the tools and "Simulation". Those that have no room are under the last button */
export const Favourites = () => {
  const t = useT();
  const lang = useLang();
  const all = useFavourites();
  const list = useId();
  const box = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const fits = all.length * CELL <= width ? all.length : Math.max(0, Math.floor((width - MORE) / CELL));
  const rest = all.length - fits;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a row of buttons, not a form
    <div ref={box} className="favourites" role="group" aria-label={t('favourites')}>
      {all.length === 0 && width > 210 && (
        <p>
          <Icon name="star" size={18} />
          {t('favouritesEmpty')}
        </p>
      )}
      {all.slice(0, fits).map((p) => (
        <PartButton key={p.id} part={p} />
      ))}
      {rest > 0 && width >= MORE && (
        <>
          <button
            type="button"
            className="more"
            popoverTarget={list}
            title={t('favourites')}
            aria-label={`${t('favourites')}: ${all.length}`}
          >
            <Icon name="star" size={18} solid />
            {fits > 0 ? `+${rest}` : rest}
          </button>
          <div ref={popup} id={list} popover="auto" className="favourites-list">
            <div className="cells">
              {all.slice(fits).map((p) => (
                <PartButton
                  key={p.id}
                  part={p}
                  text={shortName(p, lang)}
                  onStart={() => popup.current?.hidePopover()}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
