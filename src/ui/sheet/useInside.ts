import { type RefObject, useLayoutEffect, useRef } from 'react';

/** Left and right side of something that should not be covered */
export type Avoid = readonly [left: number, right: number];

/**
 * Puts a small window at a place of the sheet, but never over the edge of the sheet window.
 * When there is no room under the place, it stands beside the thing it belongs to.
 */
export const useInside = (x: number, y: number, avoid?: Avoid): RefObject<HTMLDivElement | null> => {
  const box = useRef<HTMLDivElement>(null);
  const [from, to] = avoid ?? [undefined, undefined];
  useLayoutEffect(() => {
    const element = box.current;
    const stage = element?.offsetParent;
    if (!element || !stage) return;
    const right = stage.clientWidth - element.offsetWidth - 8;
    const bottom = stage.clientHeight - element.offsetHeight - 8;
    let left = x;
    if (y > bottom && from !== undefined && to !== undefined) left = to <= right ? to : from - element.offsetWidth;
    element.style.left = `${Math.max(8, Math.min(left, right))}px`;
    element.style.top = `${Math.max(8, Math.min(y, bottom))}px`;
  }, [x, y, from, to]);
  return box;
};
