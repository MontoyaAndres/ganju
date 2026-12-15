import { useState } from 'react';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';

import { i18n } from '../../../lib';

// Instagram is connected by signing in with the business's Instagram
// account; Instagram sends the owner back to the channels page.

interface Props {
  // The project's API path, `/organization/:id/project/:id`.
  projectBase: string;
  llmId: string | null;
  disabled?: boolean;
  // To sign in again on this channel: only the button.
  channelId?: string;
}

export const InstagramConnect = ({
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
        url: `${projectBase}/instagram-connect`,
        config: {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ llmId, channelId })
        }
      });
      if (!data?.url) {
        snackbar.error(
          typeof data?.error === 'string' ? data.error : t('instagramFailed')
        );
        setBusy(false);
        return;
      }
      window.location.href = data.url;
    } catch {
      snackbar.error(t('instagramFailed'));
      setBusy(false);
    }
  };

  return (
    <>
      {!channelId && <p className="panel-toggle-hint">{t('instagramHelp')}</p>}
      <UI.Button
        variant="contained"
        size="small"
        disabled={disabled || busy}
        onClick={start}
      >
        <span className="button-text">
          {busy ? t('connecting') : t('instagramConnect')}
        </span>
      </UI.Button>
      {!channelId && (
        <p className="panel-toggle-hint">{t('instagramRequirements')}</p>
      )}
    </>
  );
};
