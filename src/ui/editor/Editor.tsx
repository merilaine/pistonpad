import type { CSSProperties } from 'react';
import { StorageWarning } from '../common/Notice.tsx';
import { SizeEdge } from '../common/SizeEdge.tsx';
import { Chart, RunningChart } from '../grafcet/Chart.tsx';
import { StepPanel } from '../grafcet/StepPanel.tsx';
import { BlockLibrary, FavouriteBlocks } from '../logic/BlockLibrary.tsx';
import { ProgramArea } from '../logic/ProgramArea.tsx';
import { RunningProgram } from '../logic/RunningProgram.tsx';
import { OutsideRow } from '../outside/OutsideRow.tsx';
import { OutsideWindows } from '../outside/OutsideWindows.tsx';
import { Sheet } from '../sheet/Sheet.tsx';
import { ButtonsPanel } from '../simulation/ButtonsPanel.tsx';
import { DiagramPanel } from '../simulation/DiagramPanel.tsx';
import { MainSheet } from '../simulation/RunningSheet.tsx';
import { RunPanel } from '../simulation/RunPanel.tsx';
import { GRAFCET_PAGE, programModule, useEditor } from '../state/editor.ts';
import { type OutsideKind, useOutside } from '../state/outside.ts';
import { LIBRARY_LEAST, LIBRARY_MOST, LIBRARY_WIDTH, setPrefs, usePrefs } from '../state/prefs.ts';
import { useRun } from '../state/run.ts';
import { useT } from '../state/text.ts';
import { StudyBar } from '../study/StudyBar.tsx';
import { ValveWindow } from '../windows/ValveWindow.tsx';
import { BottomBar } from './BottomBar.tsx';
import { Favourites } from './Favourites.tsx';
import { Header } from './Header.tsx';
import { Library } from './Library.tsx';
import { Toolbar } from './Toolbar.tsx';

/** The main screen: header, tools, sheet and library. While the simulation runs the sheet and the side change */
export const Editor = () => {
  const editing = useEditor((s) => s.editing);
  const library = usePrefs((s) => s.library);
  const diagram = usePrefs((s) => s.diagram);
  const side = usePrefs((s) => s.librarySide);
  const favourites = usePrefs((s) => s.favouritesRow);
  const buttons = usePrefs((s) => s.buttonsPanel);
  const width = usePrefs((s) => s.libraryWidth);
  const chart = useEditor((s) => s.page === GRAFCET_PAGE && s.circuit.grafcet !== undefined);
  const program = useEditor((s) => programModule(s) !== undefined);
  const open = useOutside((s) => s.open);
  const out = (kind: OutsideKind): boolean => open.some((w) => w.kind === kind);
  const t = useT();
  const running = useRun((s) => s.simulation !== null);
  return (
    <div className="editor">
      <Header />
      <Toolbar />
      {editing && !running && !chart && favourites && (program ? <FavouriteBlocks /> : <Favourites />)}
      <StudyBar />
      <div
        className={side === 'left' ? 'work turned' : 'work'}
        style={width ? ({ '--library': `${width}px` } as CSSProperties) : undefined}
      >
        <main>
          <StorageWarning />
          <OutsideRow />
          {running ? (
            <div className="run-area">
              {!out('grafcet') && <RunningChart />}
              {!out('program') && <RunningProgram />}
              <MainSheet />
            </div>
          ) : chart ? (
            <Chart />
          ) : program ? (
            <ProgramArea />
          ) : (
            <Sheet />
          )}
          {diagram && !out('diagram') && <DiagramPanel />}
          {running && buttons && <ButtonsPanel />}
          <BottomBar />
        </main>
        {(running ? !out('values') : editing && (library || chart || program)) && (
          <SizeEdge
            label={t('dragLibrary')}
            axis="x"
            value={width ?? LIBRARY_WIDTH}
            min={LIBRARY_LEAST}
            max={Math.min(LIBRARY_MOST, Math.round(window.innerWidth / 2))}
            step={side === 'left' ? 20 : -20}
            valueAt={({ clientX }, edge) => {
              const box = edge.nextElementSibling?.getBoundingClientRect();
              return box ? (side === 'left' ? clientX - box.left : box.right - clientX) : LIBRARY_WIDTH;
            }}
            onChange={(libraryWidth) => setPrefs({ libraryWidth })}
            onReset={() => setPrefs({ libraryWidth: undefined })}
          />
        )}
        {running
          ? !out('values') && <RunPanel />
          : editing && (chart ? <StepPanel /> : program ? <BlockLibrary /> : library && <Library />)}
      </div>
      <ValveWindow />
      <OutsideWindows />
    </div>
  );
};
