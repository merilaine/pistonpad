import type { Problem } from '../../simulation/problems.ts';
import type { useT } from './text.ts';

/** What is wrong in the circuit, in the language of the program */
export const problemText = (p: Problem, t: ReturnType<typeof useT>): string =>
  /^(wireThin|notSelective|module(Input|Output|Unused))$/.test(p.kind)
    ? t(p.kind, ...p.names)
    : t(p.kind, p.names.join(', '));
