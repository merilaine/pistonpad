import { produce } from 'immer';
import { type ReactNode, useMemo, useState } from 'react';
import { blockDef } from '../../catalog/blocks.ts';
import { MODULE } from '../../catalog/module.ts';
import { drawActuator } from '../../catalog/valve.ts';
import { RUNNING } from '../../circuit/colours.ts';
import { drawCircuit, partPaths, pathOf } from '../../circuit/draw.ts';
import { addPart, connect, linePoints } from '../../circuit/edit.ts';
import { markItems, marksOf, partTexts } from '../../circuit/labels.ts';
import { emptyProgram } from '../../circuit/logic.ts';
import { blockItems, drawProgram } from '../../circuit/logicDraw.ts';
import { UNIT_NAMES } from '../../circuit/logicText.ts';
import { addMarks } from '../../circuit/marks.ts';
import { partBox, portsOf } from '../../circuit/parts.ts';
import { emptyCircuit } from '../../circuit/sheet.ts';
import type { Circuit, LogicBlock, LogicProgram, PlacedPart } from '../../circuit/types.ts';
import { setWires } from '../../circuit/wires.ts';
import type { MessageKey } from '../../i18n/index.ts';
import type { Lang } from '../../i18n/lang.ts';
import { controlGroups } from '../common/ActuatorPicture.tsx';
import { HotkeyTable } from '../common/HotkeyTable.tsx';
import { Items } from '../common/Items.tsx';
import { MarkHandle } from '../sheet/MarkHandle.tsx';
import { useLang, useT } from '../state/text.ts';
import { Top } from './Top.tsx';

const CYLINDER = 'air.double-acting-cylinder';
const VALVE = 'air.5-2-way-solenoid-valve-spring-return';
const place = (type: string, x: number, y: number): PlacedPart => ({
  id: type,
  type,
  x,
  y,
  rotation: 0,
  mirrored: false,
  name: '',
  fields: {},
});

/** The middle of the symbol, not its origin, comes to 0 0 */
const centred = (type: string): PlacedPart => {
  const { x0, y0, x1, y1 } = partBox(place(type, 0, 0));
  return place(type, -(x0 + x1) / 2, -(y0 + y1) / 2);
};

const SHOWN = {
  lang: 'en',
  names: true,
  portLabels: false,
  paths: false,
  tables: false,
  frame: false,
  today: new Date(0),
} as const;

/** A button whose signal goes on at another sheet, and a lamp there */
const twoArrows = () => {
  const c = produce(emptyCircuit('electric', '', 'en'), (s) => {
    const button = addPart(s, 'el.pushbutton-make', { x: 15, y: 22 });
    const [, end] = portsOf(s.parts[0] as PlacedPart);
    const a = addPart(s, 'el.line-continuation', { x: 37, y: 31 });
    const b = addPart(s, 'el.line-continuation', { x: 63, y: 31 }, 0, true);
    const lamp = addPart(s, 'el.indicator-light', { x: 85, y: 40 });
    if (end) connect(s, { part: button, port: end.id }, { part: a, port: '1' });
    connect(s, { part: b, port: '1' }, { part: lamp, port: '1' });
  });
  return drawCircuit(c, { ...SHOWN, names: false });
};

/** Mains, breaker and two wires with their colour and cross-section */
const wires = (): Circuit =>
  produce(emptyCircuit('electric', '', 'en'), (s) => {
    const phase = addPart(s, 'el.line-l1', { x: 10, y: 10 });
    const breaker = addPart(s, 'el.breaker-1-pole', { x: 40, y: 25 });
    connect(s, { part: phase, port: '1' }, { part: breaker, port: '1' });
    setWires(s, new Set(s.lines.map((l) => l.id)), { colour: '#8A5A2B', areaMm2: 2.5 });
    const wire = s.lines[0];
    const path = wire ? linePoints(s, wire) : [];
    const [a, b] = path;
    if (a && b) addPart(s, 'el.wire-mark', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  });

/** Three phases with their marks in a row */
const phases = (): Circuit =>
  produce(emptyCircuit('electric', '', 'en'), (s) => {
    const upper = addPart(s, 'el.breaker-3-pole', { x: 40, y: 5 });
    const lower = addPart(s, 'el.breaker-3-pole', { x: 40, y: 45 });
    (['1', '3', '5'] as const).forEach((port, i) => {
      connect(s, { part: upper, port: String(Number(port) + 1) }, { part: lower, port });
      const own = s.lines.at(-1);
      if (own) setWires(s, new Set([own.id]), { colour: ['#8A5A2B', undefined, '#8C979D'][i], areaMm2: 1.5 });
    });
    addMarks(s, new Set(s.lines.map((l) => l.id)));
  });

/** A cylinder with a limit switch at each end */
const watchedCylinder = (): Pick<Circuit, 'parts'> => ({
  parts: [
    place(CYLINDER, 32, 27),
    ...(
      [
        ['1B1', 0],
        ['1B2', 100],
      ] as const
    ).map(([name, positionPct]) => ({
      ...place('el.limit-switch-make', 0, 0),
      id: name,
      name,
      target: CYLINDER,
      fields: { positionPct },
    })),
  ],
});

/** A small real circuit, so the pictures always look like the program */
const example = (): Circuit =>
  produce(emptyCircuit('pneumatic', '', 'en'), (s) => {
    const c = addPart(s, CYLINDER, { x: 40, y: 12.5 });
    const v = addPart(s, VALVE, { x: 30, y: 35 });
    connect(s, { part: v, port: '4' }, { part: c, port: 'cap' });
    connect(s, { part: v, port: '2' }, { part: c, port: 'rod' });
  });

const Mouse = ({ x, y }: { readonly x: number; readonly y: number }) => (
  <path className="mouse" d={`M${x} ${y}v7l1.7-1.6 1.2 2.8 1.3-.6-1.2-2.7h2.3z`} />
);

const MODULE_PART: PlacedPart = {
  id: 'a',
  type: MODULE,
  x: 0,
  y: 0,
  rotation: 0,
  mirrored: false,
  name: 'A1',
  fields: { inputs: 7, outputs: 7 },
};
const MODULE_SHEET: Circuit = { ...emptyCircuit('electric', '', 'en'), parts: [MODULE_PART] };
const TIMER: LogicBlock = { id: 't', type: 'TON', x: 0, y: 0, n: 1, params: { T: 2 } };
const BUTTON: LogicBlock = { id: 'c', type: 'C', x: 8, y: 15, n: 1 };
/** I1 through AND to Q1 */
const PROGRAM: LogicProgram = {
  ...emptyProgram(),
  blocks: [
    { id: 'i', type: 'I', x: 0, y: 5, n: 1 },
    { id: 'b', type: 'AND', x: 27.5, y: 5, n: 1 },
    { id: 'q', type: 'Q', x: 55, y: 10, n: 1 },
  ],
  wires: [
    { id: '1', from: 'i', to: 'b', pin: '1' },
    { id: '2', from: 'b', to: 'q', pin: '1' },
  ],
};

/** A sensor of 0–10 V switches Q1 */
const NUMBERS: LogicProgram = {
  ...emptyProgram(),
  blocks: [
    { id: 'i', type: 'AI', x: 0, y: 5, n: 1 },
    { id: 'b', type: 'TRIG', x: 27.5, y: 0, n: 1, params: { on: 400, off: 300 } },
    { id: 'q', type: 'Q', x: 55, y: 5, n: 1 },
  ],
  wires: [
    { id: '1', from: 'i', to: 'b', pin: 'Ax' },
    { id: '2', from: 'b', to: 'q', pin: '1' },
  ],
};

/** One step of a GRAFCET with what it switches */
const Step = ({
  n,
  coil,
  x,
  y,
  on = false,
}: {
  readonly n: number;
  readonly coil?: string;
  readonly x: number;
  readonly y: number;
  readonly on?: boolean;
}) => {
  const [ink, fill] = on ? ['#0F6E4F', '#DFF3E8'] : ['#17242B', '#fff'];
  return (
    <g stroke={ink} strokeWidth=".6" fill={fill}>
      <path d={`M${x - 5.5} ${y - 5.5}h11v11h-11z`} />
      {n === 1 && <path d={`M${x - 4.4} ${y - 4.4}h8.8v8.8h-8.8z`} />}
      {coil && <path d={`M${x + 5.5} ${y}h5M${x + 10.5} ${y - 5.5}h15v11h-15z`} />}
      <g stroke="none" fill={ink} fontWeight="600" textAnchor="middle">
        <text x={x} y={y + 1.8} fontSize="5">
          {n}
        </text>
        {coil && (
          <text x={x + 18} y={y + 1.6} fontSize="4.4">
            {coil}
          </text>
        )}
      </g>
    </g>
  );
};

/** A small electrical circuit between 24 V and 0 V: the relay K1 holds the coil 1M1 */
const control = (): Circuit =>
  produce(emptyCircuit('electric', '', 'en'), (s) => {
    const plus = addPart(s, 'el.electrical-connection-plus24-v', { x: 10, y: 10 });
    const button = addPart(s, 'el.pushbutton-make', { x: 25, y: 25 });
    const relay = addPart(s, 'el.relay', { x: 25, y: 50 });
    const contact = addPart(s, 'el.make-contact', { x: 50, y: 25 });
    const coil = addPart(s, 'el.valve-solenoid', { x: 50, y: 50 });
    const zero = addPart(s, 'el.electrical-connection-0-v', { x: 10, y: 65 });
    const ports = (id: string): string[] => {
      const part = s.parts.find((p) => p.id === id);
      return part ? portsOf(part as PlacedPart).map((p) => p.id) : [];
    };
    const join = (a: string, i: number, b: string, j: number): void => {
      connect(s, { part: a, port: ports(a)[i] ?? '' }, { part: b, port: ports(b)[j] ?? '' });
    };
    join(plus, 0, button, 0);
    join(plus, 0, contact, 0);
    join(button, 1, relay, 0);
    join(contact, 1, coil, 0);
    join(relay, 1, zero, 0);
    join(coil, 1, zero, 0);
  });

/** One part with its name beside it */
const Named = ({
  type,
  name,
  x,
  y,
  k = 1,
  dx = 8,
}: {
  readonly type: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly k?: number;
  /** From the middle of the part to its name */
  readonly dx?: number;
}) => (
  <g transform={`translate(${x} ${y}) scale(${k})`}>
    <Items items={partPaths(place(type, 0, 0))} />
    <text x={dx} y="1.3" fontSize="3.6" fontWeight="600">
      {name}
    </text>
  </g>
);

const pictures = (circuit: Circuit, t: ReturnType<typeof useT>, lang: Lang): Readonly<Record<string, ReactNode>> => {
  const items = drawCircuit(circuit, SHOWN);
  const wired = drawCircuit(wires(), SHOWN);
  const marked = drawCircuit(phases(), SHOWN);
  const continued = twoArrows();
  const switches = watchedCylinder();
  const watched = switches.parts[0] ?? place(CYLINDER, 32, 27);
  const out = marksOf(switches, watched).at(-1);
  // the first line of the circuit is being drawn, the other one comes later
  const parts = circuit.parts.flatMap(partPaths);
  const [line] = circuit.lines;
  const way = line ? linePoints(circuit, line).toReversed() : [];
  const drawn = pathOf(way);
  const end = way.at(-1) ?? { x: 0, y: 0 };
  // the rod ends here and comes out as far as the program draws it
  const size = partBox(centred(CYLINDER));
  const out0 = 30 + 1.35 * size.x1;
  const out1 = Math.min(76, out0 + 22);
  const wiring = drawCircuit(control(), SHOWN);
  const controls = controlGroups(false).flatMap((g) => g.controls);
  const inMenu = ['ctlSol', 'ctlPush', 'ctlAir', 'ctlSpring'] as const;
  return {
    v2t: (
      <>
        <rect className="tile" x="9" y="4" width="62" height="42" rx="3" />
        {inMenu.map((key, i) => {
          const control = controls.find((c) => c.key === key);
          return (
            <g key={key}>
              {i === 0 && <rect x="11" y="6" width="58" height="9" rx="1.8" fill="var(--tint)" />}
              <svg
                x="20"
                y={6.6 + i * 9.8}
                width="12"
                height="8"
                viewBox="-18 -9 20 18"
                overflow="visible"
                aria-hidden="true"
              >
                {control?.kinds.map((kind) => {
                  const { d, solid } = drawActuator(kind, 0, -1, 0);
                  return <path key={kind} d={d + solid} fill="none" stroke="#17242B" strokeWidth="1.1" />;
                })}
                <path d="M0 -8V8" stroke="#17242B" strokeWidth="1.1" />
              </svg>
              <text x="30" y={12.2 + i * 9.8} fontSize="4" fontWeight="500">
                {t(key)}
              </text>
            </g>
          );
        })}
        <Mouse x={62} y={11} />
      </>
    ),
    v3t: (
      <>
        <rect className="tile" x="10" y="3" width="60" height="44" rx="3" />
        <rect x="13" y="6" width="26" height="24" rx="2" fill="#f1f6f7" />
        <g transform="translate(26 18) scale(.72)">
          <Items items={partPaths(centred(VALVE))} />
        </g>
        {[2, 3, 4].map((n, i) => (
          <g key={n}>
            <rect
              className="tile"
              x={42 + i * 8.6}
              y="6"
              width="7.6"
              height="6"
              rx="1.2"
              style={i === 0 ? { stroke: 'var(--accent)', fill: 'var(--tint)' } : undefined}
            />
            <text x={45.8 + i * 8.6} y="10.4" textAnchor="middle" fontSize="3.6" fontWeight="600">
              {n}
            </text>
          </g>
        ))}
        {[15.5, 22.5].map((y) =>
          [0, 1, 2].map((i) => (
            <rect key={`${y}${i}`} className="tile" x={42 + i * 8.6} y={y} width="7.6" height="6" />
          )),
        )}
        <path className="ink" d="M44 21.2V15.8M46.5 21.2V18.5M53 16l3 5M61.4 18h5" style={{ strokeWidth: 0.4 }} />
        {[13, 32, 51].map((x) => (
          <rect key={x} className="tile" x={x} y="34" width="16" height="6" rx="1.2" />
        ))}
        <Mouse x={49} y={9} />
      </>
    ),
    v4t: (
      <>
        <g transform="translate(24 25) scale(.9)">
          <Items items={partPaths(centred(VALVE))} />
        </g>
        <text x="11" y="16.6" textAnchor="middle" fontSize="3.6" fontWeight="600" fill="var(--accent)">
          1M1
        </text>
        <path className="path" d="M14 13C24 4 44 4 54 15" />
        <Named type="el.valve-solenoid" name="" x={58} y={27} />
        <text x="58" y="40" textAnchor="middle" fontSize="3.6" fontWeight="600" fill="var(--accent)">
          1M1
        </text>
      </>
    ),
    c1t: (
      <>
        <g transform="translate(30 20) scale(1.35)">
          <Items items={partPaths(centred(CYLINDER))} />
        </g>
        <path
          className="path"
          d={`M${out0} 26V35M${out1} 12V35M${out0 + 0.6} 33H${out1 - 0.6}M${out0 + 2} 32l-1.4 1 1.4 1M${out1 - 2} 32l1.4 1-1.4 1`}
          style={{ strokeDasharray: 'none', strokeWidth: 0.4 }}
        />
        <text x={(out0 + out1) / 2} y="40" textAnchor="middle" fontSize="3.6">
          {t('strokeMm')}
        </text>
        <text x="20" y="40" textAnchor="middle" fontSize="3.6">
          {t('pistonMm')}
        </text>
      </>
    ),
    c3t: (
      <>
        <g transform="translate(-13 -2) scale(1.02)">
          <Items items={partPaths(watched)} />
          <Items items={markItems(switches, watched)} />
        </g>
        <path className="path" d="M53 12C58 6 64 7 66 15" />
        <Named type="el.limit-switch-with-roller-make" name="1B2" x={66} y={26} dx={3} />
      </>
    ),
    e1t: (
      <g transform="translate(17 -1) scale(.72)">
        <Items items={wiring} />
      </g>
    ),
    e2t: (
      <>
        <Named type="el.relay" name="K1" x={22} y={25} />
        <path className="path" d="M36 20C43 14 48 14 54 20" />
        <Named type="el.make-contact" name="K1" x={60} y={25} dx={3} />
      </>
    ),
    e4t: (
      <>
        <Named type="el.relay-with-switch-on-delay" name="K2" x={24} y={23} />
        <text x="24" y="40" textAnchor="middle" fontSize="4.2" fontWeight="600" fill="var(--accent)">
          3 {t('seconds')}
        </text>
        <path className="path" d="M38 18C44 12 50 12 55 17" />
        <Named type="el.make-contact-switch-on-delay" name="K2" x={62} y={25} dx={3} />
      </>
    ),
    s2t: (
      <>
        <g transform="translate(26 18) scale(1.3)">
          <Items items={partPaths(place('el.pushbutton-make', 0, 0))} />
        </g>
        <text x="31" y="20" fontSize="4.6" fontWeight="600">
          S1
        </text>
        <Mouse x={18} y={18} />
        <rect className="tile" x="8" y="36" width="64" height="10" rx="2.4" />
        {['S1', 'S2', 'S3'].map((name, i) => (
          <g key={name}>
            <rect
              className="tile"
              x={11 + i * 13}
              y="38"
              width="11"
              height="6"
              rx="1.6"
              style={i === 0 ? { fill: '#0F6E4F', stroke: '#0F6E4F' } : undefined}
            />
            <text
              x={16.5 + i * 13}
              y="42.4"
              textAnchor="middle"
              fontSize="3.8"
              fontWeight="600"
              fill={i === 0 ? '#fff' : undefined}
            >
              {name}
            </text>
          </g>
        ))}
      </>
    ),
    s3t: (
      <>
        {(
          [
            ['#0B3A96', 'colourPressure'],
            [RUNNING.current, 'colourCurrent'],
            ['#B9C3C8', 'colourNone'],
          ] as const
        ).map(([ink, key], i) => (
          <g key={key}>
            <path d={`M12 ${13 + i * 12}H40`} stroke={ink} strokeWidth="1.6" fill="none" />
            {i < 2 && (
              <path d={`M12 ${13 + i * 12}H40`} stroke="#fff" strokeWidth="0.6" strokeDasharray="1.8 2.8" fill="none" />
            )}
            <text x="46" y={14.6 + i * 12} fontSize="4.6">
              {t(key)}
            </text>
          </g>
        ))}
      </>
    ),
    l2t: (
      <>
        <rect x="3" y="8" width="74" height="15" fill="#f3f6f7" />
        <path
          d="M8 12.6l1 2.1 2.2.3-1.6 1.6.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.6 2.2-.3z"
          fill="var(--accent)"
          transform="translate(-.4 0)"
        />
        {([CYLINDER, 'el.relay', 'el.pushbutton-make'] as const).map((part, i) => (
          <g key={part}>
            <rect className="tile" x={14 + i * 15} y="10" width="14" height="11" rx="1.6" />
            <g transform={`translate(${21 + i * 15} 15.5) scale(${i === 0 ? 0.42 : 0.5})`}>
              <Items items={partPaths(centred(part))} />
            </g>
          </g>
        ))}
        <rect x="60" y="10" width="15" height="11" rx="1.6" fill="#e2e9eb" />
        <text x="67.5" y="16.9" textAnchor="middle" fontSize="3.4" fontWeight="600">
          {t('more', 4)}
        </text>
        <path className="path" d="M21 24q0 12 16 12" />
        <g transform="translate(50 37) scale(.8)">
          <Items items={partPaths(centred(CYLINDER))} />
        </g>
      </>
    ),
    w1t: (
      <>
        <g transform="translate(40 24)">
          <Items items={partPaths(MODULE_PART)} />
          <Items items={partTexts(MODULE_SHEET, MODULE_PART, { lang, names: true, portLabels: false, unit: 'bar' })} />
        </g>
        <path className="ink" d="M25 9V4M20 4H30M25 39V45" />
        <g fontSize="3.6" fontWeight="600">
          <text x="33" y="5.4">
            S1
          </text>
          <text x="28" y="44">
            1M1
          </text>
        </g>
      </>
    ),
    w2t: (
      <>
        <rect className="tile" x="8" y="6" width="64" height="24" rx="2" />
        <g transform="translate(40 18) scale(.62)">
          <Items items={partPaths(MODULE_PART)} />
        </g>
        <rect x="8" y="35" width="36" height="9" rx="1.8" fill="var(--tint)" stroke="var(--accent)" strokeWidth=".5" />
        <text x="26" y="41" textAnchor="middle" fontSize="3.8" fontWeight="600">
          {t('programOf', 'A1')}
        </text>
        <Mouse x={48} y={18} />
      </>
    ),
    w3t: (
      <g transform="translate(6 8)">
        <Items items={drawProgram(PROGRAM, new Map([['I1', 'S1']]), lang)} />
        <Mouse x={24} y={12} />
      </g>
    ),
    w4t: (
      <>
        <g transform="translate(8 14)">
          <Items items={blockItems(TIMER, { lang, joined: new Set(['Trg']), ink: '#1259C3', fill: '#EAF1FC' })} />
        </g>
        <text x="34" y="17" fontSize="3.8" fill="#45555e">
          {blockDef('TON').params[0]?.names[lang]}
        </text>
        <rect className="tile" x="34" y="20" width="18" height="9" rx="1.6" />
        <rect className="tile" x="54" y="20" width="15" height="9" rx="1.6" />
        <g fontSize="4.4" fontWeight="600">
          <text x="37" y="26.2">
            2
          </text>
          <text x="57" y="26.2">
            {UNIT_NAMES.s[lang]}
          </text>
        </g>
      </>
    ),
    w6t: (
      <g transform="translate(6 13)">
        <Items items={drawProgram(NUMBERS, new Map([['AI1', '1B1']]), lang)} />
      </g>
    ),
    w7t: (
      <>
        <path className="ink" d="M9 12h11l5 5v19H9zM20 12v5h5" />
        <text x="17" y="28.5" textAnchor="middle" fontSize="4.4" fontWeight="600">
          .lsc
        </text>
        <path className="path" d="M28 24h7" />
        <g transform="translate(57 24) scale(.72)">
          <Items items={partPaths(MODULE_PART)} />
        </g>
      </>
    ),
    w5t: (
      <>
        <path d="M23 20H37" fill="none" stroke={RUNNING.current} strokeWidth=".8" />
        <path d="M52 20H64" fill="none" stroke="#17242B" strokeWidth=".4" />
        <Items items={blockItems(BUTTON, { lang, joined: new Set(), fill: RUNNING.coil })} />
        <g transform="translate(37 10)">
          <Items
            items={blockItems(
              { ...TIMER, x: 0, y: 0 },
              { lang, joined: new Set(['Trg']), reading: 1.2, readingInk: RUNNING.current },
            )}
          />
        </g>
        <Mouse x={17} y={21} />
      </>
    ),
    r1t: (
      <>
        <rect className="tile" x="8" y="6" width="64" height="24" rx="2" />
        <g transform="translate(30 18) scale(.6)">
          <Items items={partPaths(centred(VALVE))} />
        </g>
        <rect className="tile" x="8" y="35" width="16" height="9" rx="1.8" />
        <text x="16" y="41" textAnchor="middle" fontSize="3.8" fontWeight="600">
          {t('sheetNumber', 1)}
        </text>
        <text x="28" y="41.4" fontSize="4.4" fontWeight="600" fill="var(--accent)">
          + {t('grafcet')}
        </text>
        <Mouse x={54} y={38} />
      </>
    ),
    r2t: (
      <>
        <rect x="17" y="8" width="46" height="24" rx="2" fill="var(--tint)" stroke="var(--accent)" strokeWidth=".6" />
        <Step n={2} coil="1M1" x={27} y={20} />
        <text x="40" y="40.5" textAnchor="middle" fontSize="4.2" fill="#45555e">
          {t('extends', '1A1')}
        </text>
      </>
    ),
    r3t: (
      <>
        <Step n={2} coil="1M1" x={24} y={12} />
        <Step n={3} coil="2M1" x={24} y={40} />
        <path className="ink" d="M24 17.5V34.5M20 26h8" />
        <text x="31" y="27.5" fontSize="4.4" fontWeight="600">
          1A1+ · 3 {t('secondsShort')}
        </text>
      </>
    ),
    r4t: (
      <>
        <path className="ink" d="M36 17.5V34.5M36 4V6.5M36 45.5V48H18V4H36" />
        <Step n={1} x={36} y={12} />
        <Step n={2} coil="1M1" x={36} y={40} />
        <circle cx="36" cy="26" r="3.6" fill="var(--accent)" />
        <path d="M36 24v4M34 26h4" stroke="#fff" strokeWidth=".8" />
        <Mouse x={37} y={27} />
      </>
    ),
    r5t: (
      <>
        <Step n={1} x={12} y={12} />
        <Step n={2} coil="1M1" x={12} y={36} on />
        <path className="ink" d="M12 17.5V30.5" />
        <g transform="translate(58 25) scale(.8)">
          <Items items={partPaths(centred(CYLINDER))} />
        </g>
        <path className="path" d="M36 36q10 0 14-5" />
      </>
    ),
    f3t: (
      <>
        <rect className="ink" x="5" y="9" width="32" height="31" />
        <path className="ink" d="M6.6 10.6h28.8v27.8H6.6z" style={{ strokeWidth: 0.35 }} />
        <g transform="translate(3.6 10) scale(.44)">
          <Items items={items} />
        </g>
        {(['pdfFrame', 'pdfSettings', 'pdfList'] as const).map((key, i) => (
          <g key={key}>
            <rect x="41" y={11 + i * 10} width="4.6" height="4.6" rx="1" fill="var(--accent)" />
            <path d={`M42 ${13.4 + i * 10}l1 1 1.8-2.2`} stroke="#fff" strokeWidth="0.7" fill="none" />
            <text x="47.4" y={14.4 + i * 10} fontSize="3">
              {t(key)}
            </text>
          </g>
        ))}
      </>
    ),
    g1t: (
      <>
        {(
          [
            [2, '#EAF1FC', CYLINDER, 0.62, 'pneumatics'],
            [28, '#FBEFE8', 'oil.4-3-way-solenoid-valve-closed-centre', 0.4, 'hydraulics'],
            [54, '#EEF1F2', 'el.breaker-3-pole', 0.5, 'electrics'],
          ] as const
        ).map(([x, fill, part, k, name]) => (
          <g key={name}>
            <rect className="tile" x={x} y="9" width="24" height="31" rx="3" />
            <rect x={x + 1.6} y="10.6" width="20.8" height="20.4" rx="1.8" fill={fill} />
            <g transform={`translate(${x + 12} 20.8) scale(${k})`}>
              <Items items={partPaths(centred(part))} />
            </g>
            <text x={x + 12} y="36.8" textAnchor="middle" fontSize="3.4" fontWeight="600">
              {t(name)}
            </text>
          </g>
        ))}
        <Mouse x={20} y={25} />
      </>
    ),
    g2t: (
      <>
        <rect className="tile" x="48" y="4" width="28" height="42" rx="3" />
        <rect x="51" y="7" width="22" height="4" rx="1.2" fill="#e8edef" />
        {(
          [
            [CYLINDER, 51, 13, 0.3],
            [VALVE, 62.5, 13, 0.24],
            ['air.3-n-way-valve-configurable', 51, 23.5, 0.34],
            ['air.shuttle-valve-or', 62.5, 23.5, 0.4],
            ['air.compressed-air-supply', 51, 34, 0.55],
            ['air.one-way-flow-control-valve', 62.5, 34, 0.36],
          ] as const
        ).map(([part, x, y, k]) => (
          <g key={part}>
            <rect className="tile" x={x} y={y} width="10.5" height="9.5" rx="1.4" style={{ strokeWidth: 0.35 }} />
            <g transform={`translate(${x + 5.25} ${y + 4.75}) scale(${k})`}>
              <Items items={partPaths(centred(part))} />
            </g>
          </g>
        ))}
        <Items items={partPaths(place(CYLINDER, 20, 28))} ink="var(--accent)" />
        <path className="path" d="M50 16C42 10 34 13 28 21" />
        <Mouse x={23} y={28} />
      </>
    ),
    g3t: (
      <>
        <Items items={parts} />
        <path d={drawn} fill="none" stroke="var(--accent)" strokeWidth="0.8" />
        <circle className="glow" cx={end.x} cy={end.y} r="1.4" />
        <Mouse x={end.x + 0.4} y={end.y + 0.4} />
      </>
    ),
    g4t: (
      <>
        <g transform="translate(40 25) scale(1.4)">
          <Items items={partPaths(place('air.3-n-way-valve-configurable', 0, 0))} />
          <g className="plus">
            <path d="M-10 -5V5" />
            <circle cx="-10" cy="0" r="1.7" />
            <path className="cross" d="M-10.8 0h1.6M-10 -.8v1.6" />
          </g>
        </g>
        <Mouse x={27} y={26} />
      </>
    ),
    g5t: (
      <>
        <rect className="tile" x="8" y="5" width="64" height="40" />
        <path className="ink" d="M10 7H70V43H10zM40 27H70M40 32.3H70M40 37.6H70M40 27V43M55 32.3V37.6" />
        <Mouse x={58} y={34} />
      </>
    ),
    g7t: (
      <>
        <rect x="16" y="6" width="48" height="13" rx="3" fill="#0F6E4F" />
        <path d="M22 9.6l5.4 2.9-5.4 2.9z" fill="#fff" />
        <text x="44" y="14.2" textAnchor="middle" fontSize="5" fontWeight="700" fill="#fff">
          {t('simulation')}
        </text>
        <Mouse x={57} y={14} />
        <g transform="translate(40 35) scale(1.05)">
          <Items items={partPaths(place('el.pushbutton-make', 0, 0))} ink="#0F6E4F" />
        </g>
        <text x="44.6" y="36.4" fontSize="4.2" fontWeight="600">
          S1
        </text>
      </>
    ),
    g8t: (
      <>
        <g transform="translate(-14 -5) scale(1.25)">
          <Items items={partPaths(watched)} />
          <Items items={markItems(switches, watched)} />
          {out && <MarkHandle cylinder={watched} mark={out} active={false} />}
        </g>
        <Mouse x={68.4} y={21} />
      </>
    ),
    g9t: (
      <>
        <rect className="tile" x="24" y="3" width="46" height="28" />
        <rect className="tile" x="12" y="7" width="46" height="28" />
        <rect className="tile" x="12" y="38" width="15" height="6" rx="1.6" />
        <rect x="29" y="38" width="15" height="6" rx="1.6" fill="var(--accent)" />
        <text x="19.5" y="42.4" textAnchor="middle" fontSize="4">
          1
        </text>
        <text x="36.5" y="42.4" textAnchor="middle" fontSize="4" fill="#fff">
          2
        </text>
        <Mouse x={41} y={40} />
      </>
    ),
    g6t: (
      <>
        <path className="ink" d="M12 8h14l7 7v27H12zM26 8v7h7" />
        <text x="22.5" y="31" textAnchor="middle" fontSize="5.4" fontWeight="600">
          .pstn
        </text>
        <rect className="ink" x="40" y="8" width="32" height="27" />
        <path
          className="ink"
          d="M42 10h28v23H42zM57 27.5h13M57 30.2h13M63.5 27.5V33M57 27.5V33"
          style={{ strokeWidth: 0.35 }}
        />
        <g transform="translate(40.5 9) scale(.36)">
          <Items items={items} />
        </g>
        <text x="56" y="41.6" textAnchor="middle" fontSize="4.6" fontWeight="600">
          PDF
        </text>
      </>
    ),
    g10t: (
      <g transform="translate(6 1) scale(1.15)">
        <Items items={wired} />
      </g>
    ),
    l1t: (
      <>
        {(
          [
            [20, 3.4],
            [50, 6.4],
          ] as const
        ).map(([x, size]) => (
          <g key={x}>
            <Items items={partPaths(place('el.pushbutton-make', x, 25))} />
            <text x={x + 2} y={25 + size / 3} fontSize={size} fontWeight="600">
              S1
            </text>
          </g>
        ))}
        <path className="path" d="M31 25h8" />
      </>
    ),
    e5t: (
      <>
        <g transform="translate(-20 -12.5) scale(1.5)">
          <Items items={marked} />
        </g>
        {/* only the wires are shown, without a piece of the breakers at their ends */}
        <path d="M0 0H80V9H0zM0 41H80V50H0z" fill="#fff" />
      </>
    ),
    e6t: (
      <>
        {[2, 42].map((x) => (
          <rect key={x} className="tile" x={x} y="6" width="36" height="38" rx="2" />
        ))}
        <g transform="scale(.8)">
          <Items items={continued} />
        </g>
        <text x="29.6" y="18.6" textAnchor="middle" fontSize="3.6" fontWeight="600">
          S1
        </text>
        <text x="50.4" y="18.6" textAnchor="middle" fontSize="3.6" fontWeight="600">
          S1
        </text>
        <path className="path" d="M30 32q10 7 20 0" />
      </>
    ),
    g11t: (
      <>
        <path
          className="ink"
          d="M20 10v13h48V10zM20 28v13h48V28zM32 10v13M44 10v13M56 10v13M32 28v13M44 28v13M56 28v13"
          style={{ strokeWidth: 0.25 }}
        />
        <path className="ink" d="M20 23L32 10H44L56 23H68M20 41H32L44 28L56 41H68" />
        <text x="13" y="18" textAnchor="middle" fontSize="4.4" fontWeight="600">
          1A
        </text>
        <text x="13" y="36" textAnchor="middle" fontSize="4.4" fontWeight="600">
          2A
        </text>
      </>
    ),
    g12t: (
      <>
        <rect className="path" x="3" y="6" width="42" height="38" rx="1" />
        <g transform="translate(-1.5 9) scale(.72)">
          <Items items={items} />
        </g>
        <path className="path" d="M47 25h7" />
        <rect className="tile" x="56" y="10" width="21" height="30" rx="3" />
        <g transform="translate(55.3 17.5) scale(.33)">
          <Items items={items} />
        </g>
        <Mouse x={69} y={33} />
      </>
    ),
  };
};

/** The picture has the name of the title, or its own one */
type Step = readonly [title: MessageKey, text: MessageKey, picture?: MessageKey];

/** The topics on the left and the steps of each one. The last topic is the list of keys */
const TOPICS: readonly { readonly title: MessageKey; readonly lead: MessageKey; readonly steps: readonly Step[] }[] = [
  {
    title: 'guideTitle',
    lead: 'guideLead',
    steps: [
      ['g1t', 'g1'],
      ['g2t', 'g2'],
      ['g3t', 'g3'],
      ['g4t', 'g4'],
      ['l2t', 'l2'],
      ['l1t', 'l1'],
      ['g7t', 'g7'],
      ['e6t', 'e6'],
      ['g6t', 'g6'],
    ],
  },
  {
    title: 'topicValve',
    lead: 'topicValveLead',
    steps: [
      ['v1t', 'v1', 'g4t'],
      ['v2t', 'v2'],
      ['v3t', 'v3'],
      ['v4t', 'v4'],
    ],
  },
  {
    title: 'topicCylinder',
    lead: 'topicCylinderLead',
    steps: [
      ['c1t', 'c1'],
      ['g8t', 'g8'],
      ['c3t', 'c3'],
    ],
  },
  {
    title: 'electrics',
    lead: 'topicElectricLead',
    steps: [
      ['e1t', 'e1'],
      ['e2t', 'e2'],
      ['v4t', 'v4'],
      ['e4t', 'e4'],
      ['g10t', 'g10'],
      ['e5t', 'e5'],
      ['e6t', 'e6'],
      ['g9t', 'g9'],
    ],
  },
  {
    title: 'grafcet',
    lead: 'topicGrafcetLead',
    steps: [
      ['r1t', 'r1'],
      ['r2t', 'r2'],
      ['r3t', 'r3'],
      ['r4t', 'r4'],
      ['r5t', 'r5'],
    ],
  },
  {
    title: 'topicLogic',
    lead: 'topicLogicLead',
    steps: [
      ['w1t', 'w1'],
      ['w2t', 'w2'],
      ['w3t', 'w3'],
      ['w4t', 'w4'],
      ['w6t', 'w6'],
      ['w5t', 'w5'],
      ['w7t', 'w7'],
    ],
  },
  {
    title: 'simulation',
    lead: 'topicRunLead',
    steps: [
      ['g7t', 'g7'],
      ['s2t', 's2'],
      ['s3t', 's3'],
      ['g11t', 'g11'],
    ],
  },
  {
    title: 'topicFile',
    lead: 'topicFileLead',
    steps: [
      ['g6t', 'g6'],
      ['g5t', 'g5'],
      ['f3t', 'f3'],
      ['g12t', 'g12'],
    ],
  },
];

export const Guide = () => {
  const t = useT();
  const lang = useLang();
  const drawn = useMemo(() => pictures(example(), t, lang), [t, lang]);
  const [at, setAt] = useState(0);
  const topic = TOPICS[at];
  return (
    <div className="page">
      <Top title={t('howToUse')} />
      <main className="guide">
        <nav aria-label={t('topics')}>
          {[...TOPICS.map((x) => x.title), 'hotkeys' as const].map((title, i) => (
            <button key={title} type="button" aria-current={i === at ? 'page' : undefined} onClick={() => setAt(i)}>
              {t(title)}
            </button>
          ))}
        </nav>
        {topic ? (
          <section>
            <h1>{t(topic.title)}</h1>
            <p className="lead">{t(topic.lead)}</p>
            <ol className="steps">
              {topic.steps.map(([title, text, picture], i) => (
                <li key={title}>
                  <svg viewBox="0 0 80 50" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                    {drawn[picture ?? title]}
                  </svg>
                  <h2>
                    <span>{i + 1}</span> {t(title)}
                  </h2>
                  <p>{t(text)}</p>
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <section>
            <h1>{t('hotkeys')}</h1>
            <HotkeyTable />
          </section>
        )}
      </main>
    </div>
  );
};
