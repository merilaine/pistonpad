import type { Translated } from '../i18n/lang.ts';
import { INK } from './shapes.ts';

/** A colour that is offered by its name */
export interface NamedColour {
  readonly value: string;
  readonly names: Translated;
}

/** For lines and letters */
export const LINE_COLOURS: readonly NamedColour[] = [
  { value: INK, names: { en: 'Black', ru: 'Чёрный', et: 'Must' } },
  { value: '#6B7A82', names: { en: 'Grey', ru: 'Серый', et: 'Hall' } },
  { value: '#1259C3', names: { en: 'Blue', ru: 'Синий', et: 'Sinine' } },
  { value: '#0F6E4F', names: { en: 'Green', ru: 'Зелёный', et: 'Roheline' } },
  { value: '#C62828', names: { en: 'Red', ru: 'Красный', et: 'Punane' } },
  { value: '#D9730D', names: { en: 'Orange', ru: 'Оранжевый', et: 'Oranž' } },
  { value: '#7B3FB8', names: { en: 'Violet', ru: 'Фиолетовый', et: 'Lilla' } },
];

/** For areas behind the drawing: pale, so that the lines stay clear */
export const FILL_COLOURS: readonly NamedColour[] = [
  { value: '#E9EEF0', names: { en: 'Grey', ru: 'Серый', et: 'Hall' } },
  { value: '#FFF3B0', names: { en: 'Yellow', ru: 'Жёлтый', et: 'Kollane' } },
  { value: '#DCE8FB', names: { en: 'Blue', ru: 'Голубой', et: 'Sinine' } },
  { value: '#DDF1E4', names: { en: 'Green', ru: 'Зелёный', et: 'Roheline' } },
  { value: '#FBE0DC', names: { en: 'Pink', ru: 'Розовый', et: 'Roosa' } },
  { value: '#FFFFFF', names: { en: 'White', ru: 'Белый', et: 'Valge' } },
];

/** A running circuit: current is orange, pressure blue. Red is kept for a wire that gets too hot */
export const RUNNING = {
  current: '#D96F00',
  /** Under voltage, but nothing flows */
  live: '#EDA85C',
  /** Inside of a coil that pulls */
  coil: '#FBDDB5',
  hot: '#C4221C',
} as const;
