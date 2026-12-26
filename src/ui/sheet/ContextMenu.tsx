import { valveOf } from '../../circuit/parts.ts';
import type { Point } from '../../geometry.ts';
import { type MenuItem, MenuList } from '../common/MenuList.tsx';
import {
  copySelection,
  duplicateSelection,
  groupSelection,
  mirrorSelection,
  pasteClip,
  removeSelection,
  selectAll,
  setDialog,
  ungroupSelection,
  useEditor,
} from '../state/editor.ts';
import { useT } from '../state/text.ts';
import { turnSelection } from '../state/texts.ts';
import { useInside } from './useInside.ts';

export type ContextTarget = 'part' | 'line' | 'figure' | 'sheet';

/** Commands under the right mouse button */
export const ContextMenu = ({
  x,
  y,
  at,
  on,
  onClose,
  onWrite,
}: {
  readonly x: number;
  readonly y: number;
  /** Place on the sheet where the button was pressed: copies are pasted there */
  readonly at: Point;
  readonly on: ContextTarget;
  readonly onClose: () => void;
  readonly onWrite: (figure: string) => void;
}) => {
  const t = useT();
  const place = useInside(x, y);
  const selection = useEditor((s) => s.selection);
  const canPaste = useEditor((s) => s.clip !== null);
  const circuit = useEditor((s) => s.circuit);
  const [id = ''] = selection;
  const single = selection.length === 1;
  const part = circuit.parts.find((p) => p.id === id);
  const figure = circuit.figures.find((f) => f.id === id);

  const paste: MenuItem = { key: 'paste', hotkey: 'Ctrl+V', run: () => pasteClip(at), off: !canPaste };
  const remove: MenuItem = { key: 'delete', hotkey: 'Delete', run: removeSelection, line: true };
  const copies: readonly MenuItem[] = [
    { key: 'copy', hotkey: 'Ctrl+C', run: copySelection, line: single && on !== 'line' },
    paste,
    { key: 'duplicate', hotkey: 'Ctrl+D', run: duplicateSelection },
  ];
  const items: Readonly<Record<ContextTarget, readonly MenuItem[]>> = {
    part: [
      ...(single && part
        ? ([
            { key: 'rename', run: () => useEditor.setState({ renaming: id }) },
            {
              key: 'partSettings',
              run: () => (valveOf(part) ? useEditor.setState({ valveOf: id }) : setDialog('part')),
            },
          ] as const)
        : []),
      ...copies,
      { key: 'rotate', hotkey: 'R', run: turnSelection, line: true },
      { key: 'mirror', hotkey: 'F', run: mirrorSelection },
      ...(single
        ? []
        : ([
            { key: 'group', hotkey: 'Ctrl+G', run: groupSelection, line: true },
            { key: 'ungroup', hotkey: 'Ctrl+Shift+G', run: ungroupSelection },
          ] as const)),
      { key: 'saveOwn', run: () => setDialog('own'), line: single },
      remove,
    ],
    figure: [
      ...(figure?.kind === 'text' ? ([{ key: 'fieldText', run: () => onWrite(id) }] as const) : []),
      ...copies,
      ...(figure?.kind === 'text' ? ([{ key: 'rotate', hotkey: 'R', run: turnSelection, line: true }] as const) : []),
      remove,
    ],
    line: [{ ...remove, line: false }],
    sheet: [
      paste,
      { key: 'selectAll', hotkey: 'Ctrl+A', run: selectAll },
      { key: 'titleBlock', run: () => setDialog('stamp'), line: true },
      { key: 'settings', run: () => setDialog('settings') },
    ],
  };
  return (
    <div ref={place} className="context">
      <MenuList label={t('menuEdit')} items={items[on]} onDone={onClose} />
    </div>
  );
};
