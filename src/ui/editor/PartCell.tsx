import { shortName } from '../../catalog/index.ts';
import type { PartDef } from '../../catalog/types.ts';
import { Icon } from '../common/Icon.tsx';
import { PartSymbol } from '../common/PartSymbol.tsx';
import { useEditor } from '../state/editor.ts';
import { setPrefs, usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';
import { startPlacing } from './placing.ts';
import type { Sorting } from './useSorting.ts';

export const toggleFavourite = (id: string): void => {
  const { favourites } = usePrefs.getState();
  setPrefs({ favourites: favourites.includes(id) ? favourites.filter((f) => f !== id) : [...favourites, id] });
};

/** Button with the symbol of a part: in the library and among the favourites above the sheet */
export const PartButton = ({
  part,
  text,
  sorting,
}: {
  readonly part: PartDef;
  /** Name under the symbol */
  readonly text?: string | undefined;
  /** For a favourite: dragged inside its row it changes the order, a part of the library always goes to the sheet */
  readonly sorting?: Sorting;
}) => {
  const lang = useLang();
  const isPlacing = useEditor((s) => s.placing === part.id);
  return (
    <button
      type="button"
      title={part.names[lang]}
      aria-label={part.names[lang]}
      aria-pressed={isPlacing}
      data-part={part.id}
      className={sorting?.held === part.id ? 'held' : undefined}
      onPointerDown={(e) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        if (e.button !== 0) return;
        if (sorting) sorting.onPress(part.id, e);
        else startPlacing(part.id);
      }}
      onMouseDown={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') startPlacing(part.id);
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      <PartSymbol part={part} />
      {text && <span>{text}</span>}
    </button>
  );
};

/** The star on a cell of the library that keeps something among the favourites */
export const Star = ({ id, name }: { readonly id: string; readonly name: string }) => {
  const t = useT();
  const isFavourite = usePrefs((s) => s.favourites.includes(id));
  const label = t(isFavourite ? 'favouriteRemove' : 'favouriteAdd');
  return (
    <button
      type="button"
      className={isFavourite ? 'star on' : 'star'}
      aria-pressed={isFavourite}
      aria-label={`${label}: ${name}`}
      title={label}
      onClick={() => toggleFavourite(id)}
    >
      <Icon name="star" size={14} solid={isFavourite} />
    </button>
  );
};

/** A part in the library with its star */
export const PartCell = ({ part, size }: { readonly part: PartDef; readonly size: number }) => {
  const lang = useLang();
  return (
    <div className="part-cell">
      <PartButton part={part} text={size >= 4 ? undefined : size === 2 ? part.names[lang] : shortName(part, lang)} />
      <Star id={part.id} name={part.names[lang]} />
    </div>
  );
};
