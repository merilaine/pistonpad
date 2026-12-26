import { memo } from 'react';
import { type DrawItem, INK } from '../scheme/draw.ts';

/** Draws the shapes of a sheet on the screen */
export const Items = memo(
  ({ items, ink }: { readonly items: readonly DrawItem[]; readonly ink?: string | undefined }) => (
    <>
      {/* biome-ignore lint/suspicious/useIterableCallbackReturn: the switch covers every kind, TypeScript checks it */}
      {items.map((item, i) => {
        const paint = (c: string): string => (ink && c === INK ? ink : c);
        const key = `${item.kind}${i}`;
        switch (item.kind) {
          case 'path':
            return (
              <path
                key={key}
                d={item.d}
                fill={item.fill ? paint(item.fill) : 'none'}
                stroke={item.stroke ? paint(item.stroke) : 'none'}
                strokeWidth={item.width}
                strokeDasharray={item.dash?.join(' ')}
                transform={item.matrix ? `matrix(${item.matrix.join(' ')})` : undefined}
              />
            );
          case 'text':
            return (
              <text
                key={key}
                x={item.x}
                y={item.y}
                fontSize={item.size}
                fontWeight={item.bold ? 600 : 400}
                textAnchor={item.anchor}
                fill={paint(item.fill)}
              >
                {item.text}
              </text>
            );
          case 'image':
            return (
              <image
                key={key}
                x={item.x}
                y={item.y}
                width={item.w}
                height={item.h}
                href={item.src}
                preserveAspectRatio="none"
              />
            );
        }
      })}
    </>
  ),
);
Items.displayName = 'Items';
