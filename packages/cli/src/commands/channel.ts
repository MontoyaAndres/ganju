import { commandContext } from '../context.js';
import { CliError } from '../errors.js';
import {
  color,
  formatWhen,
  json as printJson,
  note,
  say,
  table,
  warn
} from '../output.js';

interface ChannelBot {
  username?: string | null;
  name?: string | null;
  firstName?: string | null;
  globalName?: string | null;
  teamName?: string | null;
  displayPhoneNumber?: string | null;
  verifiedName?: string | null;
}

export interface ChannelRow {
  id: string;
  platform: string;
  status: string;
  llmId: string | null;
  conversationCount: number;
  messageCount: number;
  createdAt: string;
  // `{ <platform>: { bot } }`, beside a `problem` when sending is failing.
  metadata:
    | ({ problem?: { text?: string } | null } & {
        [platform: string]: { bot?: ChannelBot } | null | undefined;
      })
    | null;
}

interface TemplateRow {
  name: string;
  language: string;
  category: string;
  status: string;
  rejectedReason: string | null;
  variableCount: number;
  sendable: boolean;
  labels: string[];
  syncedAt: string;
}

interface TemplateList {
  businessAccountId: string | null;
  templates: TemplateRow[];
  syncedAt: string | null;
}

const STATUS_COLOR: Record<string, (text: string) => string> = {
  APPROVED: color.green,
  PENDING: color.yellow,
  REJECTED: color.red,
  PAUSED: color.red,
  DISABLED: color.red
};

const PLATFORM_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  messenger: 'Messenger',
  telegram: 'Telegram',
  slack: 'Slack',
  discord: 'Discord'
};

/** The account behind a channel, named as the dashboard names it. */
export const channelName = (row: ChannelRow): string | null => {
  const bot = row.metadata?.[row.platform]?.bot;
  const handle = bot?.username ? `@${bot.username}` : null;
  return (
    bot?.displayPhoneNumber ||
    bot?.verifiedName ||
    (row.platform === 'messenger' ? bot?.name : null) ||
    handle ||
    bot?.name ||
    bot?.firstName ||
    bot?.teamName ||
    bot?.globalName ||
    null
  );
};

/** `ganju channel list` — where the bot answers, and whether it is on. */
const list = async (flags: { json?: boolean }): Promise<void> => {
  const { api, projectPath } = await commandContext();
  const channels = await api.request<ChannelRow[]>(`${projectPath}/channel`);

  if (flags.json) {
    printJson(
      channels.map(row => ({
        id: row.id,
        platform: row.platform,
        name: channelName(row),
        status: row.status,
        problem: row.metadata?.problem?.text ?? null,
        ownModel: row.llmId !== null,
        conversations: row.conversationCount,
        messages: row.messageCount,
        createdAt: row.createdAt
      }))
    );
    return;
  }
  if (channels.length === 0) {
    note('This project has no channels yet — connect one in the app');
    return;
  }
  table([
    ['PLATFORM', 'NAME', 'STATUS', 'MODEL', 'CHATS', 'ID'].map(color.gray),
    ...channels.map(row => [
      PLATFORM_LABEL[row.platform] ?? row.platform,
      channelName(row) ?? color.gray('unnamed'),
      row.status !== 'ACTIVE'
        ? color.yellow('paused')
        : row.metadata?.problem
          ? color.red('has a problem')
          : color.green('on'),
      row.llmId ? 'your own' : 'default',
      String(row.conversationCount),
      row.id
    ])
  ]);
  for (const row of channels) {
    const problem = row.metadata?.problem?.text;
    if (problem) {
      warn(`${channelName(row) ?? row.id}: ${problem}`);
    }
  }
};

/**
 * `ganju channel templates` — the WhatsApp message templates of the project's
 * channels, with Meta's status, as Ganju last synced them.
 *
 * Read-only on purpose: creating one is done in the dashboard, where the
 * preview and Meta's rules are checked before it goes for review.
 */
const templates = async (flags: { json?: boolean }): Promise<void> => {
  const { api, projectPath } = await commandContext();
  const channels = (
    await api.request<ChannelRow[]>(`${projectPath}/channel`)
  ).filter(channel => channel.platform === 'whatsapp');

  const lists = await Promise.all(
    channels.map(async channel => ({
      channel,
      list: await api.request<TemplateList>(
        `${projectPath}/channel/${channel.id}/whatsapp/template`
      )
    }))
  );

  if (flags.json) {
    printJson(
      lists.map(({ channel, list }) => ({
        channelId: channel.id,
        businessAccountId: list.businessAccountId,
        syncedAt: list.syncedAt,
        templates: list.templates
      }))
    );
    return;
  }

  if (channels.length === 0) {
    note('This project has no WhatsApp channel.');
    return;
  }

  for (const { channel, list } of lists) {
    const bot = channel.metadata?.whatsapp?.bot;
    say(
      color.bold(
        `WhatsApp · ${bot?.verifiedName || bot?.displayPhoneNumber || channel.id}`
      )
    );
    if (list.templates.length === 0) {
      note(
        color.gray(
          list.businessAccountId
            ? '  no templates yet — create them in the channel’s Message templates'
            : '  not connected to its WhatsApp Business account yet — open Message templates in the dashboard'
        )
      );
      continue;
    }
    table([
      [
        color.gray('NAME'),
        color.gray('LANGUAGE'),
        color.gray('CATEGORY'),
        color.gray('STATUS'),
        color.gray('VARIABLES')
      ],
      ...list.templates.map(template => [
        template.name,
        template.language,
        template.category.toLowerCase(),
        (STATUS_COLOR[template.status] ?? ((t: string) => t))(
          template.status.toLowerCase()
        ) +
          (template.rejectedReason
            ? color.gray(` (${template.rejectedReason})`)
            : '') +
          (template.sendable === false
            ? color.gray(' (Ganju can’t send it)')
            : ''),
        Array.from(
          { length: template.variableCount },
          (_, i) =>
            `{{${i + 1}}}${template.labels[i] ? ` ${template.labels[i]}` : ''}`
        ).join(', ') || color.gray('none')
      ])
    ]);
    if (list.syncedAt) {
      note(color.gray(`  synced ${formatWhen(list.syncedAt)}`));
    }
  }
};

export const channel = async (
  positionals: string[],
  flags: { json?: boolean }
): Promise<void> => {
  const [sub] = positionals;
  if (sub === 'list' || sub === 'ls') return list(flags);
  if (sub === 'templates') return templates(flags);
  throw new CliError(
    sub ? `Unknown channel command "${sub}"` : 'Which channel command?',
    {
      hint: 'ganju channel list | templates'
    }
  );
};
