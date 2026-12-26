import { formatNumber } from '../../circuit/labels.ts';
import { PRESSURE_UNITS, pressureName } from '../../circuit/units.ts';
import type { MessageKey } from '../../i18n/index.ts';
import { Choice } from '../common/Choice.tsx';
import { Dialog } from '../common/Dialog.tsx';
import { PressureInput } from '../common/PressureInput.tsx';
import { change, setDialog, useEditor } from '../state/editor.ts';
import { type Prefs, setPrefs, usePrefs } from '../state/prefs.ts';
import { useT } from '../state/text.ts';

const close = (): void => setDialog(null);

const CONNECT: readonly (readonly [Prefs['connect'], MessageKey, MessageKey, string])[] = [
  ['both', 'connectBoth', 'connectBothText', 'M10 34h26V12h26'],
  ['hold', 'connectHold', 'connectHoldText', 'M10 34h26V12h20'],
  ['click', 'connectClick', 'connectClickText', 'M10 34h26V12h26'],
];

/** Ports lie on a grid of 2,5 mm: the other steps fit into it */
const GRIDS = [1.25, 2.5, 5, 10] as const;

/** What is written on the sheet and can be hidden. The menu "View" has the same */
const SHOWN = ['grid', 'portNumbers', 'partNames', 'pathNumbers', 'contactTables'] as const;

export const SettingsWindow = () => {
  const t = useT();
  const prefs = usePrefs();
  const pressure = useEditor((s) => s.circuit.settings.pressureBar);
  const hasPressure = useEditor((s) => s.circuit.domain !== 'electric');
  return (
    <Dialog title={t('settings').replace('…', '')} onClose={close}>
      <h3 id="how">{t('howToConnect')}</h3>
      <div className="cards" role="radiogroup" aria-labelledby="how">
        {CONNECT.map(([id, name, text, d]) => (
          <label key={id} className="card">
            <svg
              width="72"
              height="46"
              viewBox="0 0 72 46"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              aria-hidden="true"
            >
              <path d={d} strokeDasharray={id === 'click' ? '5 4' : undefined} />
              <circle cx="10" cy="34" r="4.5" fill="currentColor" stroke="none" />
              <circle cx="62" cy="12" r="4.5" fill={id === 'hold' ? '#fff' : 'currentColor'} />
            </svg>
            <span>
              <input
                type="radio"
                name="connect"
                checked={prefs.connect === id}
                onChange={() => setPrefs({ connect: id })}
              />
              {t(name)}
            </span>
            <small>{t(text)}</small>
          </label>
        ))}
      </div>
      {hasPressure && (
        <>
          <h3>{t('pressure')}</h3>
          <div className="fields">
            <PressureInput
              label="circuitPressure"
              value={pressure}
              onChange={(v) =>
                change((s) => {
                  s.settings.pressureBar = v;
                }, 'pressure')
              }
            />
            <div className="field">
              {t('pressureUnit')}
              <Choice
                label={t('pressureUnit')}
                value={prefs.pressureUnit}
                options={PRESSURE_UNITS.map((u) => ({ value: u, label: pressureName(u, prefs.lang) }))}
                onChange={(pressureUnit) => setPrefs({ pressureUnit })}
              />
            </div>
          </div>
        </>
      )}
      <h3>{t('sheet')}</h3>
      <label className="check">
        <input type="checkbox" checked={prefs.snap} onChange={(e) => setPrefs({ snap: e.target.checked })} />
        {t('snapToGrid')}
      </label>
      <div className="fields">
        <div className="field">
          {t('gridStep')}
          <Choice
            label={t('gridStep')}
            value={String(prefs.gridMm)}
            options={GRIDS.map((g) => ({ value: String(g), label: formatNumber(g, prefs.lang) }))}
            onChange={(g) => setPrefs({ gridMm: Number(g) })}
          />
        </div>
      </div>
      <h3>{t('showOnSheet')}</h3>
      <div className="checks">
        {SHOWN.map((key) => (
          <label key={key} className="check">
            <input type="checkbox" checked={prefs[key]} onChange={(e) => setPrefs({ [key]: e.target.checked })} />
            {t(key)}
          </label>
        ))}
      </div>
      <h3>{t('library')}</h3>
      {/* biome-ignore lint/a11y/useSemanticElements: two buttons that move the library */}
      <div className="switch narrow" role="group" aria-label={t('library')}>
        {(['left', 'right'] as const).map((side) => (
          <button
            key={side}
            type="button"
            aria-pressed={prefs.librarySide === side}
            onClick={() => setPrefs({ librarySide: side })}
          >
            {t(side === 'left' ? 'onTheLeft' : 'onTheRight')}
          </button>
        ))}
      </div>
      <div className="dialog-end">
        <button type="button" className="main" onClick={close}>
          {t('done')}
        </button>
      </div>
    </Dialog>
  );
};
