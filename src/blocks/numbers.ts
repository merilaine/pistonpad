import { EN, number, pin, referred, tr } from './kit.ts';
import type { ParamDef, ParamId, PinDef } from './settings.ts';

/* Inputs and settings of the blocks that work with numbers. 0…10 V at a terminal is 0…1000 in the program */

/* Blocks that work with numbers. 0…10 V at a terminal is 0…1000 in the program */

export const numberPin = (id: string, label: string, names: PinDef['names']): PinDef => ({
  ...pin(id, label, names),
  isNumber: true,
});
export const AX = numberPin('Ax', '', tr('Ax: value', 'Ax: значение', 'Ax: väärtus'));
export const AX_WORD: PinDef = { ...AX, label: 'Ax' };
export const NUMBER_IN = [numberPin('1', '', tr('Value', 'Значение', 'Väärtus'))];
export const EN_WORD: PinDef = { ...EN, label: 'En' };
export const limits = (id: ParamId, usual: number, names: PinDef['names']): ParamDef =>
  number(id, usual, -20_000, 20_000, names);
/** Value = Ax × A + B */
export const GAIN: ParamDef = { ...number('A', 1, -10, 10, tr('Gain, A', 'Усиление, A', 'Võimendus, A')), digits: 2 };
export const OFFSET = number('B', 0, -10_000, 10_000, tr('Offset, B', 'Смещение, B', 'Nihe, B'));
export const SCALE = [GAIN, OFFSET];
export const operand = (id: ParamId, usual: number): ParamDef =>
  referred(number(id, usual, -32_768, 32_767, tr(id, id, id)));
export const same = (s: string) => tr(s, s, s);
export const ADDRESS = number('address', 0, 0, 847, tr('Address in VM', 'Адрес в памяти VM', 'Aadress mälus VM'));
