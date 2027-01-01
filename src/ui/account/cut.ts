/* Which square of a chosen picture goes into the circle of an account */

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The middle of the square in points of the picture. With zoom 1 the square is as large as the picture allows */
export interface Cut {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export const MOST_ZOOM = 5;

export const sideOf = (size: Size, zoom: number): number => Math.min(size.width, size.height) / zoom;

const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/** The same cut, but never past the edge of the picture */
export const insideCut = (size: Size, cut: Cut): Cut => {
  const zoom = within(cut.zoom, 1, MOST_ZOOM);
  const half = sideOf(size, zoom) / 2;
  return { zoom, x: within(cut.x, half, size.width - half), y: within(cut.y, half, size.height - half) };
};

export const middleCut = (size: Size): Cut => ({ x: size.width / 2, y: size.height / 2, zoom: 1 });

const SIDE = 128;

/** The square as a small picture, as large as the circles of the program need it */
export const cutPicture = (image: ImageBitmap, cut: Cut): string => {
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const paper = canvas.getContext('2d');
  if (!paper) throw new Error('canvas');
  paper.fillStyle = '#fff';
  paper.fillRect(0, 0, SIDE, SIDE);
  paper.imageSmoothingQuality = 'high';
  const side = sideOf(image, cut.zoom);
  paper.drawImage(image, cut.x - side / 2, cut.y - side / 2, side, side, 0, 0, SIDE, SIDE);
  const webp = canvas.toDataURL('image/webp', 0.86);
  // a browser that cannot write WebP gives PNG, which is several times larger
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.86);
};
