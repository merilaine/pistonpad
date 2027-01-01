import { useEffect, useRef } from 'react';
import { Icon } from '../common/Icon.tsx';
import { useT } from '../state/text.ts';
import { type Cut, insideCut, MOST_ZOOM, sideOf } from './cut.ts';

/** The field in its own points, twice as fine on the screen */
const WIDE = 568;
const HIGH = 260;
const CIRCLE = 224;
const FINE = 2;
const STEP = 8;

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

/** The chosen picture under a circle: it is moved by hand and made larger with the slider or the wheel */
export const PictureCut = ({
  image,
  cut,
  onChange,
}: {
  readonly image: ImageBitmap;
  readonly cut: Cut;
  readonly onChange: (cut: Cut) => void;
}) => {
  const t = useT();
  const field = useRef<HTMLCanvasElement>(null);
  const change = (next: Partial<Cut>): void => onChange(insideCut(image, { ...cut, ...next }));
  /** Where the hand took the picture */
  const held = useRef<{ readonly x: number; readonly y: number; readonly cut: Cut } | null>(null);
  const move = (from: Cut, dx: number, dy: number): void => {
    const scale = sideOf(image, from.zoom) / CIRCLE;
    change({ x: from.x - dx * scale, y: from.y - dy * scale });
  };

  useEffect(() => {
    const paper = field.current?.getContext('2d');
    if (!paper) return;
    const scale = CIRCLE / sideOf(image, cut.zoom);
    paper.setTransform(FINE, 0, 0, FINE, 0, 0);
    paper.imageSmoothingQuality = 'high';
    paper.fillStyle = '#fff';
    paper.fillRect(0, 0, WIDE, HIGH);
    const { width, height } = image;
    paper.drawImage(image, WIDE / 2 - cut.x * scale, HIGH / 2 - cut.y * scale, width * scale, height * scale);
    // everything that stays outside is pale
    paper.beginPath();
    paper.rect(0, 0, WIDE, HIGH);
    paper.arc(WIDE / 2, HIGH / 2, CIRCLE / 2, 0, 2 * Math.PI);
    paper.fillStyle = 'rgb(241 246 247 / 0.78)';
    paper.fill('evenodd');
    paper.beginPath();
    paper.arc(WIDE / 2, HIGH / 2, CIRCLE / 2, 0, 2 * Math.PI);
    paper.strokeStyle = '#8fa3ad';
    paper.stroke();
  }, [image, cut]);

  // React listens to the wheel without the right to stop the page from scrolling
  const turn = useRef<(e: WheelEvent) => void>(undefined);
  turn.current = (e) => {
    e.preventDefault();
    change({ zoom: cut.zoom * Math.exp(-e.deltaY / 600) });
  };
  useEffect(() => {
    const canvas = field.current;
    const wheel = (e: WheelEvent): void => turn.current?.(e);
    canvas?.addEventListener('wheel', wheel, { passive: false });
    return () => canvas?.removeEventListener('wheel', wheel);
  }, []);

  return (
    <div className="picture-cut">
      <canvas
        ref={field}
        width={WIDE * FINE}
        height={HIGH * FINE}
        tabIndex={0}
        aria-label={t('movePicture')}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          held.current = { x: e.clientX, y: e.clientY, cut };
        }}
        onPointerMove={(e) => {
          const from = held.current;
          if (!from) return;
          const points = WIDE / e.currentTarget.clientWidth;
          move({ ...from.cut, zoom: cut.zoom }, (e.clientX - from.x) * points, (e.clientY - from.y) * points);
        }}
        onLostPointerCapture={() => {
          held.current = null;
        }}
        onKeyDown={(e) => {
          const arrow = ARROWS[e.key];
          if (!arrow) return;
          e.preventDefault();
          move(cut, ...arrow);
        }}
      />
      <div className="picture-zoom">
        <button type="button" aria-label={t('zoomOut')} onClick={() => change({ zoom: cut.zoom / 1.2 })}>
          <Icon name="minus" size={20} />
        </button>
        <input
          type="range"
          aria-label={t('pictureZoom')}
          min={0}
          max={100}
          step={1}
          value={Math.round((Math.log(cut.zoom) / Math.log(MOST_ZOOM)) * 100)}
          onChange={(e) => change({ zoom: MOST_ZOOM ** (Number(e.target.value) / 100) })}
        />
        <button type="button" aria-label={t('zoomIn')} onClick={() => change({ zoom: cut.zoom * 1.2 })}>
          <Icon name="plus" size={20} />
        </button>
      </div>
      <small>{t('movePicture')}</small>
    </div>
  );
};
