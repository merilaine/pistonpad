import type { BlockDef } from '../../catalog/blocks.ts';
import { INK } from '../../circuit/shapes.ts';

/** Small picture of a block in the library */
export const BlockIcon = ({ def }: { readonly def: BlockDef }) => (
  <svg viewBox="0 0 50 36" fill="none" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
    <path d={def.thumb.d} />
    <text
      x="25"
      y={def.thumb.y}
      textAnchor="middle"
      fontSize={def.thumb.size}
      fontWeight="600"
      fill={INK}
      stroke="none"
    >
      {def.thumb.mark}
    </text>
  </svg>
);
