import { ladderOf } from '../../circuit/ladder.ts';
import type { LogicProgram } from '../../circuit/types.ts';
import { setPrefs, usePrefs } from '../state/prefs.ts';
import { useT } from '../state/text.ts';

/** Which picture of a program is shown: the ladder diagram it came from, or its blocks */
export const useLadder = (program: LogicProgram | undefined) => {
  const isWanted = usePrefs((s) => s.ladder);
  return isWanted ? ladderOf(program) : undefined;
};

/** Is only there for a program that came as a ladder diagram */
export const LadderSwitch = ({ program }: { readonly program: LogicProgram | undefined }) => {
  const t = useT();
  const isWanted = usePrefs((s) => s.ladder);
  if (!program?.ladder) return null;
  const isTrue = ladderOf(program) !== undefined;
  return (
    // biome-ignore lint/a11y/useSemanticElements: two buttons that choose a picture
    <div className="switch ladder-switch" role="group" aria-label={t('ladderView')}>
      <button
        type="button"
        aria-pressed={isWanted && isTrue}
        disabled={!isTrue}
        title={t(isTrue ? 'ladderText' : 'ladderOld')}
        onClick={() => setPrefs({ ladder: true })}
      >
        LAD
      </button>
      <button type="button" aria-pressed={!isWanted || !isTrue} onClick={() => setPrefs({ ladder: false })}>
        {t('ladderBlocks')}
      </button>
    </div>
  );
};
