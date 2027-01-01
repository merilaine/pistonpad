import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const [LEAST, MOST] = [0.4, 9];
const clamp = (scale: number): number => Math.min(MOST, Math.max(LEAST, scale));

/** A place of the drawing that stays under the mouse while its size changes */
interface Anchor {
  readonly x: number;
  readonly y: number;
  /** The same place as a share of the width and of the height of the drawing */
  readonly across: number;
  readonly down: number;
}

/**
 * Size of a drawing inside a window that scrolls: Ctrl and the wheel, or two fingers, make it larger where the mouse is.
 * "fitted" is its size as long as the user has not chosen one.
 */
export const useZoomPaper = (fitted: number) => {
  const [paper, setPaper] = useState<HTMLElement | null>(null);
  const [own, setOwn] = useState<number | null>(null);
  const start = useRef(fitted);
  start.current = fitted;
  const anchor = useRef<Anchor | null>(null);

  const zoomAt = useCallback(
    (k: number, x: number, y: number): void => {
      const r = paper?.querySelector('svg')?.getBoundingClientRect();
      if (!r || r.width === 0) return;
      anchor.current = { x, y, across: (x - r.left) / r.width, down: (y - r.top) / r.height };
      setOwn((before) => clamp((before ?? start.current) * k));
    },
    [paper],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the drawing has its new size
  useLayoutEffect(() => {
    const r = paper?.querySelector('svg')?.getBoundingClientRect();
    const a = anchor.current;
    anchor.current = null;
    if (!paper || !r || !a) return;
    paper.scrollLeft += r.left + a.across * r.width - a.x;
    paper.scrollTop += r.top + a.down * r.height - a.y;
  }, [own]);

  useEffect(() => {
    if (!paper) return;
    const wheel = (e: WheelEvent): void => {
      if (!e.ctrlKey && !e.metaKey) return;
      // otherwise the browser makes the whole page larger
      e.preventDefault();
      const dots = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomAt(Math.exp(-Math.max(-150, Math.min(150, dots)) * 0.0018), e.clientX, e.clientY);
    };
    paper.addEventListener('wheel', wheel, { passive: false });
    return () => paper.removeEventListener('wheel', wheel);
  }, [paper, zoomAt]);

  /** For the buttons: the middle of the window stays where it is */
  const zoom = (k: number): void => {
    const r = paper?.getBoundingClientRect();
    if (r) zoomAt(k, r.left + r.width / 2, r.top + r.height / 2);
  };
  return { scale: own ?? fitted, zoom, paper, setPaper };
};
