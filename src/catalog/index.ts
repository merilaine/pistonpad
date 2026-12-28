import type { Lang } from '../i18n/lang.ts';
import { airParts } from './air.ts';
import { electricParts } from './electric.ts';
import { groups } from './groups.ts';
import { linkParts } from './links.ts';
import { moduleParts } from './module.ts';
import { oilParts } from './oil.ts';
import { powerParts } from './power.ts';
import type { PartDef } from './types.ts';

export const allParts: readonly PartDef[] = [
  ...airParts,
  ...oilParts,
  ...electricParts,
  ...powerParts,
  ...moduleParts,
  ...linkParts,
];
export { groups };

const byId = new Map(allParts.map((p) => [p.id, p]));

export const findPart = (type: string): PartDef | undefined => byId.get(type);

export const partsOfGroup = (group: string): readonly PartDef[] => allParts.filter((p) => p.group === group);

/** Name for the narrow library cell. Russian names have soft hyphens and shorter words */
export const shortName = (part: PartDef, lang: Lang): string => (lang === 'ru' ? part.short : part.names[lang]);
