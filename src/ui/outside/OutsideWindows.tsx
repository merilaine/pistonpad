import { type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { coloursOf } from '../common/colours.ts';
import { Guard } from '../common/Guard.tsx';
import { RunningChart } from '../grafcet/Chart.tsx';
import { RunningProgram } from '../logic/RunningProgram.tsx';
import { DiagramPanel } from '../simulation/DiagramPanel.tsx';
import { RunPanel } from '../simulation/RunPanel.tsx';
import { say, useEditor } from '../state/editor.ts';
import { useLogic } from '../state/logic.ts';
import { bringBack, type OutsideWindow, useOutside } from '../state/outside.ts';
import { isRunning, startRun, useRun } from '../state/run.ts';
import { useT } from '../state/text.ts';
import { OutsideButton, OutsideId } from './OutsideButton.tsx';
import { outsideName } from './OutsideRow.tsx';
import { OutsideSheet } from './OutsideSheet.tsx';

const isTyping = (e: KeyboardEvent): boolean => {
  const target = e.target as HTMLInputElement;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && !/^(checkbox|radio|range)$/.test(target.type);
};

/** The keys 1…9, pause, step and stop work in every window: the main one hears them too */
const passKey = (e: KeyboardEvent): void => {
  const isStart = e.key === 'Enter' && (e.ctrlKey || e.metaKey);
  // a circuit that does not run could be changed by a key without being seen. The space bar moves the sheet right here
  if (!isStart && (!isRunning() || isTyping(e) || e.ctrlKey || e.metaKey || e.code === 'Space')) return;
  const { key, code, ctrlKey, metaKey, altKey, shiftKey, repeat } = e;
  const copy = new KeyboardEvent(e.type, {
    ...{ key, code, ctrlKey, metaKey, altKey, shiftKey, repeat },
    bubbles: true,
    cancelable: true,
  });
  if (!document.body.dispatchEvent(copy)) e.preventDefault();
};

/** Instead of a part that is only there while the circuit works */
const Stopped = () => {
  const t = useT();
  return (
    <>
      <div className="outside-top">
        <OutsideButton kind="program" />
      </div>
      <div className="outside-stopped">
        <p>{t('windowStopped')}</p>
        <button type="button" className="run" onClick={startRun}>
          {t('simulation')}
        </button>
      </div>
    </>
  );
};

const partOf = (own: OutsideWindow): ReactNode => {
  if (own.kind === 'program') return <RunningProgram />;
  if (own.kind === 'grafcet') return <RunningChart />;
  if (own.kind === 'diagram') return <DiagramPanel />;
  if (own.kind === 'values') return <RunPanel />;
  return <OutsideSheet own={own} />;
};

const One = ({ own }: { readonly own: OutsideWindow }) => {
  const t = useT();
  const circuit = useEditor((s) => s.circuit);
  const module = useLogic((s) => s.shown);
  const running = useRun((s) => s.simulation !== null);
  const name = outsideName(own, circuit, module, t);
  useEffect(() => {
    own.window.document.title = `${name} – PistonPad`;
  }, [own, name]);
  useEffect(() => {
    const { window: win } = own;
    win.addEventListener('keydown', passKey);
    win.addEventListener('keyup', passKey);
    return () => {
      win.removeEventListener('keydown', passKey);
      win.removeEventListener('keyup', passKey);
    };
  }, [own]);
  return createPortal(
    <div className="own-window" style={coloursOf(circuit.domain)}>
      <OutsideId value={own.id}>{running || own.kind === 'diagram' ? partOf(own) : <Stopped />}</OutsideId>
    </div>,
    own.body,
  );
};

/** All parts that stand in windows of their own */
export const OutsideWindows = () =>
  useOutside((s) => s.open).map((w) => (
    <Guard
      key={w.id}
      onError={() => {
        bringBack(w.id);
        say('windowBroken');
      }}
    >
      <One own={w} />
    </Guard>
  ));
