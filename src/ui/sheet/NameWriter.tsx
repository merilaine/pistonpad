import { isContinuation } from '../../catalog/links.ts';
import { renameArrow } from '../../circuit/continue.ts';
import { NAME_MM, namePlace, textScale } from '../../circuit/labels.ts';
import type { PlacedPart } from '../../circuit/types.ts';
import { change, useEditor } from '../state/editor.ts';
import { useT } from '../state/text.ts';

/** Field that stands in place of the name while it is being changed */
export const NameWriter = ({ part }: { readonly part: PlacedPart }) => {
  const t = useT();
  const view = useEditor((s) => s.view);
  const circuit = useEditor((s) => s.circuit);
  const at = namePlace(circuit, part);
  const size = NAME_MM * textScale(circuit, part);
  return (
    <input
      // biome-ignore lint/a11y/noAutofocus: the user has just asked to write the name
      autoFocus
      className="writer name-writer"
      aria-label={t('name')}
      defaultValue={part.name}
      maxLength={60}
      style={{
        left: view.x + at.x * view.scale,
        top: view.y + (at.y - size * 0.94) * view.scale,
        fontSize: Math.max(13, size * view.scale),
        transform: at.anchor === 'end' ? 'translateX(-100%)' : undefined,
      }}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') e.currentTarget.value = part.name;
        if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
      }}
      onBlur={(e) => {
        const name = e.currentTarget.value.trim();
        useEditor.setState({ renaming: null });
        if (name === part.name) return;
        change((s) => {
          if (isContinuation(part.type)) return renameArrow(s, part.id, name);
          const p = s.parts.find((q) => q.id === part.id);
          if (p) p.name = name;
        });
      }}
    />
  );
};
