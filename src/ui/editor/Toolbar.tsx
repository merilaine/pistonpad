import type { GrafcetStep } from '../../circuit/types.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Icon, type IconName } from '../common/Icon.tsx';
import { RunTools } from '../simulation/RunTools.tsx';
import {
  duplicateSelection,
  GRAFCET_PAGE,
  mirrorSelection,
  programModule,
  redo,
  removeSelection,
  setDialog,
  setTool,
  type Tool,
  undo,
  useEditor,
} from '../state/editor.ts';
import { addPicture } from '../state/files.ts';
import { dropStep, insertStep, shiftStep, useGrafcet } from '../state/grafcet.ts';
import { chooseFile } from '../state/hotkeys.ts';
import { useKeyNames } from '../state/keys.ts';
import { doubleChosen, removeChosen, useLogic } from '../state/logic.ts';
import { toggleRun, useRun } from '../state/run.ts';
import { useT } from '../state/text.ts';
import { turnSelection } from '../state/texts.ts';

const TOOLS: readonly (readonly [Tool, IconName, MessageKey, string])[] = [
  ['select', 'select', 'toolSelect', 'V'],
  ['tube', 'tube', 'toolLine', 'L'],
  ['wire', 'wire', 'toolWire', 'W'],
  ['mark', 'mark', 'toolMark', 'M'],
  ['link', 'link', 'toolLink', 'A'],
  ['text', 'text', 'toolText', 'T'],
  ['rect', 'rect', 'toolRect', 'Q'],
  ['ellipse', 'ellipse', 'toolEllipse', 'O'],
];

const NO_STEPS: readonly GrafcetStep[] = [];

export const Toolbar = () => {
  const t = useT();
  const keyName = useKeyNames();
  const tool = useEditor((s) => s.tool);
  const editing = useEditor((s) => s.editing);
  const some = useEditor((s) => s.selection.length > 0);
  const running = useRun((s) => s.simulation !== null);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const chart = useEditor((s) => s.page === GRAFCET_PAGE && s.circuit.grafcet !== undefined);
  const steps = useEditor((s) => s.circuit.grafcet?.steps) ?? NO_STEPS;
  const step = useGrafcet((s) => s.step);
  const at = steps.findIndex((s) => s.id === step);
  const program = useEditor((s) => programModule(s) !== undefined);
  const someBlocks = useLogic((s) => s.chosen.length > 0);
  const button = (icon: IconName, key: MessageKey, hotkey: string, run: () => void, off: boolean) => (
    <button
      key={key}
      type="button"
      title={`${t(key)}${hotkey ? ` (${keyName(hotkey)})` : ''}`}
      disabled={off}
      onClick={run}
    >
      <Icon name={icon} />
      <span>{t(key)}</span>
    </button>
  );
  return (
    <div className="toolbar" role="toolbar" aria-label={t('tools')}>
      {running ? (
        <RunTools />
      ) : editing && chart ? (
        <div className="tools">
          {button('stepAdd', 'stepAdd', '', () => insertStep(), false)}
          {button('up', 'stepUp', '', () => shiftStep(-1), at <= 0)}
          {button('downArrow', 'stepDown', '', () => shiftStep(1), at < 0 || at === steps.length - 1)}
          {button('delete', 'delete', 'Delete', dropStep, at < 0 || steps.length < 2)}
          <hr />
          {button('undo', 'undo', 'Ctrl+Z', undo, !canUndo)}
          {button('redo', 'redo', 'Ctrl+Y', redo, !canRedo)}
        </div>
      ) : editing && program ? (
        <div className="tools">
          {button('copy', 'duplicateShort', 'Ctrl+D', doubleChosen, !someBlocks)}
          {button('delete', 'delete', 'Delete', removeChosen, !someBlocks)}
          <hr />
          {button('undo', 'undo', 'Ctrl+Z', undo, !canUndo)}
          {button('redo', 'redo', 'Ctrl+Y', redo, !canRedo)}
        </div>
      ) : editing ? (
        <div className="tools">
          {TOOLS.map(([id, icon, key, hotkey]) => (
            <button
              key={id}
              type="button"
              title={`${t(key)} (${keyName(hotkey)})`}
              aria-pressed={tool === id}
              onClick={() => setTool(id)}
            >
              <Icon name={icon} />
              <span>{t(key)}</span>
            </button>
          ))}
          {button('image', 'toolImage', '', () => chooseFile('image/*', (f) => f[0] && void addPicture(f[0])), false)}
          <hr />
          {button('rotate', 'rotate', 'R', turnSelection, !some)}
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
      <button type="button" className={running ? 'run on' : 'run'} title={keyName('Ctrl+Enter')} onClick={toggleRun}>
        <Icon name={running ? 'stop' : 'play'} size={18} solid />
        {t(running ? 'stop' : 'simulation')}
      </button>
    </div>
  );
};
