import { type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { setPrefs, usePrefs } from '../state/prefs.ts';
import { startPlacing } from './placing.ts';

/** Pixels the mouse moves before a click becomes dragging */
const SLACK = 5;

export interface Sorting {
  readonly onPress: (part: string, e: ReactPointerEvent) => void;
  /** The favourite that is being moved */
  readonly held: string | null;
}

/** The list with "part" at the place of "target": before it on the way to the beginning, behind it on the way to the end */
export const moved = (ids: readonly string[], part: string, target: string): readonly string[] => {
  const [from, to] = [ids.indexOf(part), ids.indexOf(target)];
  if (from < 0 || to < 0 || from === to) return ids;
  const rest = ids.filter((id) => id !== part);
  return [...rest.slice(0, to), part, ...rest.slice(to)];
};

/**
 * Favourites are put in order by dragging them inside their box. Dragged out of it, a part goes to the sheet;
 * a click takes it for the sheet too
 */
export const useSorting = (box: RefObject<HTMLElement | null>, onTake: () => void): Sorting => {
  const [held, setHeld] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const onPress = (part: string, e: ReactPointerEvent): void => {
    stop.current?.();
    const before = usePrefs.getState().favourites;
    // pneumatics and electrics stand apart in the list: a part stays among its own kind
    const kind = e.currentTarget.parentElement;
    let isMoving = false;
    const [x, y] = [e.clientX, e.clientY];
    const end = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      stop.current = null;
      setHeld(null);
    };
    const cancel = (): void => {
      end();
      setPrefs({ favourites: before });
    };
    const take = (): void => {
      cancel();
      startPlacing(part);
      onTake();
    };
    const move = (m: PointerEvent): void => {
      if (!isMoving && Math.hypot(m.clientX - x, m.clientY - y) < SLACK) return;
      const r = box.current?.getBoundingClientRect();
      if (!r || m.clientX < r.left || m.clientX > r.right || m.clientY < r.top || m.clientY > r.bottom) return take();
      if (!isMoving) setHeld(part);
      isMoving = true;
      const under = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>('[data-part]');
      const target = under?.parentElement === kind ? under?.dataset.part : undefined;
      if (!target || target === part) return;
      const { favourites } = usePrefs.getState();
      const next = moved(favourites, part, target);
      if (next !== favourites) setPrefs({ favourites: [...next] });
    };
    const up = (): void => (isMoving ? end() : take());
    const key = (k: KeyboardEvent): void => {
      if (k.key !== 'Escape') return;
      k.stopPropagation();
      k.preventDefault();
      cancel();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    stop.current = end;
  };
  return { onPress, held };
};
