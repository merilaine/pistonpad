import type { LogoProblem, LogoReport } from '../../files/logo.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Dialog } from '../common/Dialog.tsx';
import { openProgram, setDialog, useEditor } from '../state/editor.ts';
import { chooseLogo } from '../state/hotkeys.ts';
import { useLogo } from '../state/logo.ts';
import { startRun } from '../state/run.ts';
import { useT } from '../state/text.ts';

const close = (): void => setDialog(null);

const WHY: Readonly<Record<LogoProblem, MessageKey>> = {
  locked: 'logoLocked',
  broken: 'logoBroken',
  empty: 'logoEmpty',
};
const STEPS: Readonly<Partial<Record<LogoProblem, readonly MessageKey[]>>> = {
  locked: ['logoLocked1', 'logoLocked2', 'logoLocked3'],
};

/** Why the file could not be opened, and what to do in LOGO!Soft Comfort */
const Failed = ({ problem }: { readonly problem: LogoProblem }) => {
  const t = useT();
  return (
    <>
      <p>{t(WHY[problem])}</p>
      {STEPS[problem] && (
        <ol className="logo-steps">
          {STEPS[problem].map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ol>
      )}
      {problem === 'locked' && <p className="faint">{t('logoCopy')}</p>}
      <div className="dialog-end">
        <button type="button" onClick={close}>
          {t('close')}
        </button>
        <button type="button" className="main" onClick={chooseLogo}>
          {t('logoOther')}
        </button>
      </div>
    </>
  );
};

/** What came over, and what the user has to compare himself */
const Opened = ({ report }: { readonly report: LogoReport }) => {
  const t = useT();
  const module = useEditor((s) => s.circuit.parts.find((p) => p.program)?.id);
  const notes = (
    [
      ['logoOpened', report.opened],
      ['logoForeign', report.foreign],
      ['logoUnread', report.unread],
      ['logoKept', report.kept],
    ] as const satisfies readonly (readonly [MessageKey, readonly string[]])[]
  ).filter(([, names]) => names.length > 0);
  return (
    <>
      <p>{t('logoCounts', report.blocks, report.wires, report.inputs, report.outputs)}</p>
      {report.isLadder && <p>{t('logoLadder')}</p>}
      <p>{t('logoStand')}</p>
      {notes.map(([key, names]) => (
        <section key={key} className="logo-note">
          <p>{t(key)}</p>
          <ul>
            {names.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      ))}
      {report.lost > 0 && <p className="warning">{t('logoLost', report.lost)}</p>}
      <p className="faint">{t('logoCompare')}</p>
      <div className="dialog-end">
        <button
          type="button"
          onClick={() => {
            close();
            if (module) openProgram(module);
          }}
        >
          {t('programShow')}
        </button>
        <button
          type="button"
          className="main"
          data-first
          onClick={() => {
            close();
            startRun();
          }}
        >
          {t('simulation')}
        </button>
      </div>
    </>
  );
};

export const LogoWindow = () => {
  const { name, report, problem } = useLogo();
  if (!report && !problem) return null;
  return (
    <Dialog title={name} onClose={close}>
      {problem ? <Failed problem={problem} /> : report && <Opened report={report} />}
    </Dialog>
  );
};
