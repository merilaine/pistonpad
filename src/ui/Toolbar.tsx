import type { MessageKey } from '../i18n/index.ts';
import { addPicture } from './files.ts';
import { chooseFile } from './hotkeys.ts';
import { Icon, type IconName } from './Icon.tsx';
import {
  duplicateSelection,
  mirrorSelection,
  redo,
  removeSelection,
  rotateSelection,
  say,
  setDialog,
  setTool,
  type Tool,
  undo,
  useEditor,
} from './store.ts';
import { useT } from './t.ts';

const TOOLS: readonly (readonly [Tool, IconName, MessageKey, string])[] = [
  ['select', 'select', 'toolSelect', 'V'],
  ['tube', 'tube', 'toolLine', 'L'],
  ['wire', 'wire', 'toolWire', 'W'],
  ['text', 'text', 'toolText', 'T'],
  ['rect', 'rect', 'toolRect', 'Q'],
  ['ellipse', 'ellipse', 'toolEllipse', 'O'],
];

export const Toolbar = () => {
  const t = useT();
  const tool = useEditor((s) => s.tool);
  const editing = useEditor((s) => s.editing);
  const some = useEditor((s) => s.selection.length > 0);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const button = (icon: IconName, key: MessageKey, hotkey: string, run: () => void, off: boolean) => (
    <button key={key} type="button" title={`${t(key)}${hotkey ? ` (${hotkey})` : ''}`} disabled={off} onClick={run}>
      <Icon name={icon} />
      <span>{t(key)}</span>
    </button>
  );
  return (
    <div className="toolbar" role="toolbar" aria-label={t('tools')}>
      {editing ? (
        <div className="tools">
          {TOOLS.map(([id, icon, key, hotkey]) => (
            <button
              key={id}
              type="button"
              title={`${t(key)} (${hotkey})`}
              aria-pressed={tool === id}
              onClick={() => setTool(id)}
            >
              <Icon name={icon} />
              <span>{t(key)}</span>
            </button>
          ))}
          {button('image', 'toolImage', '', () => chooseFile('image/*', (f) => f[0] && void addPicture(f[0])), false)}
          <hr />
          {button('rotate', 'rotate', 'R', rotateSelection, !some)}
          {button('mirror', 'mirror', 'F', mirrorSelection, !some)}
          {button('copy', 'duplicateShort', 'Ctrl+D', duplicateSelection, !some)}
          {button('delete', 'delete', 'Delete', removeSelection, !some)}
          <hr />
          {button('undo', 'undo', 'Ctrl+Z', undo, !canUndo)}
          {button('redo', 'redo', 'Ctrl+Y', redo, !canRedo)}
        </div>
      ) : (
        <div className="tools wide">
          <button type="button" onClick={() => setDialog('pdf')}>
            <Icon name="pdf" />
            {t('pdfTitle')}
          </button>
        </div>
      )}
      <button type="button" className="run" title="Ctrl+Enter" onClick={() => say('simulationLater')}>
        <Icon name="play" size={18} solid />
        {t('simulation')}
      </button>
    </div>
  );
};
