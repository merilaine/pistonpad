import { shortName } from '../../catalog/index.ts';
import type { PartDef } from '../../catalog/types.ts';
import { Icon } from '../common/Icon.tsx';
import { PartSymbol } from '../common/PartSymbol.tsx';
import { useEditor } from '../state/editor.ts';
import { setPrefs, usePrefs } from '../state/prefs.ts';
import { useLang, useT } from '../state/text.ts';

/** The next click on the sheet puts this part there. Dragging it to the sheet does the same */
const startPlacing = (part: string): void =>
  useEditor.setState({ placing: part, placingFor: null, placingName: null, tool: 'select', selection: [] });

export const toggleFavourite = (id: string): void => {
  const { favourites } = usePrefs.getState();
  setPrefs({ favourites: favourites.includes(id) ? favourites.filter((f) => f !== id) : [...favourites, id] });
};

/** Button with the symbol of a part: in the library and among the favourites above the sheet */
export const PartButton = ({
  part,
  text,
  onStart,
}: {
  readonly part: PartDef;
  /** Name under the symbol */
  readonly text?: string | undefined;
  readonly onStart?: (() => void) | undefined;
}) => {
  const lang = useLang();
  const isPlacing = useEditor((s) => s.placing === part.id);
  const start = (): void => {
    startPlacing(part.id);
    onStart?.();
  };
  return (
    <button
      type="button"
      title={part.names[lang]}
      aria-label={part.names[lang]}
      aria-pressed={isPlacing}
      data-part={part.id}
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
      <PartSymbol part={part} />
      {text && <span>{text}</span>}
    </button>
  );
};

/** A part in the library with the star that keeps it among the favourites */
export const PartCell = ({ part, size }: { readonly part: PartDef; readonly size: number }) => {
  const t = useT();
  const lang = useLang();
  const isFavourite = usePrefs((s) => s.favourites.includes(part.id));
  const label = t(isFavourite ? 'favouriteRemove' : 'favouriteAdd');
  return (
    <div className="part-cell">
      <PartButton part={part} text={size >= 4 ? undefined : size === 2 ? part.names[lang] : shortName(part, lang)} />
      <button
        type="button"
        className={isFavourite ? 'star on' : 'star'}
        aria-pressed={isFavourite}
        aria-label={`${label}: ${part.names[lang]}`}
        title={label}
        onClick={() => toggleFavourite(part.id)}
      >
        <Icon name="star" size={14} solid={isFavourite} />
      </button>
    </div>
  );
};
