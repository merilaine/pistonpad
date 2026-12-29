import { isModule } from '../../catalog/module.ts';
import type { Start } from '../../circuit/continue.ts';
import { valveOf } from '../../circuit/parts.ts';
import { sheetsOf } from '../../circuit/sheet.ts';
import { type MenuItem, MenuList } from '../common/MenuList.tsx';
import {
  copySelection,
  currentSheet,
  duplicateSelection,
  groupSelection,
  mirrorSelection,
  openProgram,
  pasteClip,
  removeSelection,
  selectAll,
  setDialog,
  ungroupSelection,
  useEditor,
} from '../state/editor.ts';
import { useT } from '../state/text.ts';
import { turnSelection } from '../state/texts.ts';
import { continueLine } from './continueLine.ts';
import { useInside } from './useInside.ts';

export type ContextTarget = 'part' | 'line' | 'figure' | 'sheet' | 'continue';

/** Commands under the right mouse button */
export const ContextMenu = ({
  x,
  y,
  on,
  from,
  onClose,
  onWrite,
}: {
  readonly x: number;
  readonly y: number;
  readonly on: ContextTarget;
  /** The line or port under the mouse that can go on at another sheet */
  readonly from?: Start | undefined;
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

  const further: MenuItem[] = from
    ? [
        ...sheetsOf(circuit)
          .filter((s) => s.id !== currentSheet().id)
          .map((s): MenuItem => {
            const name = s.name || t('sheetNumber', s.number);
            return { key: 'continueOn', of: name, run: () => continueLine(from, s.id) };
          }),
        { key: 'continueNew', run: () => continueLine(from) },
      ]
    : [];
  const paste: MenuItem = { key: 'paste', hotkey: 'Ctrl+V', run: pasteClip, off: !canPaste };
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
            ...(isModule(part.type) ? ([{ key: 'programShow', run: () => openProgram(id) }] as const) : []),
            {
              key: 'partSettings',
              run: () => (valveOf(part) ? useEditor.setState({ valveOf: id }) : setDialog('part')),
            },
            { key: 'commentMenu', run: () => setDialog('comment') },
          ] as const)
        : []),
      ...further,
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
    line: [...further, { ...remove, line: further.length > 0 }],
    continue: further,
    sheet: [
      ...further,
      { ...paste, line: further.length > 0 },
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
