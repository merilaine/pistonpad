import { memo, type SVGProps } from 'react';
import { type DrawItem, INK, type TextItem } from '../../circuit/shapes.ts';
import { FONT_FAMILIES, weightOf } from '../../circuit/textFigure.ts';

/** What only texts written by the user have */
const extraOf = (item: TextItem): SVGProps<SVGTextElement> => {
  const line = [item.underline && 'underline', item.strike && 'line-through'].filter(Boolean).join(' ');
  return {
    ...(item.font ? { fontFamily: FONT_FAMILIES[item.font] } : {}),
    ...(item.italic ? { fontStyle: 'italic' } : {}),
    ...(line ? { textDecoration: line } : {}),
    ...(item.angle ? { transform: `rotate(${item.angle} ${item.x} ${item.y})` } : {}),
  };
};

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
                fontWeight={weightOf(item.font, item.bold)}
                textAnchor={item.anchor}
                fill={paint(item.fill)}
                {...extraOf(item)}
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
