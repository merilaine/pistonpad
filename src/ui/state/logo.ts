import { create } from 'zustand';
import type { LogoProblem, LogoReport } from '../../files/logo.ts';

/** The last program that was opened from LOGO!Soft Comfort: what came over, or why it could not be opened */
interface LogoState {
  readonly name: string;
  readonly report: LogoReport | null;
  readonly problem: LogoProblem | null;
}

export const useLogo = create<LogoState>(() => ({ name: '', report: null, problem: null }));
