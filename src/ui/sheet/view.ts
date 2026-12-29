import { useCallback, useEffect, useRef, useState } from 'react';
import type { Box, Point } from '../../geometry.ts';
import { currentSheet, MAX_ZOOM, MIN_ZOOM, REAL_SCALE, setView, useEditor, type View } from '../state/editor.ts';

/* Moving and zooming the sheet: the same while drawing and while the simulation runs */

/** The view the program chose itself: until the user moves or zooms the sheet, it stays fitted when its window changes */
let fittedView: View | null = null;

/** So many times higher than wide */
const STRIP = 3;
const clampZoom = (scale: number): number =>
  Math.min(MAX_ZOOM * REAL_SCALE, Math.max(MIN_ZOOM * REAL_SCALE * 0.15, scale));

export const zoomBy = (factor: number, centre?: Point): void => {
  const { view } = useEditor.getState();
  const svg = document.querySelector<SVGSVGElement>('.sheet');
  const c = centre ?? { x: (svg?.clientWidth ?? 800) / 2, y: (svg?.clientHeight ?? 600) / 2 };
  const scale = clampZoom(view.scale * factor);
  const k = scale / view.scale;
  setView({ scale, x: c.x - (c.x - view.x) * k, y: c.y - (c.y - view.y) * k });
};

/** Moves the sheet when a place is outside the window or at its very edge */
export const bringIntoView = (box: Box): void => {
  const svg = document.querySelector<SVGSVGElement>('.sheet');
  if (!svg) return;
  const { view } = useEditor.getState();
  const { clientWidth: w, clientHeight: h } = svg;
  const [x0, x1] = [view.x + box.x0 * view.scale, view.x + box.x1 * view.scale];
  const [y0, y1] = [view.y + box.y0 * view.scale, view.y + box.y1 * view.scale];
  const edge = 16;
  if (x0 >= edge && y0 >= edge && x1 <= w - edge && y1 <= h - edge) return;
  setView({ ...view, x: view.x + w / 2 - (x0 + x1) / 2, y: view.y + h / 2 - (y0 + y1) / 2 });
};

/** One notch of a mouse wheel is about 15 %, with Ctrl and without it. Fingers on a trackpad send many small steps */
const wheelZoom = (e: WheelEvent): number => {
  // Firefox counts lines instead of pixels
  const pixels = e.deltaMode === 0 ? e.deltaY : e.deltaY * 33;
  const isPinch = e.ctrlKey && Math.abs(pixels) < 40;
  return Math.min(1.16, Math.max(1 / 1.16, Math.exp(-pixels * (isPinch ? 0.01 : 0.0015))));
};

/** Fits the sheet when asked, listens to the wheel, the trackpad and the space bar */
export const useSheetView = () => {
  const svg = useRef<SVGSVGElement>(null);
  const fit = useEditor((s) => s.fit);
  const space = useRef(false);
  const [panning, setPanning] = useState(false);

  // ---- size of the window -------------------------------------------------
  const fitted = useRef(-1);
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const run = (): void => {
      const isStillFitted = useEditor.getState().view === fittedView;
      if ((fitted.current === fit && !isStillFitted) || element.clientWidth < 50) return;
      fitted.current = fit;
      const sheet = currentSheet();
      const pad = element.clientWidth < 700 ? 10 : 28;
      const [wide, high] = [
        (element.clientWidth - 2 * pad) / sheet.widthMm,
        (element.clientHeight - 2 * pad) / sheet.heightMm,
      ];
      // a strip of many metres fills the width and is seen from its beginning
      const isStrip = sheet.heightMm > STRIP * sheet.widthMm;
      const scale = clampZoom(isStrip ? Math.min(wide, 2.4) : Math.min(wide, high));
      setView({
        scale,
        x: (element.clientWidth - sheet.widthMm * scale) / 2 - sheet.x * scale,
        y: isStrip ? pad : (element.clientHeight - sheet.heightMm * scale) / 2,
      });
      fittedView = useEditor.getState().view;
    };
    run();
    const observer = new ResizeObserver(run);
    observer.observe(element);
    return () => observer.disconnect();
  }, [fit]);

  /** Place of the mouse in millimetres of the sheet */
  const toSheet = useCallback((clientX: number, clientY: number): Point => {
    const r = svg.current?.getBoundingClientRect();
    const v = useEditor.getState().view;
    return { x: (clientX - (r?.left ?? 0) - v.x) / v.scale, y: (clientY - (r?.top ?? 0) - v.y) / v.scale };
  }, []);

  /** The same, but nothing when the mouse is outside the sheet window */
  const pointOver = useCallback(
    (clientX: number, clientY: number): Point | null => {
      const r = svg.current?.getBoundingClientRect();
      if (!r || clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
      return toSheet(clientX, clientY);
    },
    [toSheet],
  );

  // ---- wheel, trackpad, space bar -----------------------------------------
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      const r = element.getBoundingClientRect();
      const v = useEditor.getState().view;
      // two fingers on a trackpad move the sheet, a mouse wheel or a pinch zooms
      const trackpad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40);
      if (trackpad) setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
      else zoomBy(wheelZoom(e), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    const key = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement;
      if (e.code !== 'Space' || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName)) return;
      e.preventDefault();
      space.current = e.type === 'keydown';
      setPanning(space.current);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    return () => {
      element.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
    };
  }, []);

  return { svg, toSheet, pointOver, space, panning, setPanning };
};
