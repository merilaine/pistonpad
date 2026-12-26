import { useRef } from 'react';

/** Edge between two parts of the window that is dragged with the mouse. Arrow keys move it too, a double click resets it */
export const SizeEdge = ({
  label,
  axis,
  value,
  min,
  max,
  valueAt,
  step,
  onChange,
  onReset,
}: {
  readonly label: string;
  readonly axis: 'x' | 'y';
  readonly value: number;
  readonly min: number;
  readonly max: number;
  /** Size that puts the edge under the mouse. The edge itself is given to measure from it */
  readonly valueAt: (e: { readonly clientX: number; readonly clientY: number }, edge: HTMLElement) => number;
  /** What the key ArrowRight or ArrowDown adds */
  readonly step: number;
  readonly onChange: (value: number) => void;
  readonly onReset: () => void;
}) => {
  const dragged = useRef(false);
  const put = (v: number): void => onChange(Math.round(Math.min(max, Math.max(min, v))));
  return (
    // biome-ignore lint/a11y/useSemanticElements: a rule cannot be dragged, this separator can
    <div
      className={`edge ${axis}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      title={label}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragged.current = true;
      }}
      onPointerMove={(e) => {
        if (dragged.current) put(valueAt(e, e.currentTarget));
      }}
      onPointerUp={() => {
        dragged.current = false;
      }}
      onPointerCancel={() => {
        dragged.current = false;
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const [less, more] = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
        if (e.key !== less && e.key !== more) return;
        e.preventDefault();
        e.stopPropagation();
        put(value + (e.key === more ? step : -step));
      }}
    />
  );
};
