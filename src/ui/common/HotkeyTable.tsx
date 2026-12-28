import { Fragment, useEffect, useState } from 'react';
import type { MessageKey } from '../../i18n/index.ts';
import { COMMANDS, type Command, comboOf, FIXED, isFreeForUser, keysOf, setKeys, withKeys } from '../state/keys.ts';
import { usePrefs } from '../state/prefs.ts';
import { useT } from '../state/text.ts';
import { Icon } from './Icon.tsx';

type T = ReturnType<typeof useT>;
const nameOf = (t: T, key: MessageKey): string => {
  const s = t(key).replace('…', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** All shortcuts. A click on the keys of a command waits for other ones */
export const HotkeyTable = () => {
  const t = useT();
  const keys = usePrefs((s) => s.keys);
  const [waiting, setWaiting] = useState<Command | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!waiting) return;
    const onKey = (e: KeyboardEvent): void => {
      // before the program and before the window that would close
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') return setWaiting(null);
      if (/^(Control|Shift|Alt|Meta|AltGraph)$/.test(e.key)) return;
      const combo = comboOf(e);
      if (!combo || !isFreeForUser(combo)) return setNote(t('keysTaken', combo ?? e.key));
      const next = withKeys(keys, waiting.usual, combo);
      setKeys(next.keys);
      setNote(next.moved ? t('keysMoved', nameOf(t, next.moved.name), keysOf(next.keys, next.moved.usual)) : '');
      setWaiting(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [waiting, keys, t]);

  const row = (c: Command) => {
    const now = keysOf(keys, c.usual);
    const isWaiting = waiting?.usual === c.usual;
    return (
      <tr key={c.usual}>
        <th scope="row">{nameOf(t, c.name)}</th>
        <td>
          <button
            type="button"
            className="key-choice"
            aria-pressed={isWaiting}
            aria-label={`${nameOf(t, c.name)}: ${now}`}
            title={t('keysChange')}
            onClick={() => {
              setNote('');
              setWaiting(isWaiting ? null : c);
            }}
            onBlur={() => setWaiting((w) => (w?.usual === c.usual ? null : w))}
          >
            {isWaiting ? t('keysPress') : now}
          </button>
          {now !== c.usual && !isWaiting && (
            <button
              type="button"
              className="key-back"
              aria-label={t('keysBack', c.usual)}
              title={t('keysBack', c.usual)}
              onClick={() => {
                const next = withKeys(keys, c.usual, c.usual);
                setKeys(next.keys);
                setNote('');
              }}
            >
              <Icon name="undo" size={15} />
            </button>
          )}
        </td>
      </tr>
    );
  };
  return (
    <div className="keys">
      <p>{t('keysHow')}</p>
      <p className="keys-note" role="status">
        {note}
      </p>
      <table>
        {COMMANDS.map((g) => (
          <tbody key={g.title}>
            <tr>
              <th colSpan={2} scope="rowgroup">
                {t(g.title)}
              </th>
            </tr>
            {g.list.map(row)}
          </tbody>
        ))}
        <tbody>
          <tr>
            <th colSpan={2} scope="rowgroup">
              {t('keysFixed')}
            </th>
          </tr>
          {FIXED.map(([combo, what, kind]) => (
            <tr key={combo}>
              <th scope="row">
                {what.map((k, i) => (
                  <Fragment key={k}>
                    {i > 0 && ', '}
                    {i > 0 ? nameOf(t, k).toLowerCase() : nameOf(t, k)}
                  </Fragment>
                ))}
              </th>
              <td>{kind === 'key' ? t(combo as MessageKey) : combo}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {Object.keys(keys).length > 0 && (
        <button
          type="button"
          className="plain"
          onClick={() => {
            setKeys({});
            setNote('');
          }}
        >
          {t('keysAllBack')}
        </button>
      )}
    </div>
  );
};
