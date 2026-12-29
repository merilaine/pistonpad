import { produce } from 'immer';
import { z } from 'zod';
import { BLOCK_TYPES, PARAM_IDS } from '../catalog/blocks.ts';
import { findPart } from '../catalog/index.ts';
import { ACTUATORS, FIELD_IDS, VENT_KINDS } from '../catalog/types.ts';
import { COMMENT_MAX } from '../circuit/comments.ts';
import { cleanNodes } from '../circuit/edit.ts';
import { TEXT_PCT } from '../circuit/labels.ts';
import { completeLinks } from '../circuit/links.ts';
import { cleanProgram } from '../circuit/logic.ts';
import { PROGRAM_MOST_MM } from '../circuit/logicPlace.ts';
import { MESSAGE_MAX } from '../circuit/logicText.ts';
import { endPlace } from '../circuit/parts.ts';
import { type Circuit, GRAFCET_MODES, LINE_DASHES, SHEET_FORMATS, TEXT_FONTS, TIME_UNITS } from '../circuit/types.ts';
import { LANGS } from '../i18n/lang.ts';
import { fillFields, upgrade } from './upgrade.ts';

const VERSION = 2;

/** Extension of PistonPad files. Inside is JSON, described in docs/file-format.md */
export const EXTENSION = '.pstn';

const number = z.number().finite();
const point = z.object({ x: number, y: number });
const medium = z.enum(['air', 'oil', 'electric']);
const actuator = z.enum(ACTUATORS);
const valve = z.object({
  ports: z.enum(['2', '3', '4', '5', '6', '8']),
  cells: z.array(z.string().max(60)).min(2).max(4),
  left: z.array(actuator).max(10),
  right: z.array(actuator).max(10),
  exhaust: z.string().max(8).exactOptional(),
  vents: z.partialRecord(z.string().max(2), z.enum(VENT_KINDS)).exactOptional(),
  rest: z.number().int().min(0).max(3).exactOptional(),
  externalPilot: z.boolean().exactOptional(),
  proportional: z.boolean().exactOptional(),
  restrictor: z.boolean().exactOptional(),
});
const textPct = number.min(TEXT_PCT.least).max(TEXT_PCT.most);
const end = z.union([
  z.object({ part: z.string(), port: z.string() }).strict(),
  z.object({ node: z.string() }).strict(),
]);

export const textStyleSchema = z.object({
  font: z.enum(TEXT_FONTS).exactOptional(),
  bold: z.boolean().exactOptional(),
  italic: z.boolean().exactOptional(),
  underline: z.boolean().exactOptional(),
  strike: z.boolean().exactOptional(),
  align: z.enum(['left', 'center', 'right']).exactOptional(),
  spacing: z.number().min(0.8).max(4).exactOptional(),
  angle: z.number().min(0).max(360).exactOptional(),
  framed: z.boolean().exactOptional(),
});

const sheetSize = {
  format: z.enum(SHEET_FORMATS),
  widthMm: number.min(20).max(5000),
  heightMm: number.min(20).max(5000),
};
/** A large ladder diagram is many metres long */
const programSheet = z.object({ ...sheetSize, heightMm: number.min(20).max(PROGRAM_MOST_MM) });
const name = z.string().max(40);
const ladder = z.object({
  of: z.string().max(40),
  elements: z
    .array(
      z.object({
        id: name,
        kind: z.enum(['contact', 'coil', 'number', 'numberCoil', 'box']),
        block: name,
        name,
        not: z.boolean().exactOptional(),
        x: number,
        y: number,
        height: number.min(0).max(200),
        outY: number,
      }),
    )
    .max(5000),
  wires: z.array(z.object({ from: name, to: name, pin: name, points: z.array(point).max(20) })).max(10_000),
});
const origin = z.object({ name: z.string().max(250), data: z.string().max(8_000_000) });
const pinName = z.string().max(8);
const comment = z.object({ text: z.string().max(COMMENT_MAX), at: point.exactOptional() });

const program = z.object({
  ladder: ladder.exactOptional(),
  origin: origin.exactOptional(),
  sheet: programSheet,
  blocks: z
    .array(
      z.object({
        id: z.string(),
        type: z.enum(BLOCK_TYPES),
        x: number,
        y: number,
        n: z.number().int().min(0).max(9999),
        note: z.string().max(120).exactOptional(),
        text: z.string().max(MESSAGE_MAX).exactOptional(),
        comment: comment.exactOptional(),
        params: z.partialRecord(z.enum(PARAM_IDS), number.min(-1_000_000).max(1_000_000)).exactOptional(),
        units: z.partialRecord(z.enum(PARAM_IDS), z.enum(TIME_UNITS)).exactOptional(),
        refs: z.partialRecord(z.enum(PARAM_IDS), z.string()).exactOptional(),
        not: z.array(pinName).max(8).exactOptional(),
      }),
    )
    .max(1000),
  wires: z
    .array(z.object({ id: z.string(), from: z.string(), to: z.string(), pin: pinName, x: number.exactOptional() }))
    .max(5000),
});

const circuitSchema = z.object({
  format: z.literal('pistonpad'),
  version: z.union([z.literal(1), z.literal(2)]),
  name: z.string().max(200),
  domain: z.enum(['pneumatic', 'hydraulic', 'electric']),
  sheet: z.object(sheetSize),
  sheetName: z.string().max(60).exactOptional(),
  moreSheets: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().max(60),
        x: number,
        ...sheetSize,
      }),
    )
    .max(50)
    .exactOptional(),
  textPct: textPct.exactOptional(),
  settings: z.object({ pressureBar: number.min(0).max(1000), voltageV: number.min(0).max(1000) }),
  grafcet: z
    .object({
      steps: z
        .array(
          z.object({
            id: z.string(),
            actions: z.array(z.object({ coil: z.string().max(60), mode: z.enum(GRAFCET_MODES) })).max(20),
            when: z.object({
              join: z.enum(['and', 'or']),
              terms: z
                .array(
                  z.discriminatedUnion('kind', [
                    z.object({ kind: z.literal('input'), name: z.string().max(60), not: z.boolean().exactOptional() }),
                    z.object({
                      kind: z.literal('rod'),
                      cylinder: z.string(),
                      out: z.boolean(),
                      not: z.boolean().exactOptional(),
                    }),
                    z.object({ kind: z.literal('time'), seconds: number.min(0).max(36000) }),
                  ]),
                )
                .max(20),
            }),
          }),
        )
        .min(1)
        .max(200),
      back: z.string(),
    })
    .exactOptional(),
  parts: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      x: number,
      y: number,
      rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
      mirrored: z.boolean(),
      name: z.string().max(60),
      fields: z.partialRecord(z.enum(FIELD_IDS), number),
      valve: valve.exactOptional(),
      coils: z
        .object({ left: z.string().max(60).exactOptional(), right: z.string().max(60).exactOptional() })
        .exactOptional(),
      labels: z.record(z.string().max(20), z.string().max(12)).exactOptional(),
      target: z.string().exactOptional(),
      textPct: textPct.exactOptional(),
      group: z.string().exactOptional(),
      program: program.exactOptional(),
      comment: comment.exactOptional(),
    }),
  ),
  nodes: z.array(z.object({ id: z.string(), medium, x: number, y: number })),
  lines: z.array(
    z.object({
      id: z.string(),
      medium,
      a: end,
      b: end,
      points: z.array(point),
      auto: z.boolean(),
      pilot: z.boolean(),
      colour: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .exactOptional(),
      areaMm2: number.min(0.1).max(1000).exactOptional(),
      lengthM: number.min(0.01).max(10000).exactOptional(),
    }),
  ),
  figures: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['rect', 'ellipse', 'text', 'image']),
      x: number,
      y: number,
      w: number,
      h: number,
      stroke: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      lineMm: number.min(0).max(20),
      dash: z.enum(LINE_DASHES).exactOptional(),
      framed: z.boolean().exactOptional(),
      fill: z.string().regex(/^(#[0-9a-fA-F]{6})?$/),
      below: z.boolean(),
      text: z.string().max(5000),
      sizeMm: number.min(0.5).max(200),
      style: textStyleSchema.exactOptional(),
      group: z.string().exactOptional(),
      src: z.string().regex(/^(data:image\/(png|jpeg|svg\+xml|webp|gif);base64,[A-Za-z0-9+/=]*)?$/),
    }),
  ),
  stamp: z.object({
    visible: z.boolean(),
    lang: z.enum(LANGS).exactOptional(),
    rows: z
      .array(
        z.object({
          id: z.string(),
          cells: z
            .array(
              z.object({
                id: z.string(),
                label: z.string().max(200),
                value: z.string().max(500),
                auto: z.enum(['title', 'date', 'scale', 'sheet']).exactOptional(),
              }),
            )
            .min(1)
            .max(8),
        }),
      )
      .max(20),
  }),
});

export type ReadError = 'notJson' | 'notPistonpad' | 'newer' | 'broken' | 'noCircuit';
export type ReadResult =
  | { readonly ok: true; readonly circuits: readonly Circuit[]; readonly unknownParts: readonly string[] }
  | { readonly ok: false; readonly error: ReadError };

/** Short and stable text: one item per line, so that changes are easy to see in Git */
export const writeCircuit = (circuit: Circuit): string => {
  const rows = (items: readonly unknown[]): string =>
    items.length === 0 ? '[]' : `[\n${items.map((i) => `    ${JSON.stringify(i)}`).join(',\n')}\n  ]`;
  const { parts, nodes, lines, figures, stamp, ...head } = circuit;
  const start = Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const lists = Object.entries({ parts, nodes, lines, figures }).map(([k, v]) => `  ${JSON.stringify(k)}: ${rows(v)}`);
  return `{\n${[...start, ...lists, `  "stamp": ${JSON.stringify(stamp)}`].join(',\n')}\n}\n`;
};

/** Many circuits in one file, for moving to another computer */
export const writeCollection = (circuits: readonly Circuit[]): string =>
  `{"format":"pistonpad-collection","version":${VERSION},"schemes":[\n${circuits.map((s) => JSON.stringify(s)).join(',\n')}\n]}\n`;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Drops parts this version does not know and lines that lead nowhere */
const repair = (circuit: Circuit): { circuit: Circuit; unknown: string[] } => {
  const unknown = circuit.parts.filter((p) => !findPart(p.type)).map((p) => p.type);
  const fixed = produce(circuit, (d) => {
    d.parts = d.parts.filter((p) => findPart(p.type));
    fillFields(d);
    for (const p of d.parts) if (p.program) cleanProgram(p.program);
    d.lines = d.lines.filter((l) => {
      const [a, b] = [endPlace(d as Circuit, l.a), endPlace(d as Circuit, l.b)];
      return a && b && a.medium === b.medium;
    });
    cleanNodes(d);
    completeLinks(d);
  });
  return { circuit: fixed, unknown };
};

export const readText = (text: string): ReadResult => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'notJson' };
  }
  if (!isObject(data)) return { ok: false, error: 'notPistonpad' };
  const many = data.format === 'pistonpad-collection';
  if (!many && data.format !== 'pistonpad') return { ok: false, error: 'notPistonpad' };
  if (typeof data.version === 'number' && data.version > VERSION) return { ok: false, error: 'newer' };
  const parsed = z.array(circuitSchema).safeParse(many ? data.schemes : [data]);
  if (!parsed.success) return { ok: false, error: 'broken' };
  const repaired = parsed.data.map((s) =>
    repair(s.version === 1 ? upgrade({ ...s, version: VERSION }) : { ...s, version: VERSION }),
  );
  return { ok: true, circuits: repaired.map((r) => r.circuit), unknownParts: repaired.flatMap((r) => r.unknown) };
};

/** A name that every system accepts as a file name */
export const fileName = (name: string, extension: string): string =>
  `${
    name
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'PistonPad'
  }${extension}`;
