import type { MessageKey } from '../../i18n/index.ts';
import { HOTKEYS } from '../state/hotkeys.ts';
import { useT } from '../state/text.ts';

/** Names of commands inside a sentence start with a small letter */
const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

export const HotkeyTable = () => {
  const t = useT();
  return (
    <table className="keys">
      <tbody>
        {HOTKEYS.map(([keys, what, kind]) => (
          <tr key={keys}>
            <th scope="row">{kind === 'key' ? t(keys as MessageKey) : keys}</th>
            <td>{what.map((k) => lowerFirst(t(k).replace('…', ''))).join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
