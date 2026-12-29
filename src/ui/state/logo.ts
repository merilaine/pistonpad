import { create } from 'zustand';
import { download } from '../../files/download.ts';
import type { LogoProblem, LogoReport } from '../../files/logo.ts';
import type { LogoSaved } from '../../files/logoSave.ts';
import { unpack } from '../../files/pack.ts';
import { programModule, setDialog, useEditor } from './editor.ts';

/** The last program that was opened from LOGO!Soft Comfort: what came over, or why it could not be opened */
interface LogoState {
  readonly name: string;
  readonly report: LogoReport | null;
  readonly problem: LogoProblem | null;
  /** The file that is about to be saved. Nothing in "saved": there is no program, or the file cannot be read */
  readonly saving: { readonly name: string; readonly saved: LogoSaved | undefined } | null;
}

export const useLogo = create<LogoState>(() => ({ name: '', report: null, problem: null, saving: null }));

/** "Pump.lsc" → "Pump PistonPad.lsc": the first file is never written over. A new drawing is always a block diagram */
const nameFor = (name: string, isNew: boolean): string => {
  const [, plain, end] = /^(.*?)(?: PistonPad)?(\.\w+)?$/s.exec(name) ?? [];
  return `${plain || 'PistonPad'}${plain ? ' PistonPad' : ''}${isNew ? '.lsc' : (end ?? '.lsc')}`;
};

/** Makes a file for LOGO!Soft Comfort out of the program, and shows what will be in it */
export const saveLogo = async (): Promise<void> => {
  const { circuit } = useEditor.getState();
  const all = circuit.parts.flatMap((p) => (p.program && p.program.blocks.length > 0 ? [p.program] : []));
  const program = programModule()?.program ?? all.find((p) => p.origin !== undefined) ?? all[0];
  let saved: LogoSaved | undefined;
  if (program && program.blocks.length > 0) {
    const [{ writeLogo }, { default: parts }] = await Promise.all([
      import('../../files/logoSave.ts'),
      import('../../files/logoParts.json'),
    ]);
    try {
      const { origin } = program;
      saved = writeLogo(origin && (await unpack(origin.data)), program, await unpack(parts.data));
    } catch (error) {
      console.error(error);
    }
  }
  const name = nameFor(program?.origin?.name ?? circuit.name, saved?.isNew ?? true);
  useLogo.setState({ saving: { name, saved } });
  setDialog('logoSave');
};

export const downloadLogo = (bytes: Uint8Array, name: string): void =>
  download(bytes as Uint8Array<ArrayBuffer>, name, 'application/octet-stream');
