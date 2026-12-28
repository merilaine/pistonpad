import { useEffect, useMemo, useRef, useState } from 'react';
import { partTitle } from '../../circuit/title.ts';
import { pressOf } from '../../simulation/press.ts';
import { type Button, buttonsOf } from '../../study/bench.ts';
import { useEditor } from '../state/editor.ts';
import { setPrefs, usePrefs } from '../state/prefs.ts';
import { useRun } from '../state/run.ts';
import { useLang, useT } from '../state/text.ts';

const keyOf = (b: Button): string => `${b.part.id}/${b.side}`;

/** All buttons of the circuit in one place, from every sheet. They are held down, or go in and out with a click */
export const ButtonsPanel = () => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const mode = usePrefs((s) => s.buttonsMode);
  const simulation = useRun((s) => s.simulation);
  // a frame of the simulation shows what is pressed on the sheet too
  useRun((s) => s.frame);
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const letGo = useRef(new Map<string, () => void>());
  const buttons = useMemo(() => buttonsOf(circuit), [circuit]);

  const down = (b: Button): void => {
    const what = pressOf(b.part, b.side === 'right' ? 1 : b.side === 'left' ? -1 : 0);
    if (!simulation || !what) return;
    const { side, others } = what;
    if (mode === 'press' || what.stays || simulation.isLatched(b.part.id, side))
      return simulation.toggle(b.part.id, side, others);
    const key = keyOf(b);
    simulation.press(b.part.id, side, true);
    setHeld((h) => new Set([...h, key]));
    letGo.current.set(key, () => {
      simulation.press(b.part.id, side, false);
      setHeld((h) => new Set([...h].filter((k) => k !== key)));
    });
  };
  const up = (b: Button): void => {
    letGo.current.get(keyOf(b))?.();
    letGo.current.delete(keyOf(b));
  };

  // the keys 1…9 press the first nine
  const act = useRef({ down, up, buttons });
  act.current = { down, up, buttons };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement;
      const isTyping = target instanceof HTMLInputElement && !/^(checkbox|radio|range)$/.test(target.type);
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      if (!digit || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping) return;
      const b = act.current.buttons[Number(digit) - 1];
      if (b) act.current[e.type === 'keydown' ? 'down' : 'up'](b);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, []);

  if (buttons.length === 0) return null;
  return (
    <section className="buttons" aria-label={t('buttonsPanel')}>
      <p className="buttons-title">
        <b>{t('buttonsTitle')}</b>
        <span>{t('buttonsHow')}</span>
      </p>
      <div className="buttons-list">
        {buttons.map((b, i) => {
          const isPair = buttons.some((o) => o !== b && o.part.id === b.part.id);
          const side = isPair ? (b.side === 'left' ? '← ' : '→ ') : '';
          const isOn = held.has(keyOf(b)) || simulation?.isLatched(b.part.id, b.side) === true;
          return (
            <button
              key={keyOf(b)}
              type="button"
              aria-pressed={isOn}
              title={`${b.part.name} ${partTitle(b.part, lang)}`}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                down(b);
              }}
              onPointerUp={() => up(b)}
              onPointerCancel={() => up(b)}
              onKeyDown={(e) => {
                if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
                e.preventDefault();
                e.stopPropagation();
                down(b);
              }}
              onKeyUp={() => up(b)}
              onBlur={() => up(b)}
              onContextMenu={(e) => e.preventDefault()}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <circle cx="10" cy="10" r="8.4" />
                <circle cx="10" cy="10" r="4.6" fill={isOn ? 'currentColor' : 'none'} />
              </svg>
              {side}
              {b.part.name || partTitle(b.part, lang)}
              {i < 9 && <kbd>{i + 1}</kbd>}
            </button>
          );
        })}
      </div>
      <div className="buttons-mode">
        <span>{t('buttonsClick')}</span>
        {/* biome-ignore lint/a11y/useSemanticElements: two buttons that choose how a click works */}
        <div className="switch" role="group" aria-label={t('buttonsMode')}>
          {(['hold', 'press'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              title={t(m === 'hold' ? 'buttonsHoldText' : 'buttonsPressText')}
              onClick={() => setPrefs({ buttonsMode: m })}
            >
              {t(m === 'hold' ? 'buttonsHold' : 'buttonsPress')}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
