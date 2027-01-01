import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ParamDef } from '../../blocks/index.ts';
import { RUNNING } from '../../circuit/colours.ts';
import { commentItems } from '../../circuit/comments.ts';
import { elementBox, ladderItems, ladderSize, powered } from '../../circuit/ladder.ts';
import { isStrip, pageFor } from '../../circuit/ladderColumns.ts';
import {
  blockBox,
  defOf,
  isFlag,
  modulesOf,
  nameOfBlock,
  pinPlaces,
  programBox,
  wiresTo,
} from '../../circuit/logic.ts';
import { blockItems, carriesNumber, dotPath, LOGIC_LINE_MM, terminalNames, wayPath } from '../../circuit/logicDraw.ts';
import { branchPoints, routeProgram } from '../../circuit/logicRoute.ts';
import { namesIn, runningLines } from '../../circuit/logicText.ts';
import { INK } from '../../circuit/shapes.ts';
import type { Ladder, LogicBlock, LogicProgram, PlacedPart } from '../../circuit/types.ts';
import type { Box, Point } from '../../geometry.ts';
import type { Lang } from '../../i18n/lang.ts';
import { isPressable, logicKey, staysPressed } from '../../simulation/logic.ts';
import type { ProgramNow } from '../../simulation/types.ts';
import { CommentSigns } from '../comments/CommentSigns.tsx';
import { blockSigns } from '../comments/signs.ts';
import { Icon } from '../common/Icon.tsx';
import { Items } from '../common/Items.tsx';
import { SizeEdge } from '../common/SizeEdge.tsx';
import { windowOf } from '../common/windowOf.ts';
import { OutsideButton, useIsOutside } from '../outside/OutsideButton.tsx';
import { useEditor } from '../state/editor.ts';
import { useLogic } from '../state/logic.ts';
import { PROGRAM_LEAST, PROGRAM_MOST, PROGRAM_PCT, setPrefs, usePrefs } from '../state/prefs.ts';
import { useRun } from '../state/run.ts';
import { useLang, useT } from '../state/text.ts';
import { LadderSwitch, useLadder } from './LadderSwitch.tsx';
import { WirePath } from './WirePath.tsx';
import { useZoomPaper } from './zoomPaper.ts';

/** Pixels for a millimetre: smaller words cannot be read */
const READABLE = 1.7;

/** A button of the module or a switch inside the program: pressed right on its block */
const PressPlace = ({
  module,
  block,
  box = blockBox(block),
}: {
  readonly module: PlacedPart;
  readonly block: LogicBlock;
  readonly box?: Box;
}) => {
  const mode = usePrefs((s) => s.buttonsMode);
  const simulation = useRun((s) => s.simulation);
  const isHeld = useRef(false);
  const key = logicKey(module.id, block);
  const down = (): void => {
    if (mode === 'press' || staysPressed(block) || simulation?.isLatched(key, 'main'))
      return simulation?.toggle(key, 'main');
    isHeld.current = true;
    simulation?.press(key, 'main', true);
  };
  const up = (): void => {
    if (isHeld.current) simulation?.press(key, 'main', false);
    isHeld.current = false;
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: a place in a drawing cannot be an HTML button
    <rect
      role="button"
      tabIndex={0}
      aria-label={block.note || nameOfBlock(block)}
      className="press-place"
      x={box.x0 - 1}
      y={box.y0 - 1}
      width={box.x1 - box.x0 + 2}
      height={box.y1 - box.y0 + 2}
      rx="1.5"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        down();
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={(e) => {
        if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        e.stopPropagation();
        down();
      }}
      onKeyUp={up}
      onBlur={up}
    />
  );
};

/** Settings that can change while the program works. The number of inputs needs a stop */
export const liveParams = (block: LogicBlock): readonly ParamDef[] =>
  defOf(block).params.filter((p) => p.id !== 'pins' && p.kind !== 'block');

/** A block with settings: a click opens them beside the sheet */
const PickPlace = ({
  module,
  block,
  box = blockBox(block),
}: {
  readonly module: PlacedPart;
  readonly block: LogicBlock;
  readonly box?: Box;
}) => {
  const t = useT();
  const isPicked = useLogic((s) => s.picked?.block === block.id);
  const pick = (): void => useLogic.setState({ picked: isPicked ? null : { module: module.id, block: block.id } });
  return (
    // biome-ignore lint/a11y/useSemanticElements: a place in a drawing cannot be an HTML button
    <rect
      role="button"
      tabIndex={0}
      aria-label={t('liveSettings', nameOfBlock(block))}
      aria-pressed={isPicked}
      className="pick-place"
      x={box.x0 - 1}
      y={box.y0 - 1}
      width={box.x1 - box.x0 + 2}
      height={box.y1 - box.y0 + 2}
      rx="1.5"
      onClick={pick}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        pick();
      }}
    />
  );
};

/** Where everything lies: it changes only with the program */
interface Drawn {
  readonly ways: ReadonlyMap<string, readonly Point[]>;
  readonly dots: readonly Point[];
  readonly names: ReadonlyMap<string, string>;
  readonly box: Box | undefined;
}

/** All that can be seen of a running program, as one text: signals, times and numbers of its blocks */
const looksOf = (program: LogicProgram, now: ProgramNow | undefined): string =>
  now ? `${now.works}${program.blocks.map((b) => `${Number(now.isOn(b.id))}${now.reading(b.id) ?? ''}`).join()}` : '';

interface PictureProps {
  readonly module: PlacedPart;
  readonly program: LogicProgram;
  readonly ladder: Ladder | undefined;
  readonly drawn: Drawn;
  readonly lang: Lang;
  readonly now: ProgramNow | undefined;
  readonly looks: string;
}

/** Blocks and lines with their signals. It is drawn anew only when something looks different, not for every picture */
const Picture = memo(
  ({ module, program, ladder, drawn, lang, now }: PictureProps) => {
    const { ways, names } = drawn;
    const isOn = (id: string): boolean => (now?.works && now.isOn(id)) || false;
    /** For the values inside a text: "B3" is a time or a number, "I1" is 0 or 1 */
    const currentOf = (name: string): string | undefined => {
      const block = program.blocks.find((b) => nameOfBlock(b) === name);
      if (!block || !now) return undefined;
      const reading = now.reading(block.id);
      return reading === undefined ? String(Number(isOn(block.id))) : runningLines(block, reading, lang, () => '')[0];
    };
    return ladder ? (
      <RunningLadder module={module} program={program} ladder={ladder} now={now} currentOf={currentOf} />
    ) : (
      <>
        {program.wires
          // lines with a signal lie over the others
          .toSorted((a, b) => Number(isOn(a.from)) - Number(isOn(b.from)))
          .map((wire) => (
            <WirePath
              key={wire.id}
              d={wayPath(ways.get(wire.id) ?? [])}
              isNumber={carriesNumber(program, wire)}
              ink={isOn(wire.from) ? RUNNING.current : INK}
              width={isOn(wire.from) ? 0.7 : LOGIC_LINE_MM}
            />
          ))}
        {drawn.dots.map((p) => {
          const lit = program.wires.some(
            (q) => isOn(q.from) && ways.get(q.id)?.some((r) => r.x === p.x && r.y === p.y),
          );
          return <path key={`${p.x}/${p.y}`} d={dotPath(p)} fill={lit ? RUNNING.current : INK} />;
        })}
        {program.blocks.map((b) => (
          <Items
            key={b.id}
            items={blockItems(b, {
              lang,
              nameOf: namesIn(program),
              wired: names.get(nameOfBlock(b)),
              joined: new Set(isFlag(b.type) && wiresTo(program, b.id).size === 0 ? ['1'] : pinned(program, b)),
              ...(isOn(b.id) ? { fill: RUNNING.coil } : {}),
              reading: now?.reading(b.id),
              readingInk: RUNNING.current,
              isShown: b.type === 'TEXT' && isOn(b.id),
              currentOf,
            })}
          />
        ))}
        {program.blocks
          .filter((b) => !isPressable(b) && liveParams(b).length > 0)
          .map((b) => (
            <PickPlace key={b.id} module={module} block={b} />
          ))}
        {program.blocks.filter(isPressable).map((b) => (
          <PressPlace key={b.id} module={module} block={b} />
        ))}
        <Items items={program.blocks.flatMap((b) => commentItems(b))} />
        <CommentSigns signs={blockSigns(program.blocks)} />
      </>
    );
  },
  // "now" is another object every time: what it says is in "looks"
  (a, b) =>
    a.looks === b.looks &&
    a.module === b.module &&
    a.program === b.program &&
    a.ladder === b.ladder &&
    a.drawn === b.drawn &&
    a.lang === b.lang,
);

/** The program beside the running sheet: a signal 1 is green, the times run inside the blocks */
export const RunningProgram = () => {
  const t = useT();
  const lang = useLang();
  const circuit = useEditor((s) => s.circuit);
  const shown = useLogic((s) => s.shown);
  const modules = useMemo(() => modulesOf(circuit).filter((p) => p.program?.blocks.length), [circuit]);
  const module = modules.find((p) => p.id === shown) ?? modules[0];
  const now = useRun((s) => s.frame?.parts.get(module?.id ?? '')?.program);
  // the program is asked anew for every picture
  useRun((s) => s.frame);
  const isOut = useIsOutside();
  const isShown = usePrefs((s) => s.programPanel) || isOut;
  const [room, setRoom] = useState({ width: 560, height: 400 });
  const pct = usePrefs((s) => s.programPct);
  const program = module?.program;
  const strip = useLadder(program);
  const inColumns = usePrefs((s) => s.ladderColumns);
  // side by side as many columns as can still be read
  const ladder = useMemo(
    () => (strip && inColumns && isStrip(strip) ? pageFor(strip, (room.width - 34) / READABLE) : strip),
    [strip, inColumns, room.width],
  );
  const drawn = useMemo((): Drawn | undefined => {
    if (!program || !module) return undefined;
    if (ladder) {
      const { widthMm, heightMm } = ladderSize(ladder);
      const box = { x0: 14, y0: 9, x1: widthMm - 14, y1: heightMm - 26 };
      return { ways: new Map<string, Point[]>(), dots: [], names: new Map<string, string>(), box };
    }
    const ways = routeProgram(program);
    return { ways, dots: branchPoints(program, ways), names: terminalNames(circuit, module), box: programBox(program) };
  }, [program, module, circuit, ladder]);
  const wide = drawn?.box ? drawn.box.x1 - drawn.box.x0 + 16 : 100;
  const high = drawn?.box ? drawn.box.y1 - drawn.box.y0 + 29 : 100;
  const byWidth = Math.max(READABLE, (room.width - 34) / wide);
  // in a window of its own the whole program is seen at once, unless it is so large that nobody could read it
  const whole = Math.min(6, (room.width - 34) / wide, (room.height - 20) / high);
  const fitted = isOut && whole >= READABLE ? whole : Math.min(isOut ? 2.4 : 3.6, byWidth);
  const { scale, zoom, paper, setPaper } = useZoomPaper(fitted);
  useLayoutEffect(() => {
    if (!paper) return;
    const measure = (): void =>
      setRoom((was) => {
        const { offsetWidth: width, offsetHeight: height } = paper;
        return Math.abs(width - was.width) + Math.abs(height - was.height) > 8 ? { width, height } : was;
      });
    measure();
    const watch = new (windowOf(paper).ResizeObserver)(measure);
    watch.observe(paper);
    return () => watch.disconnect();
  }, [paper]);
  if (!program || !module || !drawn?.box) return null;
  if (!isShown)
    return (
      <button type="button" className="program-show" onClick={() => setPrefs({ programPanel: true })}>
        <Icon name="logic" size={17} />
        <span>{t('programOf', module.name)}</span>
      </button>
    );
  const { box } = drawn;
  const [x, y] = [box.x0 - 8, box.y0 - 9];
  const [w, h] = [box.x1 - x + 8, box.y1 - y + 20];
  return (
    <>
      <section
        className="run-chart run-program"
        style={isOut ? undefined : { flexBasis: `${pct}%` }}
        aria-label={t('programOf', module.name)}
      >
        <div className="run-program-top">
          {modules.length > 1 ? (
            <span role="tablist" aria-label={t('programs')}>
              {modules.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={p.id === module.id}
                  onClick={() => useLogic.setState({ shown: p.id })}
                >
                  {p.name}
                </button>
              ))}
            </span>
          ) : (
            <b>{t('programOf', module.name)}</b>
          )}
          <LadderSwitch program={program} hasRoom={isOut} />
          <span>
            <button type="button" aria-label={t('zoomOut')} title={t('zoomOutWheel')} onClick={() => zoom(0.8)}>
              −
            </button>
            <button type="button" aria-label={t('zoomIn')} title={t('zoomInWheel')} onClick={() => zoom(1.25)}>
              +
            </button>
            <OutsideButton kind="program" />
            {!isOut && (
              <button
                type="button"
                aria-label={t('programHide')}
                title={t('programHide')}
                onClick={() => setPrefs({ programPanel: false })}
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </span>
        </div>
        {now && !now.works && <p className="no-power">{t('moduleNoPower', module.name)}</p>}
        <div ref={setPaper} className="run-chart-paper">
          <svg
            viewBox={`${x} ${y} ${w} ${h}`}
            width={w * scale}
            height={h * scale}
            strokeLinejoin="round"
            strokeLinecap="round"
            role="img"
            aria-label={t('programOf', module.name)}
          >
            <Picture
              module={module}
              program={program}
              ladder={ladder}
              drawn={drawn}
              lang={lang}
              now={now}
              looks={looksOf(program, now)}
            />
          </svg>
        </div>
      </section>
      {!isOut && (
        <SizeEdge
          label={t('dragProgram')}
          axis="x"
          value={pct}
          min={PROGRAM_LEAST}
          max={PROGRAM_MOST}
          step={3}
          valueAt={({ clientX }, edge) => {
            const area = edge.parentElement?.getBoundingClientRect();
            return area ? ((clientX - area.left) / area.width) * 100 : PROGRAM_PCT;
          }}
          onChange={(programPct) => setPrefs({ programPct })}
          onReset={() => setPrefs({ programPct: PROGRAM_PCT })}
        />
      )}
    </>
  );
};

/** The contacts and coils of a ladder diagram: the current is green where it flows */
const RunningLadder = ({
  module,
  program,
  ladder,
  now,
  currentOf,
}: {
  readonly module: PlacedPart;
  readonly program: LogicProgram;
  readonly ladder: Ladder;
  readonly now: ProgramNow | undefined;
  readonly currentOf: (name: string) => string | undefined;
}) => {
  const lang = useLang();
  const picked = useLogic((s) => s.picked?.block);
  const works = now?.works ?? false;
  const isOn = (id: string): boolean => (works && now?.isOn(id)) || false;
  const blocks = new Map(program.blocks.map((b) => [b.id, b]));
  return (
    <>
      <Items
        items={ladderItems(program, ladder, {
          lang,
          chosen: new Set(picked ? [picked] : []),
          live: {
            colour: RUNNING.current,
            fill: RUNNING.coil,
            power: powered(ladder, isOn, works),
            isOn,
            reading: (id) => now?.reading(id),
            currentOf,
          },
        })}
      />
      {ladder.elements.map((e) => {
        const block = blocks.get(e.block);
        if (!block) return null;
        if (isPressable(block)) return <PressPlace key={e.id} module={module} block={block} box={elementBox(e)} />;
        return e.kind === 'box' && liveParams(block).length > 0 ? (
          <PickPlace key={e.id} module={module} block={block} box={elementBox(e)} />
        ) : null;
      })}
    </>
  );
};

const pinned = (program: Parameters<typeof wiresTo>[0], b: LogicBlock): string[] => {
  const wires = wiresTo(program, b.id);
  return pinPlaces(b)
    .map((p) => p.id)
    .filter((p) => wires.has(p));
};
