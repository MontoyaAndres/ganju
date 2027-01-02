import { eq, sql } from 'drizzle-orm';
import { db } from '@ganju/db';
import { utils } from '@ganju/utils';

import type { ChannelProblemFound } from '@ganju/utils';

import type { Context } from 'hono';
import type { AppEnv } from '../../types';

// A reply that went out, or one refused because the channel itself is broken;
// neither when only this customer couldn't get it.
export interface ChannelSendOutcome {
  sent: boolean;
  problem: ChannelProblemFound | null;
  // The bot may not write in this one chat.
  noPermission?: boolean;
}

// A long reply goes out in pieces: it counts as sent when any piece did.
export const addOutcome = (
  all: ChannelSendOutcome,
  piece: ChannelSendOutcome
): ChannelSendOutcome => ({
  sent: all.sent || piece.sent,
  problem: piece.problem ?? all.problem,
  noPermission: piece.noPermission ?? all.noPermission
});

/**
 * After a bot reply: when nothing reached the customer, its stored row says
 * so, and the channel is flagged when the platform refused it for a reason
 * only the owner can fix. A reply that went out clears the flag.
 */
export const afterBotReply = async (
  c: Context<AppEnv>,
  channel: { id: string; metadata?: unknown },
  assistantMessageId: string | null,
  outcome: ChannelSendOutcome
): Promise<void> => {
  if (!outcome.sent && assistantMessageId) {
    await db
      .create(c)
      .update(db.schema.channelMessage)
      .set({
        metadata: sql`jsonb_set(coalesce(${db.schema.channelMessage.metadata}::jsonb, '{}'::jsonb), ${`{${utils.CHANNEL_MESSAGE_NOT_SENT_KEY}}`}::text[], ${JSON.stringify(outcome.noPermission ? utils.CHANNEL_MESSAGE_NO_PERMISSION : utils.CHANNEL_MESSAGE_NOT_DELIVERED)}::jsonb)::json`
      })
      .where(eq(db.schema.channelMessage.id, assistantMessageId))
      .catch(error =>
        console.error('reply-not-sent-mark-failed', assistantMessageId, error)
      );
  }
  if (outcome.problem) {
    await noteChannelSend(c, channel.id, outcome.problem);
    return;
  }
  // Nothing to clear on a channel loaded without a problem. A row that
  // doesn't carry its metadata is cleared blind.
  if (
    outcome.sent &&
    (channel.metadata === undefined ||
      utils.readChannelProblem(channel.metadata))
  ) {
    await noteChannelSend(c, channel.id, null);
  }
};

/** After a sign that the platform delivers this channel's messages again. */
export const noteChannelReceives = async (
  c: Context<AppEnv>,
  channel: { id: string; metadata: unknown }
): Promise<void> => {
  if (
    utils.readChannelProblem(channel.metadata)?.kind !==
    utils.CHANNEL_NOT_RECEIVING
  ) {
    return;
  }
  await db.channels
    .clearNotReceiving(db.create(c), channel.id)
    .catch(error => console.error('channel-health-failed', channel.id, error));
};

/**
 * After a bot reply: flag the channel when the platform refused it for a
 * reason only the owner can fix, or clear the flag once a reply goes out.
 * The admins are emailed by the alert job, not here.
 */
export const noteChannelSend = async (
  c: Context<AppEnv>,
  channelId: string,
  problem: ChannelProblemFound | null
): Promise<void> => {
  const executor = db.create(c);
  await (
    problem
      ? db.channels.markChannelProblem(executor, channelId, problem)
      : db.channels.clearSendProblem(executor, channelId)
  ).catch(error => console.error('channel-health-failed', channelId, error));
};
