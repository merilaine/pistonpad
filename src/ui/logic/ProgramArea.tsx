import { useEffect } from 'react';
import { useLogic, useProgram } from '../state/logic.ts';
import { setPrefs } from '../state/prefs.ts';
import { LadderSheet } from './LadderSheet.tsx';
import { useLadder } from './LadderSwitch.tsx';
import { ProgramSheet } from './ProgramSheet.tsx';

/** The page of a program: as the ladder diagram it came from, or as blocks. New blocks go into the blocks */
export const ProgramArea = () => {
  const ladder = useLadder(useProgram());
  const isPlacing = useLogic((s) => s.placing !== null);
  useEffect(() => {
    if (ladder && isPlacing) setPrefs({ ladder: false });
  }, [ladder, isPlacing]);
  return ladder ? <LadderSheet ladder={ladder} /> : <ProgramSheet />;
};
