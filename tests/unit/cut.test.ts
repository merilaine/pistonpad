import { expect, it } from 'vitest';
import { insideCut, MOST_ZOOM, middleCut, sideOf } from '../../src/ui/account/cut.ts';

const WIDE = { width: 400, height: 200 };

it('starts with the largest square in the middle', () => {
  const cut = middleCut(WIDE);
  expect(cut).toEqual({ x: 200, y: 100, zoom: 1 });
  expect(sideOf(WIDE, cut.zoom)).toBe(200);
});

it('never shows what lies past the edge of the picture', () => {
  expect(insideCut(WIDE, { x: -50, y: 500, zoom: 1 })).toEqual({ x: 100, y: 100, zoom: 1 });
  expect(insideCut(WIDE, { x: 390, y: 10, zoom: 2 })).toEqual({ x: 350, y: 50, zoom: 2 });
  // made smaller again at the edge: the square moves back inside
  expect(insideCut(WIDE, { x: 350, y: 50, zoom: 0.5 })).toEqual({ x: 300, y: 100, zoom: 1 });
  expect(insideCut(WIDE, { x: 200, y: 100, zoom: 99 }).zoom).toBe(MOST_ZOOM);
});
