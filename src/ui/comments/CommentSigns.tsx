import { useState } from 'react';
import { createPortal } from 'react-dom';
import { signPlace } from '../../circuit/comments.ts';
import type { Box } from '../../geometry.ts';
import { useT } from '../state/text.ts';

export interface Sign {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly box: Box;
}

/** A small sign beside everything that has a comment. The comment is read by pointing at it */
export const CommentSigns = ({
  signs,
  onOpen,
}: {
  readonly signs: readonly Sign[];
  /** Without it the comments are only read */
  readonly onOpen?: ((id: string) => void) | undefined;
}) => {
  const t = useT();
  const [over, setOver] = useState<{
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly on: HTMLElement;
  } | null>(null);
  const read = signs.find((s) => s.id === over?.id);
  const point = (id: string, el: Element): void => {
    const r = el.getBoundingClientRect();
    setOver({ id, x: r.right + 8, y: r.top, on: el.ownerDocument.body });
  };
  return (
    <>
      {signs.map(({ id, name, text, box }) => {
        const { x, y } = signPlace(box);
        return (
          // biome-ignore lint/a11y/useSemanticElements: a button element cannot live inside SVG
          <g
            key={id}
            className={onOpen ? 'comment-sign open' : 'comment-sign'}
            role="button"
            tabIndex={0}
            aria-label={`${t('comment')}${name ? ` ${name}` : ''}: ${text}`}
            transform={`translate(${x} ${y})`}
            onPointerEnter={(e) => point(id, e.currentTarget)}
            onPointerLeave={() => setOver(null)}
            onFocus={(e) => point(id, e.currentTarget)}
            onBlur={() => setOver(null)}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              if (!onOpen) return;
              setOver(null);
              onOpen(id);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || !onOpen) return;
              e.stopPropagation();
              onOpen(id);
            }}
          >
            <circle r="2.6" className="comment-reach" />
            <path d="M-1.8 -1.5H1.8V1H-.3L-1.2 1.9V1H-1.8z" />
            <path className="comment-lines" d="M-1 -.65H1M-1 .15H.4" />
          </g>
        );
      })}
      {over &&
        read &&
        createPortal(
          <p className="comment-tip" style={{ left: over.x, top: over.y }}>
            {read.text}
          </p>,
          over.on,
        )}
    </>
  );
};
