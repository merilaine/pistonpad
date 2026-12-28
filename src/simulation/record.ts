import { isCoilOfValve, isCylinder, isSensor } from '../circuit/links.ts';
import { valveOf } from '../circuit/parts.ts';
import type { PlacedPart } from '../circuit/types.ts';
import { isButton, isRelay } from './electric.ts';
import type { PartState } from './types.ts';

/*
 * What the parts did while the simulation ran: the displacement-step diagram is drawn from it.
 * A track is a line through points; between two points it is straight.
 */

/** Seconds between two samples */
export const SAMPLE_S = 0.02;
/** Older points are forgotten, so that a circuit can run for hours */
const MOST_POINTS = 6000;

export type TrackKind = 'path' | 'valve' | 'speed' | 'switch';

export interface Track {
  readonly id: string;
  readonly name: string;
  readonly kind: TrackKind;
  readonly times: readonly number[];
  /** Path: 0…1 of the stroke. Valve: 1 is the left position, 0 the right one. Speed: −1…1 of the synchronous speed. Switch: 0 or 1 */
  readonly values: readonly number[];
}

export interface Recording {
  readonly tracks: readonly Track[];
  readonly startS: number;
  readonly endS: number;
}

interface Source {
  readonly part: PlacedPart;
  readonly kind: TrackKind;
  readonly order: number;
  readonly read: (state: PartState) => number;
}

const isOn = (state: PartState): number => ((state.on ?? 0) > 0.5 ? 1 : 0);

const sourceOf = (part: PlacedPart): Source | undefined => {
  if (isCylinder(part) || part.type.includes('semi-rotary'))
    return { part, kind: 'path', order: 0, read: (s) => s.stroke ?? 0 };
  if (part.type.startsWith('el.motor-') && !part.type.includes('breaker'))
    return {
      part,
      kind: 'speed',
      order: 1,
      read: (s) => (s.value?.amount ?? 0) / (part.fields.syncRpm || 1500),
    };
  const valve = valveOf(part);
  if (valve) {
    const last = valve.cells.length - 1;
    // the left position is drawn as 1: it is the one a button or a solenoid on the left brings
    return { part, kind: 'valve', order: 2, read: (s) => 1 - (s.slide ?? last) / last };
  }
  if (!part.type.startsWith('el.')) return undefined;
  if (isCoilOfValve(part.type)) return { part, kind: 'switch', order: 3, read: isOn };
  if (isSensor(part)) return { part, kind: 'switch', order: 4, read: isOn };
  if (isButton(part.type)) return { part, kind: 'switch', order: 5, read: isOn };
  if (isRelay(part.type)) return { part, kind: 'switch', order: 6, read: isOn };
  return undefined;
};

interface Writing {
  readonly source: Source;
  times: number[];
  values: number[];
}

export class Recorder {
  readonly #tracks: readonly Writing[];
  #startS = 0;
  #endS = 0;

  constructor(parts: readonly PlacedPart[]) {
    const names = new Set<string>();
    this.#tracks = parts
      .flatMap((p) => sourceOf(p) ?? [])
      .toSorted((a, b) => a.order - b.order || a.part.name.localeCompare(b.part.name, 'en', { numeric: true }))
      .filter(({ part, order }) => {
        // one switch can be drawn as several contacts: they move together
        const key = `${order}/${part.name}`;
        if (!part.name || names.has(key)) return false;
        names.add(key);
        return true;
      })
      .map((source) => ({ source, times: [], values: [] }));
  }

  add(timeS: number, states: ReadonlyMap<string, PartState>): void {
    this.#endS = timeS;
    for (const t of this.#tracks) {
      const value = Math.round(t.source.read(states.get(t.source.part.id) ?? {}) * 500) / 500;
      const n = t.values.length;
      const [last, before] = [t.values[n - 1], t.values[n - 2]];
      if (last === value && before === value) t.times[n - 1] = timeS;
      else {
        // a switch jumps: the old value holds until this moment
        if (t.source.kind === 'switch' && last !== undefined && last !== value) {
          t.times.push(timeS);
          t.values.push(last);
        }
        t.times.push(timeS);
        t.values.push(value);
      }
      if (t.times.length > MOST_POINTS) {
        t.times.splice(0, MOST_POINTS / 4);
        t.values.splice(0, MOST_POINTS / 4);
        this.#startS = Math.max(this.#startS, t.times[0] ?? 0);
      }
    }
  }

  get recording(): Recording {
    return {
      startS: this.#startS,
      endS: this.#endS,
      tracks: this.#tracks.map(({ source, times, values }) => ({
        id: source.part.id,
        name: source.part.name,
        kind: source.kind,
        times: [...times],
        values: [...values],
      })),
    };
  }
}

/** Moments closer together than this belong to one step, seconds */
const TOGETHER_S = 0.08;

export interface Step {
  readonly fromS: number;
  readonly toS: number;
}

/** Pieces of time in which cylinders move. A new step begins when a cylinder starts or stops */
export const stepsOf = (recording: Recording): Step[] => {
  const moves: Step[] = [];
  const has = recording.tracks.some((t) => t.kind === 'path');
  for (const { kind, times, values } of recording.tracks) {
    // without a cylinder the steps are those of the valves and motors
    if (has ? kind !== 'path' : kind === 'switch') continue;
    let from: number | undefined;
    for (let i = 1; i <= values.length; i++) {
      const isMoving = i < values.length && values[i] !== values[i - 1];
      if (isMoving) from ??= times[i - 1] ?? 0;
      else if (from !== undefined) {
        moves.push({ fromS: from, toS: times[i - 1] ?? from });
        from = undefined;
      }
    }
  }
  const edges = [...new Set(moves.flatMap((m) => [m.fromS, m.toS]))].toSorted((a, b) => a - b);
  const merged: number[] = [];
  for (const e of edges) if (e - (merged.at(-1) ?? -Infinity) > TOGETHER_S) merged.push(e);
  return merged
    .slice(1)
    .map((toS, i) => ({ fromS: merged[i] ?? 0, toS }))
    .filter(({ fromS, toS }) => moves.some((m) => m.fromS < toS - TOGETHER_S / 2 && m.toS > fromS + TOGETHER_S / 2));
};

/** Everything that switches, as one text: when it is different, a step of the circuit is over */
export const signatureOf = (parts: readonly PlacedPart[], states: ReadonlyMap<string, PartState>): string =>
  parts
    .map((p) => {
      const s = states.get(p.id);
      if (!s) return '';
      if (s.lit !== undefined) return s.lit;
      if (s.stroke !== undefined) return s.stroke < 0.002 ? '0' : s.stroke > 0.998 ? '1' : '-';
      if (s.slide !== undefined) return String(Math.round(s.slide));
      return p.type.startsWith('el.') && s.on !== undefined ? String(isOn(s)) : '';
    })
    .join('');

/** Everything that moves or counts, as one text: when it stays the same, the circuit waits for the user */
export const motionOf = (states: ReadonlyMap<string, PartState>): string =>
  [...states.values()]
    .map(
      (s) =>
        `${s.stroke?.toFixed(3) ?? ''}${s.slide?.toFixed(2) ?? ''}${s.value?.unit === 's' ? s.value.amount.toFixed(2) : ''}`,
    )
    .join();
