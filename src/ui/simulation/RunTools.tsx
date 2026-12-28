import { formatNumber } from '../../circuit/labels.ts';
import { Icon } from '../common/Icon.tsx';
import { useKeyNames } from '../state/keys.ts';
import { usePrefs } from '../state/prefs.ts';
import { runStep, SPEEDS, setSpeed, toggleDiagram, togglePause, useRun } from '../state/run.ts';
import { useLang, useT } from '../state/text.ts';

/** Pause, speed and time: they stand in place of the drawing tools */
export const RunTools = () => {
  const t = useT();
  const keyName = useKeyNames();
  const lang = useLang();
  const paused = useRun((s) => s.paused);
  const stepping = useRun((s) => s.stepping);
  const diagram = usePrefs((s) => s.diagram);
  const speed = useRun((s) => s.speed);
  const tenths = useRun((s) => Math.floor((s.frame?.time ?? 0) * 10));
  return (
    <div className="tools wide run-tools">
      <button type="button" title={keyName('P')} aria-pressed={paused} onClick={togglePause}>
        <Icon name={paused ? 'play' : 'pause'} solid={paused} size={18} />
        {t(paused ? 'resume' : 'pause')}
      </button>
      <button
        type="button"
        title={`${t('step')} (${keyName('N')}): ${t('keyStep')}`}
        aria-pressed={stepping}
        onClick={runStep}
      >
        <Icon name="step" size={18} />
        {t('step')}
      </button>
      <button type="button" title={keyName('D')} aria-pressed={diagram} onClick={toggleDiagram}>
        <Icon name="diagram" size={18} />
        {t('diagram')}
      </button>
      <span className="speed">
        {t('speed')}
        {/* biome-ignore lint/a11y/useSemanticElements: buttons that choose one speed */}
        <span className="switch" role="group" aria-label={t('speed')}>
          {SPEEDS.map((s) => (
            <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)}>
              {formatNumber(s, lang)}×
            </button>
          ))}
        </span>
      </span>
      <span className="clock">
        {t('time')}{' '}
        <b>
          {(tenths / 10).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}{' '}
          {{ en: 's', ru: 'с', et: 's' }[lang]}
        </b>
      </span>
    </div>
  );
};
