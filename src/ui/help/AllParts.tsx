import { groups, partsOfGroup } from '../../catalog/index.ts';
import { PartSymbol } from '../common/PartSymbol.tsx';
import { DOMAIN_NAMES, DOMAINS, useLang, useT } from '../state/text.ts';
import { Top } from './Top.tsx';

/** Every symbol with its names: a check sheet for the catalog */
export const AllParts = () => {
  const t = useT();
  const lang = useLang();
  return (
    <div className="page white">
      <Top title={t('allParts')} />
      <main>
        {DOMAINS.map((domain) => {
          const own = groups.filter((g) => g.domain === domain);
          const count = own.reduce((n, g) => n + partsOfGroup(g.id).length, 0);
          return (
            <section key={domain}>
              <h1>
                {t(DOMAIN_NAMES[domain])} <small>{t('partsCount', count)}</small>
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
