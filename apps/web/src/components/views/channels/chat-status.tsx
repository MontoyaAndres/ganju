import IconButton from '@mui/material/IconButton';
import Switch from '@mui/material/Switch';
import Tooltip from '@mui/material/Tooltip';
import {
  CampaignOutlined,
  PanToolOutlined,
  SmartToyOutlined,
  SupportAgentOutlined
} from '@mui/icons-material';

import { i18n } from '../../../lib';
import { InboxStatusActions } from './inbox';
import type { InboxHolder, InboxMember } from './inbox';

interface Promotions {
  // When the customer stopped getting promotions, if they did.
  stoppedAt: string | null;
  saving: boolean;
  readOnly: boolean;
  onToggle: () => void;
}

interface Props {
  holder: InboxHolder;
  // Where the chat came from (a code or an ad), already worded.
  origin: string | null;
  members: InboxMember[];
  currentUserId: string | undefined;
  saving: boolean;
  onTake: (takeOver: boolean) => void;
  onAssign: (userId: string) => void;
  onGiveBack: () => void;
  // Only for a one-to-one chat once its customer is known.
  promotions: Promotions | null;
}

const HOLDER_ICON = {
  bot: SmartToyOutlined,
  me: SupportAgentOutlined,
  other: SupportAgentOutlined,
  nobody: PanToolOutlined
};

/** The chat header's button that shows or hides the card below. */
export const ChatStatusToggle = ({
  holder,
  open,
  onToggle
}: {
  holder: InboxHolder;
  open: boolean;
  onToggle: () => void;
}) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const Icon = HOLDER_ICON[holder.kind];
  const label = t(open ? 'chatStatusHide' : 'chatStatusShow');
  return (
    <Tooltip title={label}>
      <IconButton
        className={`chat-status-toggle is-${holder.kind}${open ? ' is-open' : ''}`}
        aria-label={label}
        aria-expanded={open}
        onClick={onToggle}
      >
        <Icon fontSize="small" />
        {/* Nobody has the chat yet: someone should look. */}
        {holder.kind === 'nobody' && <span className="chat-status-dot" />}
      </IconButton>
    </Tooltip>
  );
};

/** Who answers the chat and whether its customer gets promotions. */
export const ChatStatus = ({
  holder,
  origin,
  members,
  currentUserId,
  saving,
  onTake,
  onAssign,
  onGiveBack,
  promotions
}: Props) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const Icon = HOLDER_ICON[holder.kind];
  return (
    <div className={`chat-status is-${holder.kind}`}>
      <div className="chat-status-holder">
        <span className="chat-status-icon">
          <Icon fontSize="small" />
        </span>
        <div className="chat-status-text">
          <p className="chat-status-title">
            {holder.kind === 'bot'
              ? t('botAnswering')
              : holder.kind === 'me'
                ? t('inboxYouHandling')
                : holder.kind === 'other'
                  ? t('inboxOtherHandling', { name: holder.name })
                  : t('inboxNobodyHandling')}
          </p>
          {holder.kind !== 'bot' && (
            <p className="chat-status-hint">{t('personHandlingHint')}</p>
          )}
          {origin && <p className="chat-status-hint">{origin}</p>}
        </div>
      </div>
      <InboxStatusActions
        holder={holder}
        members={members}
        currentUserId={currentUserId}
        saving={saving}
        onTake={onTake}
        onAssign={onAssign}
        onGiveBack={onGiveBack}
      />
      {promotions && (
        <div className="chat-status-promotions">
          <CampaignOutlined fontSize="small" />
          <p>
            {promotions.stoppedAt
              ? t('marketingStopped', {
                  date: new Date(promotions.stoppedAt).toLocaleDateString()
                })
              : t('marketingOn')}
          </p>
          <Switch
            checked={!promotions.stoppedAt}
            disabled={promotions.readOnly || promotions.saving}
            onChange={promotions.onToggle}
            slotProps={{ input: { 'aria-label': t('marketingOn') } }}
          />
        </div>
      )}
    </div>
  );
};
