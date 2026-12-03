import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';

import { i18n } from '../../../lib';

// Who answers a chat, for the list, the status box and the reply box: the
// bot, a person nobody has taken yet (a handoff or an old pause), the person
// looking at it, or someone else on the team.

export interface InboxConversation {
  humanAt: string | null;
  metadata: Record<string, unknown> | null;
  assignedUserId?: string | null;
  assigneeName?: string | null;
}

export interface InboxMember {
  userId: string;
  name: string;
}

export type InboxHolder =
  | { kind: 'bot' }
  | { kind: 'nobody'; handoff: boolean }
  | { kind: 'me' }
  | { kind: 'other'; userId: string; name: string };

export const holderOf = (
  conversation: InboxConversation,
  channelConfig: unknown,
  currentUserId: string | undefined,
  fallbackName: string
): InboxHolder => {
  if (!utils.isHumanHandling(conversation.humanAt, channelConfig)) {
    return { kind: 'bot' };
  }
  const assigned = conversation.assignedUserId;
  if (!assigned) {
    return {
      kind: 'nobody',
      handoff: !!utils.readHandoff(conversation.metadata)
    };
  }
  if (assigned === currentUserId) return { kind: 'me' };
  return {
    kind: 'other',
    userId: assigned,
    name: conversation.assigneeName || fallbackName
  };
};

export type InboxFilter = 'all' | 'unread' | 'needsPerson' | 'mine';

export const matchesFilter = (
  holder: InboxHolder,
  filter: InboxFilter,
  unread = false
) =>
  filter === 'all' ||
  (filter === 'unread' && unread) ||
  (filter === 'needsPerson' && holder.kind === 'nobody') ||
  (filter === 'mine' && holder.kind === 'me');

interface StatusActionsProps {
  holder: InboxHolder;
  members: InboxMember[];
  currentUserId: string | undefined;
  saving: boolean;
  onTake: (takeOver: boolean) => void;
  onAssign: (userId: string) => void;
  onGiveBack: () => void;
}

/** The buttons beside who answers the chat. */
export const InboxStatusActions = ({
  holder,
  members,
  currentUserId,
  saving,
  onTake,
  onAssign,
  onGiveBack
}: StatusActionsProps) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const others = members.filter(member => member.userId !== currentUserId);
  // While someone else has the chat, the only thing to do is take it over:
  // passing it on or giving it back is theirs to do.
  const mine = holder.kind === 'me' || holder.kind === 'nobody';
  return (
    <div className="inbox-actions">
      {holder.kind !== 'me' && (
        <UI.Button
          size="small"
          variant={holder.kind === 'bot' ? 'outlined' : 'contained'}
          disabled={saving}
          onClick={() => onTake(holder.kind === 'other')}
        >
          <span className="button-text">
            {t(holder.kind === 'other' ? 'inboxTakeOver' : 'inboxTake')}
          </span>
        </UI.Button>
      )}
      {mine && others.length > 0 && (
        <UI.Select
          label={t('inboxAssign')}
          name="inboxAssign"
          size="small"
          value=""
          disabled={saving}
          className="inbox-assign"
          options={others.map(member => ({
            label: member.name,
            value: member.userId
          }))}
          onChange={event => {
            const value = String(event.target.value || '');
            if (value) onAssign(value);
          }}
        />
      )}
      {mine && (
        <UI.Button
          size="small"
          variant="outlined"
          disabled={saving}
          onClick={onGiveBack}
        >
          <span className="button-text">{t('returnToBot')}</span>
        </UI.Button>
      )}
    </div>
  );
};
