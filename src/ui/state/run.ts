import { create } from 'zustand';
import type { Recording, Track } from '../../circuit/diagram.ts';
import { type DiagramDrawing, drawDiagram } from '../../circuit/diagram.ts';
import { sheetAt } from '../../circuit/sheet.ts';
import { partTitle } from '../../circuit/title.ts';
import { findProblems, type Problem } from '../../simulation/problems.ts';
import { motionOf, Recorder, SAMPLE_S, signatureOf, stepsOf } from '../../simulation/record.ts';
import { Simulation } from '../../simulation/simulation.ts';
import type { Frame } from '../../simulation/types.ts';
import { isEmpty, programModule, requestFit, say, showSheet, useEditor } from './editor.ts';
import { useLogic } from './logic.ts';
import { bringBackKind, everyPicture } from './outside.ts';
import { setPrefs, usePrefs } from './prefs.ts';

/* The simulation on the screen: start, stop, pause, speed and the clock that moves it */

export const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 5] as const;
/** A browser that was busy must not make the circuit jump */
const LONGEST_FRAME_S = 0.05;
/** Below these flows nothing is seen to move: litres per second, amperes */
const QUIET_AIR = 0.004;
const QUIET_CURRENT = 0.0005;

interface RunState {
  readonly simulation: Simulation | null;
  readonly frame: Frame | null;
  /** How far the dashes of every line have run, millimetres */
  readonly dashes: ReadonlyMap<string, number>;
  readonly paused: boolean;
  readonly speed: number;
  readonly problems: readonly Problem[];
  /** One step of the circuit is running: it stops by itself at the next change */
  readonly stepping: boolean;
  /** What the parts did since the last start. It stays after "Stop" */
  readonly recording: Recording | null;
  /** Tracks the user has switched off or on by hand, by id of the part. The rest follows the kind of the track */
  readonly hiddenTracks: ReadonlyMap<string, boolean>;
}

const IDLE = {
  simulation: null,
  frame: null,
  dashes: new Map<string, number>(),
  paused: false,
  stepping: false,
  problems: [],
};

export const useRun = create<RunState>()(() => ({ ...IDLE, speed: 1, recording: null, hiddenTracks: new Map() }));

/** Cylinders, motors, coils and limit switches are shown at first. Without a cylinder everything is */
export const isTrackShown = (track: Track, all: readonly Track[], hidden: ReadonlyMap<string, boolean>): boolean => {
  const own = hidden.get(track.id);
  if (own !== undefined) return !own;
  return !all.some((t) => t.kind === 'path') || track.kind !== 'switch' || !/^(K|S)\d/.test(track.name);
};
export const shownTracks = (r: Recording, hidden: ReadonlyMap<string, boolean>): Track[] =>
  r.tracks.filter((t) => isTrackShown(t, r.tracks, hidden));

const set = useRun.setState;
const get = useRun.getState;

export const isRunning = (): boolean => get().simulation !== null;

let stopClock = (): void => undefined;
let last = 0;

const isWire = new Map<string, boolean>();

/** Dashes run faster when more air flows, a current always runs at the same pace */
const dashSpeed = (line: string, flow: number): number => {
  if (isWire.get(line)) return Math.abs(flow) < QUIET_CURRENT ? 0 : Math.sign(flow) * 22;
  return Math.abs(flow) < QUIET_AIR ? 0 : Math.sign(flow) * Math.min(90, 14 + 110 * Math.sqrt(Math.abs(flow)));
};

/**
 * Alternating current goes there and back 50 times a second, nobody can see that. On the sheet it is slower,
 * and L1, L2 and L3 swing one after another as they really do.
 */
const SWINGS_HZ = 0.9;
const swingOf = (flow: number): number =>
  Math.abs(flow) < QUIET_CURRENT ? 0 : 1 + Math.min(2.4, 0.9 * Math.log10(1 + 100 * Math.abs(flow)));

let recorder: Recorder | null = null;
/** The diagram is drawn anew ten times a second, that is enough for the eye */
const DIAGRAM_MS = 100;
let drawnAt = 0;
const publish = (now: number): void => {
  if (!recorder || now - drawnAt < DIAGRAM_MS) return;
  drawnAt = now;
  set({ recording: recorder.recording });
};

/** After a change the contacts and valves come to their new places, then the step is over */
const SETTLES_S = 0.09;
/** A circuit that does not move for so long waits for a button */
const WAITS_S = 1.5;
let step: { readonly signature: string; changedS?: number; motion: string; movedS: number } | null = null;

/** true when the step that was started with "Step" is over */
const isStepOver = (simulation: Simulation, states: ReturnType<Simulation['states']>): boolean => {
  if (!step) return false;
  const now = simulation.timeS;
  if (step.changedS === undefined && signatureOf(useEditor.getState().circuit.parts, states) !== step.signature)
    step.changedS = now;
  if (step.changedS !== undefined) return now - step.changedS >= SETTLES_S;
  const motion = motionOf(states);
  if (motion !== step.motion) {
    step.motion = motion;
    step.movedS = now;
  }
  if (now - step.movedS < WAITS_S) return false;
  say('nothingMoves');
  return true;
};

const run = (simulation: Simulation, seconds: number): void => {
  for (let left = seconds; left > 1e-9; left -= SAMPLE_S) {
    simulation.advance(Math.min(left, SAMPLE_S));
    const states = simulation.states();
    recorder?.add(simulation.timeS, states);
    if (!isStepOver(simulation, states)) continue;
    step = null;
    set({ paused: true, stepping: false });
    return;
  }
};

const tick = (now: number): void => {
  const { simulation, paused, speed, dashes } = get();
  if (!simulation) return;
  const passed = Math.min(LONGEST_FRAME_S, (now - last) / 1000) * speed;
  last = now;
  if (!paused) {
    run(simulation, passed);
    const frame = simulation.frame();
    const next = new Map<string, number>();
    for (const [id, line] of frame.lines)
      next.set(
        id,
        line.phase === undefined
          ? (dashes.get(id) ?? 0) + dashSpeed(id, line.flow) * passed
          : swingOf(line.flow) * Math.cos(2 * Math.PI * SWINGS_HZ * frame.time + line.phase),
      );
    set({ frame, dashes: next });
    publish(now);
    if (frame.short) {
      stopRun();
      say(frame.short === 'mains' ? 'shortMains' : 'shortCircuit');
      return;
    }
  }
};

/** Page to go back to: the program that was on the screen before the start stands beside the circuit while it runs */
let before = '';
const showCircuit = (): void => {
  const module = programModule();
  before = module ? useEditor.getState().page : '';
  if (!module) return;
  useLogic.setState({ shown: module.id });
  showSheet(sheetAt(useEditor.getState().circuit, module.x));
};

export const startRun = (): void => {
  const { circuit } = useEditor.getState();
  if (isEmpty(circuit)) return say('nothingToRun');
  const simulation = new Simulation(circuit);
  if (simulation.short) return say('shortCircuit');
  showCircuit();
  useLogic.setState({ picked: null });
  const { lang } = usePrefs.getState();
  isWire.clear();
  for (const l of circuit.lines) isWire.set(l.id, l.medium === 'electric');
  useEditor.setState({ selection: [], tool: 'select', placing: null, dialog: null, valveOf: null, renaming: null });
  set({
    ...IDLE,
    simulation,
    frame: simulation.frame(),
    problems: findProblems(circuit, (p) => p.name || partTitle(p, lang)),
  });
  recorder = new Recorder(circuit.parts);
  recorder.add(0, simulation.states());
  step = null;
  drawnAt = 0;
  last = performance.now();
  stopClock = everyPicture(tick);
};

export const stopRun = (): void => {
  stopClock();
  if (!isRunning()) return;
  if (before && useEditor.getState().screen === 'editor') showSheet(before);
  before = '';
  useLogic.setState({ picked: null });
  set({ ...IDLE, ...(recorder ? { recording: recorder.recording } : {}) });
  step = null;
};

export const toggleRun = (): void => (isRunning() ? stopRun() : startRun());
export const togglePause = (): void => {
  step = null;
  set((s) => ({ paused: !s.paused, stepping: false }));
};

/** Runs until something switches or a cylinder comes to its end, then pauses. It also starts the simulation */
export const runStep = (): void => {
  if (!isRunning()) startRun();
  const { simulation } = get();
  if (!simulation) return;
  const states = simulation.states();
  step = {
    signature: signatureOf(useEditor.getState().circuit.parts, states),
    motion: motionOf(states),
    movedS: simulation.timeS,
  };
  set({ paused: false, stepping: true });
};
export const setSpeed = (speed: number): void => set({ speed });

// another circuit or another screen: the old simulation is over. New values go straight into the running one
useEditor.subscribe((now, before) => {
  if (now.fileId !== before.fileId) {
    recorder = null;
    set({ recording: null, hiddenTracks: new Map() });
  }
  const { simulation } = get();
  if (!simulation) return;
  if (now.fileId !== before.fileId || now.screen !== 'editor') stopRun();
  else if (now.circuit !== before.circuit) simulation.update(now.circuit);
});

/** The diagram as it is shown under the sheet: also for the PDF */
export const diagramOf = (width: number): DiagramDrawing => {
  const { recording, hiddenTracks } = get();
  const { diagramMode: mode, lang } = usePrefs.getState();
  const r = recording ?? { tracks: [], startS: 0, endS: 0 };
  const steps = stepsOf(r);
  return drawDiagram({ ...r, tracks: shownTracks(r, hiddenTracks) }, { mode, steps, lang, width });
};

/** Opens or closes the diagram. The sheet gets smaller or larger, so it is fitted again */
export const toggleDiagram = (): void => {
  bringBackKind('diagram');
  setPrefs({ diagram: !usePrefs.getState().diagram });
  requestAnimationFrame(requestFit);
};
