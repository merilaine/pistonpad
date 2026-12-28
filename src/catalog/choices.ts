import type { Translated } from '../i18n/lang.ts';
import type { FieldId } from './types.ts';

/** Values that come only in certain steps: they are chosen from a list and not typed */
export interface FieldChoice {
  readonly value: number;
  /** Without a name the value itself is shown */
  readonly names?: Translated;
  /** Shown beside the name */
  readonly colour?: string;
}

const same = (text: string): Translated => ({ en: text, ru: text, et: text });
const steps = (...values: number[]): FieldChoice[] => values.map((value) => ({ value }));

export const CHOICES: Readonly<Partial<Record<FieldId, readonly FieldChoice[]>>> = {
  /** Rated currents of IEC 60898 */
  breakerA: steps(1, 2, 4, 6, 10, 13, 16, 20, 25, 32, 40, 50, 63),
  /** The number is the upper limit of the instantaneous trip, times the rated current */
  curve: [
    { value: 3, names: { en: 'A, 2–3 × In', ru: 'A, 2–3 × In', et: 'A, 2–3 × In' } },
    { value: 5, names: { en: 'B, 3–5 × In', ru: 'B, 3–5 × In', et: 'B, 3–5 × In' } },
    { value: 10, names: { en: 'C, 5–10 × In', ru: 'C, 5–10 × In', et: 'C, 5–10 × In' } },
    { value: 14, names: { en: 'K, 8–14 × In', ru: 'K, 8–14 × In', et: 'K, 8–14 × In' } },
    { value: 20, names: { en: 'D, 10–20 × In', ru: 'D, 10–20 × In', et: 'D, 10–20 × In' } },
  ],
  leakMA: steps(10, 30, 100, 300, 500),
  /** Light of a lamp while the simulation runs. The drawing stays black and white */
  lampColour: [
    { value: 0, colour: '#FFFBE8', names: { en: 'White', ru: 'Белый', et: 'Valge' } },
    { value: 1, colour: '#FFD21F', names: { en: 'Yellow', ru: 'Жёлтый', et: 'Kollane' } },
    { value: 2, colour: '#F0392B', names: { en: 'Red', ru: 'Красный', et: 'Punane' } },
    { value: 3, colour: '#22B45A', names: { en: 'Green', ru: 'Зелёный', et: 'Roheline' } },
    { value: 4, colour: '#2F7BF0', names: { en: 'Blue', ru: 'Синий', et: 'Sinine' } },
    { value: 5, colour: '#FF8A1C', names: { en: 'Orange', ru: 'Оранжевый', et: 'Oranž' } },
  ],
  /** Movement of the rod that operates a limit switch */
  actsOn: [
    { value: 0, names: { en: 'Both ways', ru: 'В обе стороны', et: 'Mõlemas suunas' } },
    { value: 1, names: { en: 'Extending only', ru: 'Только при выдвижении', et: 'Ainult väljasõidul' } },
    { value: 2, names: { en: 'Retracting only', ru: 'Только при возврате', et: 'Ainult tagasisõidul' } },
  ],
  /** Residual current device that waits, so that the one below it opens first */
  leakDelay: [
    { value: 0, names: { en: 'At once', ru: 'Сразу', et: 'Kohe' } },
    { value: 1, names: { en: 'S, selective', ru: 'S, селективное', et: 'S, selektiivne' } },
  ],
  /** Side of the N terminals: it depends on the maker */
  neutralSide: [
    { value: 0, names: { en: 'Right', ru: 'Справа', et: 'Paremal' } },
    { value: 1, names: { en: 'Left', ru: 'Слева', et: 'Vasakul' } },
  ],
  coilV: [
    { value: 0, names: { en: 'Control voltage', ru: 'Как питание схемы', et: 'Juhtpinge' } },
    { value: 24, names: same('24 V') },
    { value: 230, names: same('230 V AC') },
    { value: 400, names: same('400 V AC') },
  ],
  syncRpm: steps(3000, 1500, 1000, 750),
  wave: [
    { value: 0, names: { en: 'Sine', ru: 'Синус', et: 'Siinus' } },
    { value: 1, names: { en: 'Square', ru: 'Прямоугольник', et: 'Nelinurk' } },
    { value: 2, names: { en: 'Triangle', ru: 'Треугольник', et: 'Kolmnurk' } },
  ],
};

/** A, B, C, K or D */
export const curveLetter = (curve: number): string =>
  curve <= 3 ? 'A' : curve <= 5 ? 'B' : curve <= 10 ? 'C' : curve <= 14 ? 'K' : 'D';
