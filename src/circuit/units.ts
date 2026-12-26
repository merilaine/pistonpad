import type { Lang } from '../i18n/lang.ts';

/** Pressure is always kept in bar. The user chooses in which unit it is shown and typed */
export const PRESSURE_UNITS = ['bar', 'MPa', 'psi'] as const;
export type PressureUnit = (typeof PRESSURE_UNITS)[number];

const PER_BAR: Readonly<Record<PressureUnit, number>> = { bar: 1, MPa: 0.1, psi: 14.5038 };
/** Numbers after the decimal point that still mean something */
export const PRESSURE_DIGITS: Readonly<Record<PressureUnit, number>> = { bar: 2, MPa: 3, psi: 1 };
const NAMES: Readonly<Record<PressureUnit, Readonly<Record<Lang, string>>>> = {
  bar: { en: 'bar', ru: 'бар', et: 'bar' },
  MPa: { en: 'MPa', ru: 'МПа', et: 'MPa' },
  psi: { en: 'psi', ru: 'psi', et: 'psi' },
};

export const pressureName = (unit: PressureUnit, lang: Lang): string => NAMES[unit][lang];

const cut = (value: number, digits: number): number => Number(value.toFixed(digits));
export const fromBar = (bar: number, unit: PressureUnit): number => cut(bar * PER_BAR[unit], PRESSURE_DIGITS[unit]);
/** Four digits are kept, so that 87 psi are still 87 psi after opening the file again */
export const toBar = (value: number, unit: PressureUnit): number => cut(value / PER_BAR[unit], 4);
