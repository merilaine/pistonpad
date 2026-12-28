import type { Domain } from '../catalog/types.ts';
import type { Circuit } from '../circuit/types.ts';
import type { Translated } from '../i18n/lang.ts';
import { ELECTRIC_TASKS } from './electricTasks.ts';
import { ELECTRO_OIL_TASKS, OIL_TASKS } from './hydraulicTasks.ts';
import { PLC_TASKS } from './plcTasks.ts';
import { AIR_TASKS, ELECTRO_AIR_TASKS } from './pneumaticTasks.ts';

/** A circuit to build, and what it must do. The program tries it out by itself */
export interface Task {
  readonly id: string;
  /** Sheet it begins with */
  readonly domain: Domain;
  readonly title: Translated;
  readonly text: Translated;
  readonly goals: readonly Translated[];
  /** One answer for every goal */
  readonly check: (circuit: Circuit) => readonly boolean[];
}

export interface Topic {
  readonly id: 'plc' | Domain;
  readonly name: Translated;
  /** Parts of the topic. The only one has no name */
  readonly parts: readonly { readonly name?: Translated; readonly tasks: readonly Task[] }[];
}

/** Tasks by topics, from easy to hard inside each of them */
export const TOPICS: readonly Topic[] = [
  { id: 'plc', name: { en: 'PLC', ru: 'PLC', et: 'PLC' }, parts: [{ tasks: PLC_TASKS }] },
  {
    id: 'pneumatic',
    name: { en: 'Pneumatics', ru: 'Пневматика', et: 'Pneumaatika' },
    parts: [
      { name: { en: 'Only air', ru: 'Только воздух', et: 'Ainult õhk' }, tasks: AIR_TASKS },
      {
        name: { en: 'Electropneumatics', ru: 'Электропневматика', et: 'Elektropneumaatika' },
        tasks: ELECTRO_AIR_TASKS,
      },
    ],
  },
  {
    id: 'hydraulic',
    name: { en: 'Hydraulics', ru: 'Гидравлика', et: 'Hüdraulika' },
    parts: [
      { name: { en: 'Only oil', ru: 'Только масло', et: 'Ainult õli' }, tasks: OIL_TASKS },
      {
        name: { en: 'Electrohydraulics', ru: 'Электрогидравлика', et: 'Elektrohüdraulika' },
        tasks: ELECTRO_OIL_TASKS,
      },
    ],
  },
  { id: 'electric', name: { en: 'Electrics', ru: 'Электрика', et: 'Elekter' }, parts: [{ tasks: ELECTRIC_TASKS }] },
];

export const TASKS: readonly Task[] = TOPICS.flatMap((t) => t.parts.flatMap((p) => p.tasks));
