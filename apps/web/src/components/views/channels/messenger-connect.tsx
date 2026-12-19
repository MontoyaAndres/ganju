import { useEffect, useState } from 'react';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';

import { i18n } from '../../../lib';

// Messenger is connected by signing in with Facebook and picking one of the
// business's Pages; Facebook sends the owner back to the channels page.

interface Props {
  // The project's API path, `/organization/:id/project/:id`.
  projectBase: string;
  llmId: string | null;
  disabled?: boolean;
  // To sign in again on this channel: only the button.
  channelId?: string;
}

export const MessengerConnect = ({
  projectBase,
  llmId,
  disabled,
  channelId
}: Props) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const snackbar = UI.Alert.useSnackbar();
  const [busy, setBusy] = useState(false);

  const start = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const data = await utils.fetcher({
        url: `${projectBase}/messenger-connect`,
        config: {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ llmId, channelId })
        }
      });
      if (!data?.url) {
        snackbar.error(
          typeof data?.error === 'string' ? data.error : t('messengerFailed')
        );
        setBusy(false);
        return;
      }
      window.location.href = data.url;
    } catch {
      snackbar.error(t('messengerFailed'));
      setBusy(false);
    }
  };

  const button = (
    <UI.Button
      variant="contained"
      size={channelId ? 'small' : undefined}
      fullWidth={!channelId}
      disabled={disabled || busy}
      onClick={start}
    >
      <span className="button-text">
        {busy ? t('connecting') : t('messengerConnect')}
      </span>
    </UI.Button>
  );
  if (channelId) return button;

  return (
    <div className="meta-signup">
      <div className="meta-signup-head">
        <span className="meta-signup-icon messenger">
          <UI.Icons.Messenger width={22} height={22} />
        </span>
        <div>
          <p className="meta-signup-title">{t('messengerTitle')}</p>
          <p className="meta-signup-text">{t('messengerHelp')}</p>
        </div>
      </div>
      <ol className="meta-signup-steps">
        <li>{t('messengerStep1')}</li>
        <li>{t('messengerStep2')}</li>
        <li>{t('messengerStep3')}</li>
      </ol>
      {button}
      <p className="meta-signup-note">{t('messengerRequirements')}</p>
    </div>
  );
};

interface PickerProps {
  projectBase: string;
  // What the sign-in came back with, to ask for its Pages.
  pagesToken: string;
  // The server's outcome code, once a Page was picked or the list expired.
  onDone: (outcome: string) => void;
}

/** The owner manages several Pages: which one answers on Messenger. */
export const MessengerPagePicker = ({
  projectBase,
  pagesToken,
  onDone
}: PickerProps) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const c = i18n.useT(i18n.copy.COMMON);
  const [pages, setPages] = useState<{ id: string; name: string }[] | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    utils
      .fetcher({
        url: `${projectBase}/messenger-connect/pages`,
        config: {
          method: 'POST',
          credentials: 'include',
          body: JSON.stringify({ pages: pagesToken })
        }
      })
      .then(data => {
        if (!current) return;
        if (Array.isArray(data?.pages)) setPages(data.pages);
        else {
          onDone(typeof data?.outcome === 'string' ? data.outcome : 'expired');
        }
      })
      .catch(() => current && onDone('failed'));
    return () => {
      current = false;
    };
  }, [projectBase, pagesToken]);

  const pick = async (pageId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const data = await utils.fetcher({
        url: `${projectBase}/messenger-connect/pick`,
        config: {
          method: 'POST',
          credentials: 'include',
          body: JSON.stringify({ pages: pagesToken, pageId })
        }
      });
      onDone(typeof data?.outcome === 'string' ? data.outcome : 'failed');
    } catch {
      onDone('failed');
    } finally {
      setBusy(false);
    }
  };

  if (!pages) return null;
  return (
    <UI.Modal
      open
      title={t('messengerPickTitle')}
      closeLabel={c('close')}
      onClose={() => !busy && onDone('canceled')}
    >
      <div className="messenger-pages">
        <p className="panel-toggle-hint">{t('messengerPickHint')}</p>
        {pages.map(page => (
          <UI.Button
            key={page.id}
            variant="outlined"
            size="small"
            disabled={busy}
            onClick={() => pick(page.id)}
          >
            <span className="button-text">{page.name}</span>
          </UI.Button>
        ))}
      </div>
    </UI.Modal>
  );
};
