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
  /** The file that is about to be saved. Nothing in "saved": the program did not come from LOGO!Soft Comfort */
  readonly saving: { readonly name: string; readonly saved: LogoSaved | undefined } | null;
}

export const useLogo = create<LogoState>(() => ({ name: '', report: null, problem: null, saving: null }));

/** "Pump.lsc" → "Pump PistonPad.lsc": the first file is never written over */
const nameFor = (name: string): string => name.replace(/( PistonPad)?(\.\w+)$/, ' PistonPad$2');

/** Puts the changed settings into the file the program came from, and shows what will be in it */
export const saveLogo = async (): Promise<void> => {
  const state = useEditor.getState();
  const program = programModule()?.program ?? state.circuit.parts.find((p) => p.program?.origin !== undefined)?.program;
  const origin = program?.origin;
  let saved: LogoSaved | undefined;
  if (program && origin) {
    const { writeLogo } = await import('../../files/logoSave.ts');
    try {
      saved = writeLogo(await unpack(origin.data), program);
    } catch (error) {
      console.error(error);
    }
  }
  useLogo.setState({ saving: { name: nameFor(origin?.name ?? ''), saved } });
  setDialog('logoSave');
};

export const downloadLogo = (bytes: Uint8Array, name: string): void =>
  download(bytes as Uint8Array<ArrayBuffer>, name, 'application/octet-stream');
