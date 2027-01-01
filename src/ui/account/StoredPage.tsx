import type { MessageKey } from '../../i18n/index.ts';
import { Top } from '../help/Top.tsx';
import { useT } from '../state/text.ts';

const STORED: readonly (readonly [MessageKey, MessageKey])[] = [
  ['storedLogin', 'storedLoginText'],
  ['storedCircuits', 'storedCircuitsText'],
  ['storedVisits', 'storedVisitsText'],
];
const NOT: readonly (readonly [MessageKey, MessageKey])[] = [
  ['notName', 'notNameText'],
  ['notComputer', 'notComputerText'],
  ['notAds', 'notAdsText'],
];

/** What an account keeps, in plain words. When the program begins to keep something else, this page has to say so */
export const StoredPage = () => {
  const t = useT();
  const list = (title: MessageKey, rows: typeof STORED) => (
    <section>
      <h2>{t(title)}</h2>
      <dl>
        {rows.map(([name, text]) => (
          <div key={name}>
            <dt>{t(name)}</dt>
            <dd>{t(text)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  return (
    <div className="stored">
      <Top title={t('account')} />
      <main>
        <h1>{t('whatIsStored')}</h1>
        {list('stored', STORED)}
        {list('notStored', NOT)}
        <section className="whole">
          <h2>{t('whereStored')}</h2>
          <p>{t('whereStoredText')}</p>
          <h2>{t('howToDelete')}</h2>
          <p>{t('howToDeleteText')}</p>
        </section>
      </main>
    </div>
  );
};
