import { Fragment, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { findPart, shortName } from '../../catalog/index.ts';
import type { Domain, PartDef } from '../../catalog/types.ts';
import { Icon } from '../common/Icon.tsx';
import { useEditor } from '../state/editor.ts';
import { usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';
import { PartButton } from './PartCell.tsx';
import { type Sorting, useSorting } from './useSorting.ts';

const PREFIX: Readonly<Record<Domain, string>> = { pneumatic: 'air.', hydraulic: 'oil.', electric: 'el.' };
const isElectric = (part: PartDef): boolean => part.id.startsWith('el.');

/** Favourite parts that can be used in the open circuit */
export const useFavourites = (): readonly PartDef[] => {
  const domain = useEditor((s) => s.circuit.domain);
  const ids = usePrefs((s) => s.favourites);
  return useMemo(
    () => ids.flatMap((id) => findPart(id) ?? []).filter((p) => isElectric(p) || p.id.startsWith(PREFIX[domain])),
    [ids, domain],
  );
};

/** Pixels one favourite takes in the row, and the button behind the last one, with their gaps */
const CELL = 72;
const MORE = 98;

export interface FavouriteGroup {
  readonly title: string;
  readonly ids: readonly string[];
}

/** Row of favourites under the tools. Those that have no room are in a list that opens over the sheet */
export const FavouriteRow = ({
  all,
  groups,
  button,
}: {
  readonly all: readonly string[];
  readonly groups: readonly FavouriteGroup[];
  /** "named" is for the list: there is room for a name under the picture */
  readonly button: (id: string, sorting: Sorting, named: boolean) => ReactNode;
}) => {
  const t = useT();
  const list = useId();
  const row = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [isOpen, setOpen] = useState(false);
  const close = (): void => popup.current?.hidePopover();
  const inRow = useSorting(row, close);
  const inList = useSorting(popup, close);
  const isEmpty = all.length === 0;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the row comes and goes with the first and the last favourite
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, [isEmpty]);

  if (isEmpty) return null;
  const fits = all.length * CELL <= width ? all.length : Math.max(0, Math.floor((width - MORE) / CELL));
  const shown = groups.filter((g) => g.ids.length > 0);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a row of buttons, not a form
    <div className="favourites" role="group" aria-label={t('favourites')}>
      <strong>
        <Icon name="star" size={16} solid />
        <span>{t('favourites')}</span>
      </strong>
      <div ref={row} className="favourites-row">
        {all.slice(0, fits).map((id) => (
          <Fragment key={id}>{button(id, inRow, false)}</Fragment>
        ))}
        {fits < all.length && width > 0 && (
          <button type="button" className="more" popoverTarget={list} aria-expanded={isOpen}>
            {t('more', all.length - fits)}
            <Icon name="down" size={16} />
          </button>
        )}
      </div>
      <div
        ref={popup}
        id={list}
        popover="auto"
        className="favourites-list"
        onToggle={(e) => setOpen(e.newState === 'open')}
      >
        {isOpen &&
          shown.map((g) => (
            <section key={g.title} aria-label={g.title}>
              {shown.length > 1 && <h3>{g.title}</h3>}
              <div className="cells">
                {g.ids.map((id) => (
                  <Fragment key={id}>{button(id, inList, true)}</Fragment>
                ))}
              </div>
            </section>
          ))}
      </div>
    </div>
  );
};

/** Favourite parts above a sheet */
export const Favourites = () => {
  const t = useT();
  const lang = useLang();
  const all = useFavourites();
  const domain = useEditor((s) => s.circuit.domain);
  const idsOf = (parts: readonly PartDef[]): string[] => parts.map((p) => p.id);
  return (
    <FavouriteRow
      all={idsOf(all)}
      groups={[
        {
          title: t(domain === 'hydraulic' ? 'hydraulics' : 'pneumatics'),
          ids: idsOf(all.filter((p) => !isElectric(p))),
        },
        { title: t('electrics'), ids: idsOf(all.filter(isElectric)) },
      ]}
      button={(id, sorting, named) => {
        const part = all.find((p) => p.id === id);
        return part && <PartButton part={part} text={named ? shortName(part, lang) : undefined} sorting={sorting} />;
      }}
    />
  );
};
