import { modulesOf } from '../../circuit/logic.ts';
import { sheetOfId } from '../../circuit/sheet.ts';
import type { Circuit } from '../../circuit/types.ts';
import { Icon } from '../common/Icon.tsx';
import { useEditor } from '../state/editor.ts';
import { useLogic } from '../state/logic.ts';
import { bringBack, type OutsideWindow, showOutside, useOutside } from '../state/outside.ts';
import { type T, useT } from '../state/text.ts';

/** What a window shows: "Program A1", "Sheet 2" */
export const outsideName = (w: OutsideWindow, circuit: Circuit, module: string, t: T): string => {
  if (w.kind === 'program') {
    const modules = modulesOf(circuit).filter((p) => p.program?.blocks.length);
    return t('programOf', (modules.find((p) => p.id === module) ?? modules[0])?.name ?? '');
  }
  if (w.kind === 'grafcet') return t('grafcet');
  if (w.kind === 'diagram') return t('diagram');
  if (w.kind === 'values') return t('liveValues');
  const sheet = sheetOfId(circuit, w.page);
  return sheet.name || t('sheetNumber', sheet.number);
};

/** Over the sheet: which parts stand in windows of their own. A click shows the window, the sign brings the part back */
export const OutsideRow = () => {
  const t = useT();
  const open = useOutside((s) => s.open);
  const circuit = useEditor((s) => s.circuit);
  const module = useLogic((s) => s.shown);
  if (open.length === 0) return null;
  return (
    <section className="outside-row" aria-label={t('windowsOut')}>
      <span>{t('windowsOut')}</span>
      {open.map((w) => {
        const name = outsideName(w, circuit, module, t);
        return (
          <span key={w.id} className="outside-chip">
            <button type="button" title={t('windowShow')} onClick={() => showOutside(w.id)}>
              {name}
            </button>
            <button
              type="button"
              aria-label={`${t('windowBack')}: ${name}`}
              title={t('windowBackHow')}
              onClick={() => bringBack(w.id)}
            >
              <Icon name="windowBack" size={16} />
            </button>
          </span>
        );
      })}
    </section>
  );
};
