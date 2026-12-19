import { useState } from 'react';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';
import { Instagram } from '@mui/icons-material';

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

  const button = (
    <UI.Button
      variant="contained"
      size={channelId ? 'small' : undefined}
      fullWidth={!channelId}
      disabled={disabled || busy}
      onClick={start}
    >
      <span className="button-text">
        {busy ? t('connecting') : t('instagramConnect')}
      </span>
    </UI.Button>
  );
  if (channelId) return button;

  return (
    <div className="meta-signup">
      <div className="meta-signup-head">
        <span className="meta-signup-icon instagram">
          <Instagram fontSize="inherit" />
        </span>
        <div>
          <p className="meta-signup-title">{t('instagramTitle')}</p>
          <p className="meta-signup-text">{t('instagramHelp')}</p>
        </div>
      </div>
      <ol className="meta-signup-steps">
        <li>{t('instagramStep1')}</li>
        <li>{t('instagramStep2')}</li>
        <li>{t('instagramStep3')}</li>
      </ol>
      {button}
      <p className="meta-signup-note">{t('instagramRequirements')}</p>
    </div>
  );
};
