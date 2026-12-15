import { db } from '@ganju/db';
import { utils } from '@ganju/utils';

import { emailEach, organizationAdminEmails } from './dataTriggers';
import type { EnvSource } from '@ganju/utils';
import type { Bindings } from '../types';

type ApiEnvSource = EnvSource & { env: Bindings };

const PLATFORM_NAMES: Record<string, string> = {
  [utils.constants.CHANNEL_PLATFORM_WHATSAPP]: 'WhatsApp',
  [utils.constants.CHANNEL_PLATFORM_TELEGRAM]: 'Telegram',
  [utils.constants.CHANNEL_PLATFORM_SLACK]: 'Slack',
  [utils.constants.CHANNEL_PLATFORM_DISCORD]: 'Discord',
  [utils.constants.CHANNEL_PLATFORM_INSTAGRAM]: 'Instagram',
  [utils.constants.CHANNEL_PLATFORM_MESSENGER]: 'Messenger'
};

/**
 * The bot gave a chat to a person: the organization's admins get the
 * summary and a link to the conversation, where they can answer or give it
 * back to the bot.
 */
export const notifyHandoff = async (
  source: ApiEnvSource,
  handoff: {
    organizationId: string;
    projectId: string;
    projectName: string;
    channelId: string;
    platform: string;
    conversationId: string;
    customer: string;
    // Hours the bot stays quiet unless the chat is given back sooner.
    quietHours: number;
    // Personal WhatsApp numbers to tell, from this channel's number.
    alertNumbers: string[];
    summary: string;
    reason: string | null;
  }
): Promise<void> => {
  const executor = db.create(source);
  const web = utils.getEnv(source, 'NEXT_PUBLIC_WEB_URL') ?? '';
  const link = `${web}/organization/${handoff.organizationId}/project/${handoff.projectId}/channels?${new URLSearchParams(
    { channel: handoff.channelId, conversation: handoff.conversationId }
  )}`;

  // A WhatsApp message gets read sooner than an email; the email still goes,
  // so nobody misses a chat when the alert can't be sent.
  if (
    handoff.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP &&
    handoff.alertNumbers.length > 0
  ) {
    // Read per number, inside the catch: a missing key must not stop the
    // email below.
    for (const number of handoff.alertNumbers) {
      await Promise.resolve()
        .then(() =>
          db.channels.sendHandoffAlert(executor, {
            channelId: handoff.channelId,
            encryptionKey: utils.getCredentialEncryptionKey(source),
            to: number,
            text: [
              `${handoff.customer} needs a person${handoff.reason ? ` (${handoff.reason})` : ''}.`,
              '',
              handoff.summary,
              '',
              link
            ].join('\n'),
            params: [handoff.customer, handoff.summary, link]
          })
        )
        .then(sent => {
          if (sent === 'no_template') {
            console.warn('handoff-alert-no-template', handoff.channelId);
          }
        })
        .catch(error =>
          console.error('handoff-alert-failed', handoff.channelId, error)
        );
    }
  }

  const to = await organizationAdminEmails(executor, handoff.organizationId);
  if (to.length === 0) return;
  const platform = PLATFORM_NAMES[handoff.platform] ?? handoff.platform;
  await emailEach(source, to, {
    subject: `Ganju: ${handoff.customer} needs a person on ${handoff.projectName}`,
    text: [
      `The bot on ${handoff.projectName} (${platform}) handed a chat to a person${handoff.reason ? `: ${handoff.reason}` : ''}.`,
      '',
      `Customer: ${handoff.customer}`,
      '',
      handoff.summary,
      '',
      `The bot stays quiet in this chat for ${handoff.quietHours} hours (counted again from each message your team sends), or until someone gives it back. Open the conversation to answer: ${link}`
    ].join('\n')
  });
};
