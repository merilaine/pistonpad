import { BLOCK_TYPES, type BlockType, blockDef, type LogoFields } from '../blocks/index.ts';
import { tr } from '../blocks/kit.ts';
import type { Translated } from '../i18n/lang.ts';

/*
 * Which block of LOGO!Soft Comfort is which block here: it stands under "logo" in the file of every block. The names of
 * the classes and of their fields were found by looking into saved programs. The table of classes and inputs was
 * compared with two free projects under the MIT licence: ivan73/logo-lsc-toolkit and SmailG/plc-programming.
 */

export interface LogoClass extends Omit<LogoFields, 'name' | 'also'> {
  readonly type: BlockType;
}

export const LOGO_CLASSES: Readonly<Record<string, LogoClass>> = Object.fromEntries(
  BLOCK_TYPES.flatMap((type) => {
    const { logo } = blockDef(type);
    return logo ? [logo.name, ...(logo.also ?? [])].map((name) => [name, { ...logo, type }] as const) : [];
  }),
);

/** Blocks that PistonPad does not count, with a name for people */
export const FOREIGN_NAMES: Readonly<Record<string, Translated>> = {
  DataLogBlock: tr('Data log', 'Журнал данных', 'Andmelogi'),
};
