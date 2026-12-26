import { produce } from 'immer';
import { type ReactNode, useMemo } from 'react';
import { groups, partsOfGroup } from '../catalog/index.ts';
import type { MessageKey } from '../i18n/index.ts';
import { drawScheme, partPaths } from '../scheme/draw.ts';
import { addPart, connect } from '../scheme/ops.ts';
import { emptyScheme } from '../scheme/scheme.ts';
import type { PlacedPart, Scheme } from '../scheme/types.ts';
import { HotkeyTable } from './dialogs.tsx';
import { LangSelect } from './Header.tsx';
import { Items } from './Items.tsx';
import { PartSymbol } from './Library.tsx';
import { goTo, useEditor } from './store.ts';
import { useLang, useT } from './t.ts';

const Top = ({ title }: { readonly title: string }) => {
  const t = useT();
  const back = useEditor((s) => s.back);
  return (
    <header className="top">
      <button type="button" className="logo" onClick={() => goTo('start')}>
        PistonPad
      </button>
      <span className="section">{title}</span>
      <span className="space" />
      <LangSelect />
      <button type="button" className="return" onClick={() => goTo(back)}>
        {t(back === 'editor' ? 'guideBack' : 'backToStart')}
      </button>
    </header>
  );
};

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

/** A small real scheme, so the pictures always look like the program */
const example = (): Scheme =>
  produce(emptyScheme('pneumatic', '', 'en'), (s) => {
    const c = addPart(s, CYLINDER, { x: 40, y: 12.5 });
    const v = addPart(s, VALVE, { x: 32.5, y: 35 });
    connect(s, { part: v, port: '4' }, { part: c, port: 'cap' });
    connect(s, { part: v, port: '2' }, { part: c, port: 'rod' });
  });

const Mouse = ({ x, y }: { readonly x: number; readonly y: number }) => (
  <path className="mouse" d={`M${x} ${y}v7l1.7-1.6 1.2 2.8 1.3-.6-1.2-2.7h2.3z`} />
);

const pictures = (scheme: Scheme): Readonly<Record<string, ReactNode>> => {
  const items = drawScheme(scheme, { lang: 'en', names: true, portLabels: false, frame: false, today: new Date() });
  return {
    g1t: (
      <>
        <rect className="tile" x="6" y="12" width="32" height="26" rx="3" />
        <rect className="tile" x="42" y="12" width="32" height="26" rx="3" />
        <g transform="translate(22 25) scale(.8)">
          <Items items={partPaths(place(CYLINDER, 0, 0))} />
        </g>
        <g transform="translate(58 25) scale(.72)">
          <Items items={partPaths(place('oil.4-3-way-solenoid-valve-closed-centre', 0, 0))} />
        </g>
        <Mouse x={29} y={30} />
      </>
    ),
    g2t: (
      <>
        <rect className="tile" x="50" y="6" width="26" height="38" rx="3" />
        <g transform="translate(63 15) scale(.55)">
          <Items items={partPaths(place(CYLINDER, 0, 0))} />
        </g>
        <g transform="translate(63 32) scale(.42)">
          <Items items={partPaths(place(VALVE, 0, 0))} />
        </g>
        <Items items={partPaths(place(CYLINDER, 20, 28))} ink="var(--accent)" />
        <path className="path" d="M54 15C44 10 34 14 27 21" />
        <Mouse x={26} y={29} />
      </>
    ),
    g3t: (
      <>
        <Items items={items} />
        <circle className="glow" cx="32.5" cy="17.5" r="1.4" />
        <Mouse x={33} y={18} />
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
    g6t: (
      <>
        <path className="ink" d="M14 9h14l7 7v26H14zM28 9v7h7" />
        <text x="24.5" y="32" textAnchor="middle" fontSize="6" fontWeight="600">
          .pstn
        </text>
        <path className="ink" d="M45 9h14l7 7v26H45zM59 9v7h7" />
        <text x="55.5" y="32" textAnchor="middle" fontSize="6" fontWeight="600">
          PDF
        </text>
      </>
    ),
  };
};

const STEPS: readonly (readonly [MessageKey, MessageKey])[] = [
  ['g1t', 'g1'],
  ['g2t', 'g2'],
  ['g3t', 'g3'],
  ['g4t', 'g4'],
  ['g5t', 'g5'],
  ['g6t', 'g6'],
];

export const Guide = () => {
  const t = useT();
  const drawn = useMemo(() => pictures(example()), []);
  return (
    <div className="page">
      <Top title={t('howToUse')} />
      <main>
        <h1>{t('guideTitle')}</h1>
        <p className="lead">{t('guideLead')}</p>
        <ol className="steps">
          {STEPS.map(([title, text], i) => (
            <li key={title}>
              <svg viewBox="0 0 80 50" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                {drawn[title]}
              </svg>
              <h2>
                <span>{i + 1}</span> {t(title)}
              </h2>
              <p>{t(text)}</p>
            </li>
          ))}
        </ol>
        <h1>{t('hotkeys')}</h1>
        <HotkeyTable />
      </main>
    </div>
  );
};

/** Every symbol with its names: a check sheet for the catalog */
export const PartsPage = () => {
  const t = useT();
  const lang = useLang();
  return (
    <div className="page white">
      <Top title={t('allParts')} />
      <main>
        {(['pneumatic', 'hydraulic', 'electric'] as const).map((domain) => {
          const own = groups.filter((g) => g.domain === domain);
          const count = own.reduce((n, g) => n + partsOfGroup(g.id).length, 0);
          return (
            <section key={domain}>
              <h1>
                {t(domain === 'pneumatic' ? 'pneumatics' : domain === 'hydraulic' ? 'hydraulics' : 'electrics')}{' '}
                <small>{t('partsCount', count)}</small>
              </h1>
              {own.map((g) => (
                <div key={g.id}>
                  <h2>{g.names[lang]}</h2>
                  <ul className="all-parts">
                    {partsOfGroup(g.id).map((p) => (
                      <li key={p.id}>
                        <PartSymbol part={p} />
                        <span>{p.names[lang]}</span>
                        {lang !== 'en' && <small lang="en">{p.names.en}</small>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          );
        })}
      </main>
    </div>
  );
};
