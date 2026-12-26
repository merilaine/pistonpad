import { fixed } from './make.ts';
import type { Medium, PartDef } from './types.ts';

/** A line that goes on somewhere else, also on another sheet: two of them with the same name are one line */
const continuation = (medium: Medium, group: string, prefix: string): PartDef =>
  fixed({
    id: `${prefix}.line-continuation`,
    group,
    code: 'L#',
    names: { en: 'Line goes on elsewhere', ru: 'Продолжение линии', et: 'Joone jätk' },
    short: 'Продол­жение линии',
    d: 'M-18 0H-9M-9 -5H4L10 0L4 5H-9z',
    ports: [['1', '', -18, 0, 'l', medium]],
    box: [-18, -5, 10, 5],
  });

/** A stroke across a wire: beside it stand the colour and the cross-section of the wire it lies on */
const wireMark = fixed({
  id: 'el.wire-mark',
  group: 'el.supply',
  code: '',
  names: {
    en: 'Mark of a wire: colour and cross-section',
    ru: 'Метка провода: цвет и сечение',
    et: 'Juhtme märgis: värv ja ristlõige',
  },
  short: 'Метка провода',
  d: 'M-3.5 -3.5L3.5 3.5',
  ports: [],
  box: [-3.5, -3.5, 3.5, 3.5],
});

export const WIRE_MARK = wireMark.id;
export const isWireMark = (type: string): boolean => type === WIRE_MARK;

export const linkParts: readonly PartDef[] = [
  wireMark,
  continuation('air', 'air.supply-and-preparation', 'air'),
  continuation('oil', 'oil.supply', 'oil'),
  continuation('electric', 'el.supply', 'el'),
];

export const isContinuation = (type: string): boolean => type.endsWith('.line-continuation');
