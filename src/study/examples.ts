import type { Circuit } from '../circuit/types.ts';
import { readText } from '../files/pstn.ts';
import type { Translated } from '../i18n/lang.ts';

const FILES = import.meta.glob<string>('../../examples/*.pstn', { query: '?raw', import: 'default', eager: true });

/** From easy to hard */
const NAMES: readonly (readonly [file: string, name: Translated])[] = [
  ['two-buttons', { en: 'Two buttons and a relay', ru: 'Две кнопки и реле', et: 'Kaks nuppu ja relee' }],
  ['self-holding-relay', { en: 'Relay that holds itself', ru: 'Реле с самоподхватом', et: 'Isehoidega relee' }],
  ['to-and-fro', { en: 'To and fro', ru: 'Туда и обратно', et: 'Edasi-tagasi' }],
  [
    'two-cylinders',
    { en: 'Two cylinders, A+ B+ B− A−', ru: 'Два цилиндра, A+ B+ B− A−', et: 'Kaks silindrit, A+ B+ B− A−' },
  ],
  [
    'two-cylinders-grafcet',
    {
      en: 'Two cylinders with a GRAFCET',
      ru: 'Два цилиндра с GRAFCET',
      et: 'Kaks silindrit ja GRAFCET',
    },
  ],
  [
    'logic-module',
    {
      en: 'Cylinder that waits for 2 seconds',
      ru: 'Цилиндр с выдержкой 2 с',
      et: 'Silinder, mis ootab 2 sekundit',
    },
  ],
  [
    'pressure-control',
    {
      en: 'Pressure held by a PI controller',
      ru: 'Давление держит ПИ-регулятор',
      et: 'Rõhku hoiab PI-regulaator',
    },
  ],
  ['hydraulic-lift', { en: 'Hydraulic lift', ru: 'Гидравлический подъёмник', et: 'Hüdrauliline tõstuk' }],
  [
    'electrohydraulic-press',
    { en: 'Electrohydraulic press', ru: 'Электрогидравлический пресс', et: 'Elektrohüdrauliline press' },
  ],
  ['motor-starter', { en: 'Motor starter', ru: 'Пускатель мотора', et: 'Mootori käiviti' }],
];

export interface Example {
  readonly id: string;
  readonly name: Translated;
  readonly circuit: Circuit;
}

let read: readonly Example[] | undefined;

export const examples = (): readonly Example[] => {
  read ??= NAMES.flatMap(([id, name]) => {
    const result = readText(FILES[`../../examples/${id}.pstn`] ?? '');
    const circuit = result.ok ? result.circuits[0] : undefined;
    return circuit ? [{ id, name, circuit }] : [];
  });
  return read;
};
