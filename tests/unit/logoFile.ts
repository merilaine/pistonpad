import { javaFile, type Made, made, type Value } from './javaFile.ts';

/** Head of a file that is not encrypted */
export const OPEN = [0, 0, 0, 9, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 1];
const BLOCK = 'DE.siemens.ad.logo.model.block.';
export const MODEL = 'DE.siemens.ad.logo.model.';

export const time = (ms: number, unit = 'HighResolutionSeconds'): Made =>
  made(`${MODEL}Timer`, { fParamTime: made(`${MODEL}${unit}`, { fTime: ms }) });
export const amount = (n: number): Made =>
  made(`${MODEL}IntegerOrBlockReference`, { fIntValueProperties: made('p.IntValueProperties', { currentValue: n }) });

const isList = (v: unknown): v is readonly Made[] => Array.isArray(v);

/** A program as LOGO!Soft Comfort keeps it: "S<B3" is a line from B3 to the input S, "!" turns the input round */
export class Program {
  readonly #blocks = new Map<string, Made>();
  readonly #figures: Made[] = [];
  readonly #joins: (() => void)[] = [];
  readonly #comments: [string, Value][] = [];

  add(
    name: string,
    type: string,
    at: readonly [number, number],
    lines: string,
    settings?: Record<string, Value> | readonly Made[],
  ): this {
    const block = made(`${BLOCK}${type}`, {
      fBlockNumber: Number(name.replace(/\D/g, '')),
      fInConnectors: null,
      fSimulationParameter: type === 'InputBlock' ? made(`${MODEL}InputSimulationParameter`, { fSwitchMode: 1 }) : null,
    });
    this.#blocks.set(name, block);
    this.#figures.push(
      made('DE.siemens.ad.pdraw.figures.BlockFigure', {
        fBlock: block,
        fDisplayBox: made('java.awt.Rectangle', { x: at[0], y: at[1], width: 0, height: 0 }),
      }),
    );
    this.#joins.push(() => {
      const pins = lines.split(' ').filter(Boolean);
      block.fields.fInConnectors = [
        ...pins.map((l) => {
          const [pin = '', from = ''] = l.replace('!', '').split('<');
          const owner = this.#blocks.get(from);
          return made(`${MODEL}BinaryInBlockConnector`, {
            fConnectorName: pin,
            fNegated: l.includes('!'),
            fPreviousConnector: owner ? made(`${MODEL}BinaryOutBlockConnector`, { fOwner: owner }) : null,
          });
        }),
        ...(settings ? (isList(settings) ? settings : [made('x.P', settings)]) : []).map((fParameter) =>
          made(`${MODEL}ParameterInBlockConnector`, { fConnectorName: 'Par', fParameter }),
        ),
      ];
    });
    return this;
  }

  comment(name: string, words: string): this {
    this.#comments.push([name, made('x.CommentParameter', { fText: words })]);
    return this;
  }

  bytes(): Uint8Array {
    for (const j of this.#joins) j();
    const vector = made('java.util.Vector', { elementData: [...this.#blocks.values(), null], elementCount: 1 });
    const drawing = made('DE.siemens.ad.pdraw.standard.LogoDrawing', {
      fWiringDiagram: made(`${MODEL}WiringDiagram`, { fBlockVector: vector }),
      fCommentManager: made('x.CommentManager', { fHashtable: made('java.util.Hashtable', {}, this.#comments) }),
    });
    return javaFile(OPEN, [...this.#figures, drawing]);
  }
}

/** I1 starts a motor for 5 seconds, it holds itself through Q1. I2 stops it */
export const holding = (): Program =>
  new Program()
    .add('I1', 'InputBlock', [30, 60], '')
    .add('I2', 'InputBlock', [30, 160], '')
    .add('Q1', 'OutputBlock', [400, 60], '1<B2')
    .add('B1', 'OrBlock', [130, 60], '1<I1 2 3 4<Q1')
    .add('B2', 'AndBlock', [250, 60], '1<B1 !2<I2 !3<B3 4')
    .add('B3', 'OnDelayBlock', [250, 180], 'Trg<Q1', { fTimer: time(5000) })
    .comment('I1', 'Start (NO)\n')
    .comment('B1', 'holds itself');

/** Lights Q1 above 6 V at AI1, and Q2 on working days from 8 to 16 */
export const signals = (): Program => {
  const none = made('x.ClockHours', { fTime: 0, fInactive: true });
  const cam = (days: readonly number[], on: Made, off: Made): Made =>
    made('x.CamParameter', {
      fAvailableModes: [made('x.ModeUniversal', { fDays: days })],
      fCurrentMode: 0,
      fOnTime: on,
      fOffTime: off,
    });
  const hour = (h: number): Made => made('x.ClockHours', { fTime: h * 3_600_000, fInactive: false });
  return new Program()
    .add('AI1', 'AnalogInputBlock', [30, 60], '')
    .add('B1', 'AnalogTriggerBlock', [150, 60], 'Ax<AI1', {
      fOnTrigger: amount(600),
      fOffTrigger: amount(500),
      fMeasurement: made('x.Measurement', {
        fSensor: made('x.Sensor0to10V', {
          fMinInternalValue: 0,
          fMaxInternalValue: 1000,
          fMinMeasuredValue: 0,
          fMaxMeasuredValue: 1000,
        }),
      }),
    })
    .add('Q1', 'OutputBlock', [270, 60], '1<B1')
    .add('B2', 'ClockBlock', [150, 180], '', [
      cam([2, 3, 4, 5, 6], hour(8), hour(16)),
      cam([], none, none),
      cam([], none, none),
    ])
    .add('Q2', 'OutputBlock', [270, 180], '1<B2');
};

// ---- blocks written by hand, for own blocks of the user and for ladder diagrams
const owned = (o: Made): Made => made(`${MODEL}BinaryOutBlockConnector`, { fOwner: o });
const block = (type: string, n: number, inputs: readonly Made[] = [], more: Record<string, Value> = {}): Made =>
  made(`${BLOCK}${type}`, { fBlockNumber: n, fInConnectors: inputs, ...more });
const input = (pin: string, from?: Made, not = false): Made =>
  made(`${MODEL}BinaryInBlockConnector`, {
    fConnectorName: pin,
    fNegated: not,
    fPreviousConnector: from ? owned(from) : null,
  });
const settings = (fields: Record<string, Value>): Made =>
  made(`${MODEL}ParameterInBlockConnector`, { fConnectorName: 'Par', fParameter: made('x.P', fields) });
const fileOf = (blocks: readonly Made[], kind = '', places: readonly (readonly [number, number])[] = []): Uint8Array =>
  javaFile(OPEN, [
    ...blocks.map((fBlock, i) => {
      const [column, row] = places[i] ?? [i % 4, Math.floor(i / 4)];
      return made('DE.siemens.ad.pdraw.figures.BlockFigure', {
        fBlock,
        fDisplayBox: made('java.awt.Rectangle', { x: 100 * column, y: 100 * row, width: 0, height: 0 }),
      });
    }),
    made(`${MODEL}WiringDiagram${kind}`, { fBlockVector: made('java.util.Vector', { elementData: blocks }) }),
  ]);

/** I1 goes into an own block: turned round, it switches Q1 on after 2 seconds. Its second input is open */
export const ownBlock = (): Uint8Array => {
  const start = block('InputBlock', 1);
  const deputies = [block('DeputyBlock', 1, [input('Start', start)]), block('DeputyBlock', 2, [input('Stop')])];
  const not = block('NotBlock', 2, [input('1', deputies[0])]);
  const delay = block('OnDelayBlock', 3, [input('Trg', not), settings({ fTimer: time(2000) })]);
  const and = block('AndBlock', 4, [input('1', delay), input('2', deputies[1], true)]);
  const out = block('DeputyBlock', 1, [input('1', and)]);
  const own = block('UDFBlock', 1, [], {
    identifier: 'Slow',
    children: made('java.util.Vector', { elementData: [not, delay, and] }),
    fInDeputies: made('java.util.Vector', { elementData: deputies }),
    fOutDeputies: made('java.util.Vector', { elementData: [out] }),
  });
  return fileOf([start, own, block('OutputBlock', 1, [input('1', out)])]);
};

/** I1 or Q1, and not I2, switches Q1. Q1 starts T1, and Q2 is T1 turned round */
export const ladder = (): Uint8Array => {
  const rail = block('LeftPowerRailBlock', 0);
  const after = (pin: string, from: readonly Made[]): Made =>
    made(`${MODEL}KopInConnector`, { fConnectorName: pin, fPreviousConnectors: from.map(owned) });
  const contact = (type: string, value: Made, from: readonly Made[]): Made =>
    block(type, value.fields.fBlockNumber as number, [after('1', from)], {
      fValueSourceInConnector: made(`${MODEL}ValueConnector`, { fPreviousConnector: owned(value) }),
    });
  const coil = block('CoilBlock', 0, [], { fReferencedOutputBlock: block('OutputBlock', 1) });
  const start = contact('ContactBlock', block('InputBlock', 1), [rail]);
  const hold = contact('ContactBlock', coil, [rail]);
  const stop = contact('NegativContactBlock', block('InputBlock', 2), [start, hold]);
  coil.fields.fInConnectors = [after('1', [stop])];
  const run = contact('ContactBlock', coil, [rail]);
  const delay = block('OnDelayBlock', 1, [after('Trg', [run]), settings({ fTimer: time(2000) })], {
    fBlockNumberPrefix: 'T',
  });
  const done = contact('ContactBlock', delay, [rail]);
  const turned = block('NegativCoilBlock', 0, [after('1', [done])], {
    fReferencedOutputBlock: block('OutputBlock', 2),
  });
  return fileOf([start, hold, stop, coil, run, delay, done, turned], 'Kop', [
    [1, 0],
    [1, 1],
    [2, 0],
    [3, 0],
    [1, 2],
    [3, 2],
    [1, 3],
    [3, 3],
  ]);
};
