import { findPart } from '../catalog/index.ts';
import { type Lang, translate } from '../i18n/index.ts';
import { valveOf } from './parts.ts';
import type { PlacedPart } from './types.ts';

/** Full name of a part. A valve set up by hand is called by its ports and positions: 5/2, 5/3… */
export const partTitle = (part: PlacedPart, lang: Lang): string => {
  const spec = valveOf(part);
  if (spec && (part.valve || part.type.includes('-n-way-')))
    return translate(lang, 'valveTitle', `${spec.ports}/${spec.cells.length}`);
  return findPart(part.type)?.names[lang] ?? part.type;
};
