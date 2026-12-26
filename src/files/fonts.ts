import condensed from '../assets/fonts/condensed-400.ttf?url';
import condensedBold from '../assets/fonts/condensed-700.ttf?url';
import hand from '../assets/fonts/hand-400.ttf?url';
import handBold from '../assets/fonts/hand-700.ttf?url';
import mono from '../assets/fonts/mono-400.ttf?url';
import monoBold from '../assets/fonts/mono-700.ttf?url';
import onest from '../assets/fonts/onest-400.ttf?url';
import onestBold from '../assets/fonts/onest-600.ttf?url';
import serif from '../assets/fonts/serif-400.ttf?url';
import serifBold from '../assets/fonts/serif-700.ttf?url';
import type { Circuit, TextFont } from '../circuit/types.ts';

/** Files with the letters: ordinary and bold. They go into PDF, SVG and PNG, only those that are used */
export const FONT_FILES: Readonly<Record<TextFont, readonly [regular: string, bold: string]>> = {
  onest: [onest, onestBold],
  condensed: [condensed, condensedBold],
  serif: [serif, serifBold],
  mono: [mono, monoBold],
  hand: [hand, handBold],
};

/** Onest is always needed: names of parts and the title block are written with it */
export const fontsOf = (circuit: Circuit): readonly TextFont[] => [
  ...new Set<TextFont>(['onest', ...circuit.figures.flatMap((f) => (f.style?.font ? [f.style.font] : []))]),
];
