import { sql } from 'drizzle-orm';
import { db } from '@ganju/db';
import { utils } from '@ganju/utils';

import { emailEach, organizationAdminEmails } from './dataTriggers';
import type { ChannelProblemKind, EnvSource } from '@ganju/utils';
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

const FIXES: Record<ChannelProblemKind, string> = {
  token:
    "Paste a new token in the channel's settings in Ganju; it has to be for the same bot or number.",
  permission:
    "Give the token the permission it's missing (for WhatsApp, whatsapp_business_messaging), then paste it in the channel's settings in Ganju.",
  blocked:
    "Meta blocked or locked the WhatsApp Business account. Check its status and any notices in Meta's Business Support Home.",
  unregistered:
    "Register the number on WhatsApp's Cloud API in Meta's WhatsApp Manager.",
  [utils.CHANNEL_NOT_RECEIVING]: 'Connect the channel again in Ganju.'
};

// Channels connected by signing in have no token to paste: whatever broke,
// the way back is signing in again.
const SIGN_IN_FIXES: Record<string, string> = {
  [utils.constants.CHANNEL_PLATFORM_INSTAGRAM]:
    'Open the channel in Ganju, press Connect with Instagram and sign in with the same account.',
  [utils.constants.CHANNEL_PLATFORM_MESSENGER]:
    'Open the channel in Ganju, press Connect with Facebook and allow the same Page.'
};

/**
 * Channels flagged as unable to send, emailed once to the organization's
 * admins. The flag is set wherever a send found it, the MCP worker included,
 * so the email goes from here rather than from each send.
 */
export const runChannelProblemAlerts = async (
  source: ApiEnvSource
): Promise<{ sent: number }> => {
  const result = { sent: 0 };
  try {
    const executor = db.create(source);
    const rows = (await executor.execute(sql`
      SELECT c.id, c.platform, c.metadata, p.id AS project_id,
        p.name AS project_name, p.organization_id
      FROM channel c
      JOIN artifact a ON a.id = c.artifact_id
      JOIN project p ON p.id = a.project_id
      WHERE c.metadata::jsonb -> ${utils.CHANNEL_PROBLEM_KEY} IS NOT NULL
        AND c.metadata::jsonb -> ${utils.CHANNEL_PROBLEM_KEY} ->> 'notifiedAt' IS NULL
    `)) as unknown as {
      id: string;
      platform: string;
      metadata: unknown;
      project_id: string;
      project_name: string;
      organization_id: string;
    }[];
    const web = utils.getEnv(source, 'NEXT_PUBLIC_WEB_URL') ?? '';

    for (const row of rows) {
      const problem = utils.readChannelProblem(row.metadata);
      if (!problem) continue;
      const to = await organizationAdminEmails(executor, row.organization_id);
      const platform = PLATFORM_NAMES[row.platform] ?? row.platform;
      const link = `${web}/organization/${row.organization_id}/project/${row.project_id}/channels?${new URLSearchParams({ channel: row.id })}`;
      const deaf = problem.kind === utils.CHANNEL_NOT_RECEIVING;
      if (to.length > 0) {
        const failed = await emailEach(source, to, {
          subject: `Ganju: your ${platform} channel on ${row.project_name} ${deaf ? "isn't receiving messages" : 'stopped sending'}`,
          text: [
            `The bot on ${row.project_name} ${deaf ? "isn't receiving" : "can't send"} messages on ${platform}, so customers who write get no answer until this is fixed.`,
            '',
            problem.text,
            '',
            SIGN_IN_FIXES[row.platform] ?? FIXES[problem.kind],
            '',
            `Open the channel: ${link}`,
            '',
            `You won't get this email again for the same problem. Once ${deaf ? 'you connect it again' : 'a message goes out'}, the channel shows as working.`
          ].join('\n')
        });
        // Retried on the next run when nobody could be emailed.
        if (failed.length === to.length) continue;
        result.sent++;
      }
      await db.channels.markChannelProblemNotified(
        executor,
        row.id,
        problem.at
      );
    }
  } catch (error) {
    console.error('runChannelProblemAlerts failed', error);
  }
  return result;
};
