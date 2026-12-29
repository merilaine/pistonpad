import { blockDef } from '../../catalog/blocks.ts';
import { nameOfBlock } from '../../circuit/logic.ts';
import { settingWords } from '../../circuit/logicText.ts';
import type { LogoChange } from '../../files/logoSave.ts';
import { Dialog } from '../common/Dialog.tsx';
import { setDialog, useEditor } from '../state/editor.ts';
import { downloadLogo, useLogo } from '../state/logo.ts';
import { useLang, useT } from '../state/text.ts';

const close = (): void => setDialog(null);

/** "B3, TON: Time T 5 s → 40 s" */
const Changes = ({ changes }: { readonly changes: readonly LogoChange[] }) => {
  const lang = useLang();
  const parts = useEditor((s) => s.circuit.parts);
  const blocks = parts.flatMap((p) => p.program?.blocks ?? []);
  return (
    <ul className="logo-changes">
      {changes.map((c) => {
        const block = blocks.find((b) => nameOfBlock(b) === c.block);
        const param = block && blockDef(block.type).params.find((p) => p.id === c.param);
        if (!block || !param) return null;
        return (
          <li key={`${c.block}/${c.param}`}>
            <b>{[c.block, blockDef(block.type).code].join(', ')}</b> {param.names[lang]}
            <span>
              {settingWords(block, param, c.from, lang)} → {settingWords(block, param, c.to, lang)}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

const Names = ({ title, names, isWarning }: { title: string; names: readonly string[]; isWarning?: boolean }) =>
  names.length === 0 ? null : (
    <section className="logo-note">
      <p className={isWarning ? 'warning' : undefined}>{title}</p>
      <ul>
        {names.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </section>
  );

/** What goes back into the file of LOGO!Soft Comfort, and what does not */
export const LogoSaveWindow = () => {
  const t = useT();
  const saving = useLogo((s) => s.saving);
  if (!saving) return null;
  const { saved, name } = saving;
  const isSame =
    saved !== undefined &&
    !saved.isNew &&
    [saved.written, saved.missed, saved.added, saved.changed, saved.removed, saved.drawn].every((l) => l.length === 0);
  return (
    <Dialog title={t('saveLogoTitle')} onClose={close}>
      {!saved ? (
        <p>{t('saveLogoNone')}</p>
      ) : (
        <>
          {saved.isNew && <p>{t('saveLogoNew')}</p>}
          {isSame && <p>{t('saveLogoSame')}</p>}
          <Names title={t('saveLogoAdded')} names={saved.isNew ? [] : saved.added} />
          <Names title={t('saveLogoChanged')} names={saved.changed} />
          <Names title={t('saveLogoRemoved')} names={saved.removed} />
          {saved.written.length > 0 && (
            <>
              <p>{t('saveLogoWritten')}</p>
              <Changes changes={saved.written} />
            </>
          )}
          {saved.missed.length > 0 && (
            <>
              <p className="warning">{t('saveLogoMissed')}</p>
              <Changes changes={saved.missed} />
            </>
          )}
          <Names title={t('saveLogoDrawn')} names={saved.drawn} isWarning />
          <p className="faint">{t('saveLogoCheck')}</p>
        </>
      )}
      <div className="dialog-end">
        <button type="button" onClick={close}>
          {t(saved ? 'cancel' : 'close')}
        </button>
        {saved && (
          <button
            type="button"
            className="main"
            data-first
            onClick={() => {
              downloadLogo(saved.bytes, name);
              close();
            }}
          >
            {t('saveLogoDo')}
          </button>
        )}
      </div>
    </Dialog>
  );
};
