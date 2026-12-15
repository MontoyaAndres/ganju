import { useState } from 'react';
import type { ReactNode } from 'react';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';
import type { ChannelProblem, ChannelProblemKind } from '@ganju/utils';

import { i18n } from '../../../lib';

// Shown when the channel can't send at all: what broke, in the owner's
// language, and for a token a field to paste the new one. The flag clears on
// its own once a message goes out.

interface Props {
  // The channel's API path, `/organization/:id/project/:id/channel/:id`.
  channelBase: string;
  problem: ChannelProblem;
  onFixed: () => void;
  // Shown in place of the token field, on a channel that has no token.
  reconnect?: { text: string; action: ReactNode };
}

const KIND_COPY = {
  token: 'problemToken',
  permission: 'problemPermission',
  blocked: 'problemBlocked',
  unregistered: 'problemUnregistered',
  [utils.CHANNEL_NOT_RECEIVING]: 'problemNotReceiving'
} as const satisfies Record<ChannelProblemKind, string>;

export const ChannelProblemBox = ({
  channelBase,
  problem,
  onFixed,
  reconnect
}: Props) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const f = i18n.useFormat();
  const wantsToken = problem.kind === 'token' || problem.kind === 'permission';
  const deaf = problem.kind === utils.CHANNEL_NOT_RECEIVING;
  const since = problem.at ? new Date(problem.at) : null;

  return (
    <div className="channel-problem" role="alert">
      <p className="channel-problem-title">
        {t(deaf ? 'problemNotReceivingTitle' : 'problemTitle')}
      </p>
      <p className="channel-problem-text">
        {wantsToken && reconnect ? reconnect.text : t(KIND_COPY[problem.kind])}
      </p>
      <p className="channel-problem-detail">
        {since && !Number.isNaN(since.getTime())
          ? `${t('problemSince', { date: f.date(since) })} `
          : ''}
        {problem.text}
      </p>
      {(wantsToken || deaf) &&
        (reconnect ? (
          reconnect.action
        ) : (
          <ChannelTokenForm channelBase={channelBase} onSaved={onFixed} />
        ))}
    </div>
  );
};

// Also offered while the channel works: a revoked Telegram token stops the
// updates, so no reply ever fails and the problem box never shows.
export const ChannelTokenForm = ({
  channelBase,
  onSaved
}: {
  channelBase: string;
  onSaved: () => void;
}) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const snackbar = UI.Alert.useSnackbar();
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving || !token.trim()) return;
    setSaving(true);
    try {
      const data = await utils.fetcher({
        url: `${channelBase}/token`,
        config: {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: token.trim() })
        }
      });
      if (!data || data.error) {
        snackbar.error(
          typeof data?.error === 'string' ? data.error : t('problemSaveFailed')
        );
        return;
      }
      setToken('');
      snackbar.success(t('problemSaved'));
      onSaved();
    } catch {
      snackbar.error(t('problemSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="channel-problem-fix">
      <UI.Input
        size="small"
        type="password"
        label={t('problemNewToken')}
        value={token}
        disabled={saving}
        helperText={t('problemNewTokenHint')}
        onChange={e => setToken(e.target.value)}
      />
      <UI.Button
        size="small"
        variant="contained"
        disabled={saving || !token.trim()}
        onClick={save}
      >
        <span className="button-text">
          {saving ? t('problemSaving') : t('problemSave')}
        </span>
      </UI.Button>
    </div>
  );
};
