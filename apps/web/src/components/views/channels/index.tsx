import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';

import IconButton from '@mui/material/IconButton';
import Switch from '@mui/material/Switch';
import Tooltip from '@mui/material/Tooltip';
import {
  Add,
  Close,
  DeleteOutlined,
  ArrowBack,
  ForumOutlined,
  Telegram,
  WhatsApp,
  Instagram,
  BuildOutlined,
  AttachFileOutlined,
  AutoAwesomeOutlined,
  ImageOutlined,
  InsertDriveFileOutlined,
  AudiotrackOutlined,
  VideocamOutlined,
  OpenInNew,
  MicNoneOutlined,
  TuneOutlined,
  CampaignOutlined
} from '@mui/icons-material';

import { Wrapper, UsageModalOverlay } from './styles';
import { WhatsappTemplates } from './templates';
import { BotInstructions } from './bot-instructions';
import { Broadcasts } from './broadcasts';
import { CustomerFile } from './customer-file';
import { WhatsappSignup } from './whatsapp-signup';
import { InstagramConnect } from './instagram-connect';
import { MessengerConnect } from './messenger-connect';
import { MetaAccountPicker } from './meta-account-picker';
import { CommentReply } from './comment-reply';
import { ReplyBox } from './reply-box';
import { ChatStatus, ChatStatusToggle } from './chat-status';
import { HandoffAlerts } from './handoff-alerts';
import { holderOf, matchesFilter } from './inbox';
import type { InboxFilter, InboxHolder, InboxMember } from './inbox';
import { ChannelProblemBox, ChannelTokenForm } from './channel-problem';
import { i18n } from '../../../lib';

import type { Translate } from '../../../lib';
import type { ChannelFileRecord, Source } from '@ganju/utils';

interface BotInfo {
  id: number;
  isBot: boolean;
  firstName: string;
  username?: string;
}

interface SlackBotInfo {
  userId: string;
  botId?: string;
  teamId: string;
  teamName?: string;
  username?: string;
  url?: string;
}

interface DiscordBotInfo {
  id: string;
  username?: string;
  globalName?: string | null;
  discriminator?: string;
  applicationId?: string;
}

interface WhatsappBotInfo {
  id: string;
  phoneNumberId: string;
  displayPhoneNumber?: string;
  verifiedName?: string;
}

interface Channel {
  id: string;
  platform: string;
  status: string;
  config: Record<string, unknown> | null;
  metadata: {
    telegram?: { bot?: BotInfo };
    slack?: { bot?: SlackBotInfo };
    discord?: { bot?: DiscordBotInfo };
    whatsapp?: { bot?: WhatsappBotInfo };
    instagram?: {
      bot?: { id: string; username: string | null; name: string | null };
      tokenExpiresAt?: string | null;
    };
    messenger?: {
      bot?: { id: string; username: string | null; name: string | null };
    };
    problem?: unknown;
  } | null;
  conversationCount: number;
  messageCount: number;
  artifactId: string;
  llmId: string | null;
  hasCredentials: boolean;
  createdAt: string;
  updatedAt: string;
}

interface OrganizationLlm {
  id: string;
  name: string;
  provider: string;
  model: string;
}

interface Conversation {
  id: string;
  externalConversationId: string;
  title: string | null;
  scope: string;
  messageCount: number;
  lastMessageAt: string | null;
  // When a person on the team last wrote in the chat or the bot was paused
  // there; null while the bot answers.
  humanAt: string | null;
  metadata: Record<string, unknown> | null;
  // The newest message, cut short, and who sent it.
  lastMessage?: string | null;
  lastMessageRole?: string | null;
  // Who on the team answers the chat while a person has it.
  assignedUserId?: string | null;
  assigneeName?: string | null;
  // The customer wrote since this member last had the chat open.
  unread?: boolean;
  // The open chat, sent along although the search didn't find it.
  outsideSearch?: boolean;
  createdAt: string;
}

interface UsageResource {
  id: string;
  title: string;
  uri: string;
  mimeType: string;
  fileKey: string | null;
  fileName: string | null;
}

interface UsageTool {
  id: string;
  toolKey: string;
  toolDefinition: { key: string; title: string } | null;
}

interface UsagePrompt {
  id: string;
  title: string;
}

interface MessageUsage {
  id: string;
  kind: 'prompt' | 'tool' | 'resource';
  toolName: string | null;
  latencyMs: number | null;
  errorMessage: string | null;
  input: Record<string, unknown> | null;
  output: unknown;
  artifactTool: UsageTool | null;
  artifactResource: UsageResource | null;
  artifactPrompt: UsagePrompt | null;
}

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  latencyMs: number | null;
  createdAt: string;
  metadata: {
    sources?: Source[];
    voiceNote?: { transcribed?: boolean; skipped?: boolean; tooLong?: boolean };
    file?: ChannelFileRecord;
    participantLimit?: number;
    source?: string;
    // What they wrote under a post, on its private message.
    commentText?: string;
    notSent?: boolean | string;
    member?: { id: string; name: string };
    unsent?: string;
  } | null;
  participant: {
    id: string;
    displayName: string | null;
    externalUserId: string;
    memory: { facts?: Record<string, string> } | null;
    // When they asked to stop promotions.
    marketingOptOutAt?: string | null;
    linkedUser: { id: string; name: string; image: string | null } | null;
  } | null;
  usages: MessageUsage[];
}

type Tab = 'overview' | 'conversations' | 'templates';

const PLATFORMS = [
  {
    id: utils.constants.CHANNEL_PLATFORM_TELEGRAM,
    label: 'Telegram',
    Icon: Telegram,
    enabled: true
  },
  {
    id: utils.constants.CHANNEL_PLATFORM_SLACK,
    label: 'Slack',
    Icon: UI.Icons.Slack,
    enabled: true
  },
  {
    id: utils.constants.CHANNEL_PLATFORM_WHATSAPP,
    label: 'WhatsApp',
    Icon: WhatsApp,
    enabled: true
  },
  {
    id: utils.constants.CHANNEL_PLATFORM_DISCORD,
    label: 'Discord',
    Icon: UI.Icons.Discord,
    enabled: true
  },
  {
    id: utils.constants.CHANNEL_PLATFORM_INSTAGRAM,
    label: 'Instagram',
    Icon: Instagram,
    enabled: true
  },
  {
    id: utils.constants.CHANNEL_PLATFORM_MESSENGER,
    label: 'Messenger',
    Icon: () => <UI.Icons.Messenger width={20} height={20} />,
    enabled: true
  }
];

const platformIcon = (platform: string) => {
  if (platform === utils.constants.CHANNEL_PLATFORM_TELEGRAM)
    return <Telegram />;

  if (platform === utils.constants.CHANNEL_PLATFORM_SLACK)
    return <UI.Icons.Slack width={20} height={20} />;

  if (platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP)
    return <WhatsApp />;

  if (platform === utils.constants.CHANNEL_PLATFORM_DISCORD)
    return <UI.Icons.Discord width={20} height={20} />;

  if (platform === utils.constants.CHANNEL_PLATFORM_INSTAGRAM)
    return <Instagram />;

  if (platform === utils.constants.CHANNEL_PLATFORM_MESSENGER)
    return <UI.Icons.Messenger width={20} height={20} />;

  return <ForumOutlined />;
};

const channelLabel = (channel: Channel): string => {
  if (channel.platform === utils.constants.CHANNEL_PLATFORM_TELEGRAM) {
    const bot = channel.metadata?.telegram?.bot;
    if (bot?.username) return `@${bot.username}`;
    if (bot?.firstName) return bot.firstName;
  }
  if (channel.platform === utils.constants.CHANNEL_PLATFORM_SLACK) {
    const bot = channel.metadata?.slack?.bot;
    if (bot?.username) return `@${bot.username}`;
    if (bot?.teamName) return bot.teamName;
  }
  if (channel.platform === utils.constants.CHANNEL_PLATFORM_DISCORD) {
    const bot = channel.metadata?.discord?.bot;
    if (bot?.username) return `@${bot.username}`;
    if (bot?.globalName) return bot.globalName;
  }
  if (channel.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP) {
    const bot = channel.metadata?.whatsapp?.bot;
    if (bot?.displayPhoneNumber) return bot.displayPhoneNumber;
    if (bot?.verifiedName) return bot.verifiedName;
  }
  if (channel.platform === utils.constants.CHANNEL_PLATFORM_INSTAGRAM) {
    const bot = channel.metadata?.instagram?.bot;
    if (bot?.username) return `@${bot.username}`;
    if (bot?.name) return bot.name;
  }
  if (channel.platform === utils.constants.CHANNEL_PLATFORM_MESSENGER) {
    const bot = channel.metadata?.messenger?.bot;
    if (bot?.name) return bot.name;
    if (bot?.username) return `@${bot.username}`;
  }
  return channel.platform;
};

/**
 * Values the API sends, mapped to a catalog key rather than to a string — the
 * same call `overview`'s `CHART_OPTIONS` makes. Typed as a union, so a typo
 * fails the build; an unrecognised value falls back to what the wire said,
 * which is better than a blank pill.
 */
const SCOPE_KEY = {
  [utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE]: 'scopePrivate',
  [utils.constants.CHANNEL_CONVERSATION_SCOPE_GROUP]: 'scopeGroup',
  [utils.constants.CHANNEL_CONVERSATION_SCOPE_CHANNEL]: 'scopeChannel'
} as const satisfies Record<string, keyof (typeof i18n.copy.CHANNELS)['en']>;

const ROLE_KEY = {
  [utils.constants.ROLE_MESSAGE_USER]: 'roleUser',
  [utils.constants.ROLE_MESSAGE_ASSISTANT]: 'roleAssistant',
  [utils.constants.ROLE_MESSAGE_SYSTEM]: 'roleSystem',
  [utils.constants.ROLE_MESSAGE_TOOL]: 'roleTool'
} as const satisfies Record<string, keyof (typeof i18n.copy.CHANNELS)['en']>;

const KIND_KEY = {
  [utils.constants.USAGE_KIND_PROMPT]: 'kindPrompt',
  [utils.constants.USAGE_KIND_TOOL]: 'kindTool',
  [utils.constants.USAGE_KIND_RESOURCE]: 'kindResource'
} as const satisfies Record<string, keyof (typeof i18n.copy.CHANNELS)['en']>;

const labelFor = (
  map: Record<string, keyof (typeof i18n.copy.CHANNELS)['en']>,
  value: string,
  t: ChannelsT
): string => {
  const key = map[value];
  return key ? t(key) : value;
};

const usageIcon = (kind: MessageUsage['kind']) => {
  if (kind === utils.constants.USAGE_KIND_TOOL) return <BuildOutlined />;
  if (kind === utils.constants.USAGE_KIND_RESOURCE)
    return <AttachFileOutlined />;
  return <AutoAwesomeOutlined />;
};

const usageLabel = (u: MessageUsage, t: ChannelsT): string => {
  if (u.kind === utils.constants.USAGE_KIND_TOOL) {
    const def = u.artifactTool?.toolDefinition;
    // http-endpoint / mcp-proxy back many tools per row, so their definition
    // title is just the generic parent — prefer the recorded specific name.
    const proxied =
      def?.key === utils.constants.TOOL_DEFINITION_KEY_HTTP_ENDPOINT ||
      def?.key === utils.constants.TOOL_DEFINITION_KEY_MCP_PROXY;
    return (
      (proxied ? u.toolName : def?.title) ||
      u.toolName ||
      def?.title ||
      u.artifactTool?.toolKey ||
      (typeof u.input?.name === 'string'
        ? (u.input.name as string)
        : t('fallbackTool'))
    );
  }
  if (u.kind === utils.constants.USAGE_KIND_RESOURCE) {
    return (
      u.artifactResource?.title ||
      u.artifactResource?.uri ||
      u.artifactTool?.toolDefinition?.title ||
      u.toolName ||
      u.artifactTool?.toolKey ||
      (typeof u.input?.uri === 'string'
        ? (u.input.uri as string)
        : typeof u.input?.name === 'string'
          ? (u.input.name as string)
          : t('fallbackResource'))
    );
  }
  // Proxied prompts have no artifact_prompt row — fall back to the recorded name.
  return u.artifactPrompt?.title || u.toolName || t('fallbackPrompt');
};

const extractUsageText = (output: unknown): string => {
  if (output == null) return '';
  if (typeof output === 'string') return output;
  const o = output as {
    content?: Array<{ type?: string; text?: string }>;
    messages?: Array<{ content?: unknown }>;
  };
  if (Array.isArray(o.content)) {
    const texts = o.content
      .filter(c => c?.type === 'text' && typeof c.text === 'string')
      .map(c => c.text as string);
    if (texts.length) return texts.join('\n');
  }
  if (Array.isArray(o.messages)) {
    const texts = o.messages
      .map(m => {
        const c = m?.content;
        if (typeof c === 'string') return c;
        if (
          c &&
          typeof c === 'object' &&
          (c as { type?: string }).type === 'text' &&
          typeof (c as { text?: string }).text === 'string'
        ) {
          return (c as { text: string }).text;
        }
        return '';
      })
      .filter(Boolean);
    if (texts.length) return texts.join('\n');
  }
  try {
    return JSON.stringify(output, null, 2);
  } catch {
    return '';
  }
};

const resourceAttachmentIcon = (mimeType: string) => {
  if (mimeType.startsWith('image/')) return <ImageOutlined />;
  if (mimeType.startsWith('video/')) return <VideocamOutlined />;
  if (mimeType.startsWith('audio/')) return <AudiotrackOutlined />;
  return <InsertDriveFileOutlined />;
};

const collectResourceAttachments = (
  usages: MessageUsage[]
): UsageResource[] => {
  const seen = new Set<string>();
  const out: UsageResource[] = [];
  for (const u of usages) {
    if (
      u.kind === utils.constants.USAGE_KIND_RESOURCE &&
      u.artifactResource &&
      !seen.has(u.artifactResource.id)
    ) {
      seen.add(u.artifactResource.id);
      out.push(u.artifactResource);
    }
  }
  return out;
};

type ChannelsT = Translate<(typeof i18n.copy.CHANNELS)['en']>;

const SlackRequirements = ({ t }: { t: ChannelsT }) => (
  <div className="slack-requirements">
    <div className="slack-requirements-group">
      <p className="slack-requirements-label">{t('scopesRequired')}</p>
      <div className="slack-scope-chips">
        {utils.constants.SLACK_REQUIRED_SCOPES.map(scope => (
          <code key={scope} className="slack-scope-chip">
            {scope}
          </code>
        ))}
      </div>
      <p className="slack-requirements-hint">{t('scopesRequiredHint')}</p>
    </div>
    <div className="slack-requirements-group">
      <p className="slack-requirements-label">{t('scopesRecommended')}</p>
      <div className="slack-scope-chips">
        {utils.constants.SLACK_RECOMMENDED_SCOPES.map(scope => (
          <code key={scope} className="slack-scope-chip">
            {scope}
          </code>
        ))}
      </div>
      <p className="slack-requirements-hint">{t('scopesRecommendedHint')}</p>
    </div>
    <div className="slack-requirements-group">
      <p className="slack-requirements-label">{t('botEvents')}</p>
      <div className="slack-scope-chips">
        {utils.constants.SLACK_BOT_EVENTS.map(event => (
          <code key={event} className="slack-scope-chip">
            {event}
          </code>
        ))}
      </div>
      <p className="slack-requirements-hint">{t('botEventsHint')}</p>
    </div>
  </div>
);

const DiscordRequirements = ({ t }: { t: ChannelsT }) => (
  <div className="slack-requirements">
    <div className="slack-requirements-group">
      <p className="slack-requirements-label">{t('discordIntents')}</p>
      <div className="slack-scope-chips">
        <code className="slack-scope-chip">MESSAGE CONTENT INTENT</code>
        <code className="slack-scope-chip">SERVER MEMBERS INTENT</code>
      </div>
      <p className="slack-requirements-hint">{t('discordIntentsHint')}</p>
    </div>
    <div className="slack-requirements-group">
      <p className="slack-requirements-label">{t('discordInviteScopes')}</p>
      <div className="slack-scope-chips">
        <code className="slack-scope-chip">bot</code>
        <code className="slack-scope-chip">applications.commands</code>
      </div>
      <p className="slack-requirements-hint">{t('discordInviteHint')}</p>
    </div>
  </div>
);

const WhatsappRequirements = ({ t }: { t: ChannelsT }) => (
  <div className="slack-requirements">
    <div className="slack-requirements-group">
      <p className="slack-requirements-label">{t('whatsappWebhookFields')}</p>
      <div className="slack-scope-chips">
        <code className="slack-scope-chip">messages</code>
        <code className="slack-scope-chip">message_template_status_update</code>
        <code className="slack-scope-chip">user_preferences</code>
      </div>
      <p className="slack-requirements-hint">
        {t('whatsappWebhookHintBefore')}
        <code>messages</code>
        {t('whatsappWebhookHintAfter')}
      </p>
      <p className="slack-requirements-hint">
        <code>message_template_status_update</code>
        {t('whatsappTemplateWebhookHint')}
      </p>
      <p className="slack-requirements-hint">
        <code>user_preferences</code>
        {t('whatsappPreferencesWebhookHint')}
      </p>
    </div>
    <div className="slack-requirements-group">
      <p className="slack-requirements-label">{t('whatsappCredentials')}</p>
      <p className="slack-requirements-hint">
        {t('whatsappCredentialsBefore')}
        <code>whatsapp_business_messaging</code>
        {t('whatsappCredentialsAfter')}
      </p>
      <p className="slack-requirements-hint">
        {t('whatsappTemplatesPermissionBefore')}
        <code>whatsapp_business_management</code>
        {t('whatsappTemplatesPermissionAfter')}
      </p>
    </div>
  </div>
);

// The list's tag for who answers a chat; none while the bot does.
const holderLabel = (holder: InboxHolder, t: ChannelsT): string | null =>
  holder.kind === 'bot'
    ? null
    : holder.kind === 'me'
      ? t('inboxTagMine')
      : holder.kind === 'other'
        ? t('inboxTagOther', { name: holder.name })
        : holder.handoff
          ? t('tagNeedsPerson')
          : t('tagPerson');

// How long the search waits after the last key before asking.
const SEARCH_WAIT_MS = 300;

// A search's results refresh once in this many inbox refreshes.
const SEARCH_REFRESH_EVERY = 6;

// How many chats the inbox list asks for at a time.
const CONVERSATIONS_PAGE = 200;

// How often an open inbox checks for new messages and who took which chat.
const INBOX_REFRESH_MS = 5000;

// How often the cards' chat and message counts refresh while a channel is
// open.
const COUNTS_REFRESH_MS = 15000;

// Placeholder bubbles while a chat loads: the customer on the left, the
// replies on the right.
const THREAD_SKELETON = [
  { user: true, width: '62%', lines: 2 },
  { user: false, width: '74%', lines: 3 },
  { user: true, width: '40%', lines: 1 },
  { user: false, width: '68%', lines: 2 },
  { user: true, width: '52%', lines: 2 }
];

export const Channels = ({ currentUserId }: { currentUserId?: string }) => {
  const router = useRouter();
  const snackbar = UI.Alert.useSnackbar();
  const t = i18n.useT(i18n.copy.CHANNELS);
  const tBroadcasts = i18n.useT(i18n.copy.BROADCASTS);
  const c = i18n.useT(i18n.copy.COMMON);

  const [channels, setChannels] = useState<Channel[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('overview');

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsStatus, setConversationsStatus] = useState<
    'idle' | 'pending' | 'resolved' | 'rejected'
  >('idle');
  const [activeConversation, setActiveConversation] =
    useState<Conversation | null>(null);
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all');
  // A support member only answers conversations: no settings, templates,
  // new channels or bot instructions.
  const [projectRole, setProjectRole] = useState<{
    projectId: string;
    role: string | null;
  } | null>(null);
  // How many chats the list asks for; "load more" raises it.
  const [listLimit, setListLimit] = useState(CONVERSATIONS_PAGE);
  // What the member typed to find a chat, and the part already asked for.
  const [searchText, setSearchText] = useState('');
  const searchRef = useRef('');
  const listLimitRef = useRef(CONVERSATIONS_PAGE);
  listLimitRef.current = listLimit;
  const [members, setMembers] = useState<InboxMember[]>([]);
  const membersProjectRef = useRef<string | null>(null);
  const messagesOrderRef = useRef(0);
  const listOrderRef = useRef(0);
  // What is on screen now, for answers that arrive late: a refresh asked for
  // one chat must not land on another, nor undo a change made after it left.
  const viewRef = useRef({
    channelId: null as string | null,
    conversationId: null as string | null,
    changedAt: 0
  });
  viewRef.current.channelId = selectedChannel?.id ?? null;
  viewRef.current.conversationId = activeConversation?.id ?? null;
  const contentRef = useRef<HTMLDivElement>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  // The reply box has focus; on a phone the status card makes way for the
  // keyboard.
  const [typingReply, setTypingReply] = useState(false);
  // The card with who answers the chat, hidden until asked for.
  const [statusOpen, setStatusOpen] = useState(false);
  useEffect(() => {
    setTypingReply(false);
    setStatusOpen(false);
  }, [activeConversation?.id]);
  const [messagesStatus, setMessagesStatus] = useState<
    'idle' | 'pending' | 'resolved' | 'rejected'
  >('idle');

  const [createValues, setCreateValues] = useState({
    platform: utils.constants.CHANNEL_PLATFORM_TELEGRAM as string,
    botToken: '',
    signingSecret: '',
    applicationId: '',
    publicKey: '',
    accessToken: '',
    phoneNumberId: '',
    verifyToken: '',
    appSecret: '',
    llmId: utils.constants.LLM_SYSTEM_DEFAULT as string
  });
  const [llms, setLlms] = useState<OrganizationLlm[]>([]);
  const [editingLlmId, setEditingLlmId] = useState<string | null>(null);
  const [savingLlm, setSavingLlm] = useState(false);
  const [savingDebounce, setSavingDebounce] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [clearingMemory, setClearingMemory] = useState(false);
  const [savingMarketing, setSavingMarketing] = useState(false);
  const [savingHandler, setSavingHandler] = useState(false);
  const [signupAvailable, setSignupAvailable] = useState(false);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [replaceTokenOpen, setReplaceTokenOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [deleteAlert, setDeleteAlert] = useState(false);
  const [viewingUsage, setViewingUsage] = useState<{
    usage: MessageUsage;
    message: Message;
    userMessage: Message | null;
  } | null>(null);

  const [status, setStatus] = useState<
    'idle' | 'pending' | 'resolved' | 'rejected'
  >('idle');

  const [panelWidth, setPanelWidth] = useState(480);
  const isResizing = useRef(false);
  const startX = useRef(0);
  const startWidth = useRef(0);

  const { id: organizationId, projectId } = router.query as {
    id: string;
    projectId: string;
  };
  const apiBase = `/organization/${organizationId}/project/${projectId}/channel`;
  // Unknown until the answer for this project is in: nothing to click on is
  // shown before then, so a support member never sees an admin's view.
  const roleKnown = !!projectId && projectRole?.projectId === projectId;
  const isSupport =
    roleKnown && projectRole?.role === utils.constants.USER_ROLE_SUPPORT;
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [broadcastsOpen, setBroadcastsOpen] = useState(false);

  // Off until the API says this environment can connect accounts.
  const [instagramAvailable, setInstagramAvailable] = useState(false);
  const [messengerAvailable, setMessengerAvailable] = useState(false);
  useEffect(() => {
    let current = true;
    const ask = (platform: string, set: (value: boolean) => void) =>
      utils
        .fetcher({ url: `/${platform}/available` })
        .then(data => {
          if (current) set(data?.available === true);
        })
        .catch(() => undefined);
    ask('instagram', setInstagramAvailable);
    ask('messenger', setMessengerAvailable);
    return () => {
      current = false;
    };
  }, []);

  const fetchChannels = async (signal?: AbortSignal) => {
    if (!organizationId || !projectId) return;
    setStatus('pending');
    try {
      const data = await utils.fetcher({
        url: apiBase,
        config: { credentials: 'include', signal }
      });
      if (signal?.aborted) return;
      if (data && !data.error) setChannels(data);
      setStatus('resolved');
    } catch {
      if (!signal?.aborted) setStatus('rejected');
    }
  };

  useEffect(() => {
    if (!organizationId || !projectId) return;
    const controller = new AbortController();
    fetchChannels(controller.signal);
    return () => controller.abort();
  }, [organizationId, projectId]);

  // Only the counts are taken: the rest of a channel may be mid-edit in the
  // drawer.
  const refreshCounts = async () => {
    if (!organizationId || !projectId) return;
    try {
      const data = await utils.fetcher({
        url: apiBase,
        config: { credentials: 'include' }
      });
      if (!Array.isArray(data)) return;
      const counts = new Map<string, Channel>(
        data.map((c: Channel) => [c.id, c])
      );
      const withCounts = (c: Channel): Channel => {
        const fresh = counts.get(c.id);
        return fresh
          ? {
              ...c,
              conversationCount: fresh.conversationCount,
              messageCount: fresh.messageCount
            }
          : c;
      };
      setChannels(prev => prev.map(withCounts));
      setSelectedChannel(prev => (prev ? withCounts(prev) : prev));
    } catch {
      // The next refresh tries again.
    }
  };

  useEffect(() => {
    if (!selectedChannel) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refreshCounts();
    }, COUNTS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [selectedChannel?.id]);

  // The chat on screen is being read, whatever the list said a moment
  // before the server recorded it.
  const asRead = (item: Conversation): Conversation =>
    item.unread && item.id === viewRef.current.conversationId
      ? { ...item, unread: false }
      : item;

  // Only the open chat, for who holds it, while a search fills the list.
  const fetchOpenConversation = async (
    channelId: string,
    conversationId: string
  ): Promise<Conversation | null> => {
    const askedAt = Date.now();
    try {
      const data = await utils.fetcher({
        url: `${apiBase}/${channelId}/conversation?limit=1&include=${conversationId}`,
        config: { credentials: 'include' }
      });
      if (
        !Array.isArray(data) ||
        viewRef.current.channelId !== channelId ||
        viewRef.current.changedAt > askedAt
      ) {
        return null;
      }
      const found = data.find(
        (item: Conversation) => item.id === conversationId
      );
      return found ? asRead(found) : null;
    } catch {
      return null;
    }
  };

  // `quiet`: refresh in place, as the inbox does every few seconds.
  const fetchConversations = async (
    channelId: string,
    quiet = false,
    include?: string
  ): Promise<Conversation[]> => {
    if (!quiet) {
      setConversations([]);
      setConversationsStatus('pending');
    }
    const askedAt = Date.now();
    const order = ++listOrderRef.current;
    const query = new URLSearchParams({ limit: String(listLimitRef.current) });
    if (searchRef.current) query.set('q', searchRef.current);
    // The chat on screen, or the one a link opens, even when it's an old one.
    const keep = include ?? viewRef.current.conversationId;
    if (keep) query.set('include', keep);
    try {
      const data = await utils.fetcher({
        url: `${apiBase}/${channelId}/conversation?${query}`,
        config: { credentials: 'include' }
      });
      if (viewRef.current.channelId !== channelId) return [];
      // An answer to an older question (a refresh sent before a search, say)
      // doesn't replace a newer one.
      if (order !== listOrderRef.current) return [];
      if (
        quiet &&
        (!data || data.error || viewRef.current.changedAt > askedAt)
      ) {
        return [];
      }
      const list: Conversation[] = (data && !data.error ? data : []).map(
        asRead
      );
      setConversations(list.filter(item => !item.outsideSearch));
      setConversationsStatus('resolved');
      return list;
    } catch {
      if (!quiet) setConversationsStatus('rejected');
      return [];
    }
  };

  // Who a chat can be passed to.
  useEffect(() => {
    if (!organizationId || !projectId || activeTab !== 'conversations') return;
    if (membersProjectRef.current === projectId) return;
    membersProjectRef.current = projectId;
    setMembers([]);
    utils
      .fetcher({
        url: `/organization/${organizationId}/project/${projectId}/member`,
        config: { credentials: 'include' }
      })
      .then(data => {
        if (membersProjectRef.current !== projectId) return;
        if (!Array.isArray(data)) {
          // Asked again the next time the tab opens.
          membersProjectRef.current = null;
          return;
        }
        setMembers(
          data.map(
            (row: {
              userId: string;
              user?: { name?: string | null; email?: string | null };
            }) => ({
              userId: row.userId,
              name: row.user?.name || row.user?.email || row.userId
            })
          )
        );
      })
      .catch(() => {
        if (membersProjectRef.current === projectId) {
          membersProjectRef.current = null;
        }
      });
  }, [organizationId, projectId, activeTab]);

  // `quiet`: keep the thread on screen while it reloads (after a reply).
  const fetchMessages = async (
    channelId: string,
    conversationId: string,
    quiet = false
  ) => {
    if (!quiet) {
      setMessages([]);
      setMessagesStatus('pending');
    }
    const askedAt = Date.now();
    const order = ++messagesOrderRef.current;
    try {
      const data = await utils.fetcher({
        url: `${apiBase}/${channelId}/conversation/${conversationId}/message`,
        config: { credentials: 'include' }
      });
      // The chat this was asked for is no longer the one open, or a newer
      // request for it has gone out since (a reply was just sent).
      if (
        viewRef.current.channelId !== channelId ||
        viewRef.current.conversationId !== conversationId ||
        order !== messagesOrderRef.current ||
        (quiet && viewRef.current.changedAt > askedAt)
      ) {
        return;
      }
      if (data && !data.error) setMessages(data);
      if (!quiet || (data && !data.error)) setMessagesStatus('resolved');
    } catch {
      // A refresh that failed leaves the thread, and a reply being typed,
      // as they are.
      if (!quiet) setMessagesStatus('rejected');
    }
  };

  // Home's tool health links a channel's tool call to the chat it ran in, as
  // ?channel=…&conversation=…. Opened once the channels are in, then dropped
  // from the URL so a refresh or a click elsewhere doesn't reopen it.
  useEffect(() => {
    const { channel: linkedChannel, conversation: linkedConversation } =
      router.query as { channel?: string; conversation?: string };
    if (!linkedChannel || !linkedConversation || status !== 'resolved') return;

    router.replace(
      { pathname: router.pathname, query: { id: organizationId, projectId } },
      undefined,
      { shallow: true }
    );

    const channel = channels.find(ch => ch.id === linkedChannel);
    if (!channel) return;
    setSelectedChannel(channel);
    setIsCreating(false);
    setActiveTab('conversations');
    setActiveConversation(null);
    setMessages([]);
    fetchConversations(channel.id, false, linkedConversation).then(list => {
      const conversation = list.find(item => item.id === linkedConversation);
      if (!conversation) return;
      setActiveConversation(conversation);
      fetchMessages(channel.id, conversation.id);
    });
  }, [status, channels, router.query.channel, router.query.conversation]);

  // Instagram's sign-in comes back as ?instagram=connected, with why it
  // didn't, or with ?instagram=pick and the accounts to pick from. Said once,
  // then dropped from the URL.
  const [instagramAccounts, setInstagramAccounts] = useState<string | null>(
    null
  );
  const instagramOutcome = (outcome: string) => {
    setInstagramAccounts(null);
    // Only the server's own codes are worded; anything else in the URL is
    // ignored.
    if (outcome === 'connected') {
      snackbar.success(t('toastChannelConnected'));
      fetchChannels();
    } else if (outcome === 'subscribe_failed') {
      snackbar.error(t('instagramSubscribeFailed'));
      fetchChannels();
    } else if (outcome === 'canceled') {
      snackbar.error(t('instagramCanceled'));
    } else if (outcome === 'conflict') {
      snackbar.error(t('instagramConflict'));
    } else if (outcome === 'other_account') {
      snackbar.error(t('instagramOtherAccount'));
    } else if (outcome === 'no_accounts') {
      snackbar.error(t('instagramNoAccounts'));
    } else if (outcome === 'limit') {
      snackbar.error(t('instagramLimit'));
    } else if (outcome === 'expired' || outcome === 'failed') {
      snackbar.error(t('instagramFailed'));
    }
  };
  useEffect(() => {
    const outcome = router.query.instagram;
    if (typeof outcome !== 'string' || !outcome) return;
    const accounts = router.query.pages;
    router.replace(
      { pathname: router.pathname, query: { id: organizationId, projectId } },
      undefined,
      { shallow: true }
    );
    if (outcome === 'pick' && typeof accounts === 'string' && accounts) {
      setInstagramAccounts(accounts);
    } else {
      instagramOutcome(outcome);
    }
  }, [router.query.instagram]);

  // Messenger's sign-in comes back the same way, or with ?messenger=pick and
  // the Pages to pick from.
  const [messengerPages, setMessengerPages] = useState<string | null>(null);
  const messengerOutcome = (outcome: string) => {
    setMessengerPages(null);
    if (outcome === 'connected') {
      snackbar.success(t('toastChannelConnected'));
      fetchChannels();
    } else if (outcome === 'subscribe_failed') {
      snackbar.error(t('messengerSubscribeFailed'));
      fetchChannels();
    } else if (outcome === 'canceled') {
      snackbar.error(t('messengerCanceled'));
    } else if (outcome === 'conflict') {
      snackbar.error(t('messengerConflict'));
    } else if (outcome === 'other_page') {
      snackbar.error(t('messengerOtherPage'));
    } else if (outcome === 'limit') {
      snackbar.error(t('messengerLimit'));
    } else if (outcome === 'no_pages') {
      snackbar.error(t('messengerNoPages'));
    } else if (outcome === 'expired' || outcome === 'failed') {
      snackbar.error(t('messengerFailed'));
    }
  };
  useEffect(() => {
    const outcome = router.query.messenger;
    if (typeof outcome !== 'string' || !outcome) return;
    const pages = router.query.pages;
    router.replace(
      { pathname: router.pathname, query: { id: organizationId, projectId } },
      undefined,
      { shallow: true }
    );
    if (outcome === 'pick' && typeof pages === 'string' && pages) {
      setMessengerPages(pages);
    } else {
      messengerOutcome(outcome);
    }
  }, [router.query.messenger]);

  // A chat opens at its newest message, where the reply box is.
  const messageCount = messages.length;
  useEffect(() => {
    if (!activeConversation || messagesStatus !== 'resolved') return;
    const content = contentRef.current;
    if (content) content.scrollTop = content.scrollHeight;
  }, [activeConversation?.id, messagesStatus, messageCount]);

  // The inbox stays current while it's open: new messages, and who took
  // which chat. Every few seconds, only while the page is in view.
  useEffect(() => {
    if (!selectedChannel || activeTab !== 'conversations') return;
    const channelId = selectedChannel.id;
    const openId = activeConversation?.id ?? null;
    let tick = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      tick += 1;
      const merge = (fresh: Conversation | null | undefined) => {
        if (!fresh) return;
        setActiveConversation(prev =>
          prev && prev.id === openId ? { ...prev, ...fresh } : prev
        );
      };
      // A search reads far more than the plain list, so its results refresh
      // less often; the open chat keeps its usual pace.
      if (searchRef.current && tick % SEARCH_REFRESH_EVERY !== 0) {
        if (openId) fetchOpenConversation(channelId, openId).then(merge);
      } else {
        fetchConversations(channelId, true).then(list => {
          if (openId) merge(list.find(item => item.id === openId));
        });
      }
      if (openId) fetchMessages(channelId, openId, true);
    }, INBOX_REFRESH_MS);
    return () => clearInterval(timer);
  }, [selectedChannel?.id, activeTab, activeConversation?.id]);

  useEffect(() => {
    if (!organizationId || !projectId) return;
    utils
      .fetcher({
        url: `/organization/${organizationId}/project/${projectId}/me`,
        config: { credentials: 'include' }
      })
      .then(data =>
        setProjectRole({
          projectId,
          role: typeof data?.role === 'string' ? data.role : null
        })
      )
      .catch(() => setProjectRole({ projectId, role: null }));
  }, [organizationId, projectId]);

  // A support member only has the conversations.
  useEffect(() => {
    if (!isSupport || !selectedChannel || activeTab === 'conversations') return;
    setActiveTab('conversations');
    fetchConversations(selectedChannel.id);
  }, [isSupport, selectedChannel?.id, activeTab]);

  const handleSelect = (channel: Channel) => {
    setReplaceTokenOpen(false);
    setSearchText('');
    searchRef.current = '';
    setSelectedChannel(channel);
    setIsCreating(false);
    setActiveConversation(null);
    setConversations([]);
    setMessages([]);
    if (isSupport) {
      setActiveTab('conversations');
      fetchConversations(channel.id);
    } else {
      setActiveTab('overview');
    }
  };

  const handleClose = () => {
    if (selectedChannel) refreshCounts();
    setSelectedChannel(null);
    setIsCreating(false);
    setActiveConversation(null);
  };

  const handleTabChange = (tab: Tab) => {
    setActiveTab(tab);
    if (tab === 'conversations' && selectedChannel) {
      setActiveConversation(null);
      fetchConversations(selectedChannel.id);
    }
  };

  const handleOpenConversation = (conversation: Conversation) => {
    if (!selectedChannel) return;
    // Opening it is reading it; the server records it with the messages.
    const opened = { ...conversation, unread: false };
    setActiveConversation(opened);
    setConversations(prev =>
      prev.map(conv => (conv.id === conversation.id ? opened : conv))
    );
    fetchMessages(selectedChannel.id, conversation.id);
  };

  const handleCreate = () => {
    setSelectedChannel(null);
    setIsCreating(true);
    setCreateValues({
      platform: utils.constants.CHANNEL_PLATFORM_TELEGRAM,
      botToken: '',
      signingSecret: '',
      applicationId: '',
      publicKey: '',
      accessToken: '',
      phoneNumberId: '',
      verifyToken: '',
      appSecret: '',
      llmId: utils.constants.LLM_SYSTEM_DEFAULT
    });
    setErrors({});
  };

  const fetchLlms = async (signal?: AbortSignal) => {
    if (!organizationId) return;
    try {
      const data = await utils.fetcher({
        url: `/organization/${organizationId}/llm`,
        config: { credentials: 'include', signal }
      });
      if (signal?.aborted) return;
      if (Array.isArray(data)) setLlms(data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    // The models are an admin's to see and pick.
    if (!organizationId || !roleKnown || isSupport) return;
    const controller = new AbortController();
    fetchLlms(controller.signal);
    return () => controller.abort();
  }, [organizationId, roleKnown, isSupport]);

  const handleChannelLlmChange = async (channelId: string, llmId: string) => {
    if (savingLlm) return;
    setSavingLlm(true);
    setEditingLlmId(channelId);
    try {
      const data = await utils.fetcher({
        url: `${apiBase}/${channelId}`,
        config: {
          method: 'PUT',
          credentials: 'include',
          body: JSON.stringify({ llmId: llmId || null })
        }
      });
      if (data && !data.error) {
        const next = llmId || null;
        setSelectedChannel(prev =>
          prev && prev.id === channelId ? { ...prev, llmId: next } : prev
        );
        setChannels(prev =>
          prev.map(c => (c.id === channelId ? { ...c, llmId: next } : c))
        );
        snackbar.success(t('toastModelUpdated'));
      } else {
        snackbar.error(data?.error?.message || t('toastModelUpdateFailed'));
      }
    } catch {
      snackbar.error(t('toastModelUpdateFailed'));
    } finally {
      setSavingLlm(false);
      setEditingLlmId(null);
    }
  };

  // Save some keys of a channel's `config`. Only the changed keys are sent
  // and the API merges them into what is stored, so two settings changed in
  // quick succession both land; the merged config comes back and replaces
  // the local copy.
  const patchChannelConfig = async (
    channelId: string,
    patch: Record<string, unknown>
  ): Promise<boolean> => {
    const data = await utils.fetcher({
      url: `${apiBase}/${channelId}`,
      config: {
        method: 'PUT',
        credentials: 'include',
        body: JSON.stringify({ configPatch: patch })
      }
    });
    if (!data || data.error) {
      throw new Error(data?.error?.message || '');
    }
    const config = data.config ?? null;
    setSelectedChannel(prev =>
      prev && prev.id === channelId ? { ...prev, config } : prev
    );
    setChannels(prev =>
      prev.map(c => (c.id === channelId ? { ...c, config } : c))
    );
    return true;
  };

  // How long the bot waits for a participant to stop typing before answering.
  // People send a thought across several messages; buffering lets one reply
  // cover all of them.
  const handleDebounceChange = async (channelId: string, value: string) => {
    if (savingDebounce) return;
    const debounceMs = Number(value);
    setSavingDebounce(true);
    try {
      await patchChannelConfig(channelId, { debounceMs });
      snackbar.success(
        debounceMs === utils.constants.CHANNEL_DEBOUNCE_DISABLED
          ? t('toastReplyEveryMessage')
          : t('toastReplyTimingUpdated')
      );
    } catch (error: any) {
      snackbar.error(error?.message || t('toastReplyTimingFailed'));
    } finally {
      setSavingDebounce(false);
    }
  };

  const saveChannelConfig = async (
    channelId: string,
    patch: Record<string, unknown>,
    successMessage: string,
    failureMessage?: string
  ): Promise<boolean> => {
    if (savingConfig) return false;
    setSavingConfig(true);
    try {
      await patchChannelConfig(channelId, patch);
      snackbar.success(successMessage);
      return true;
    } catch (error: any) {
      snackbar.error(
        failureMessage || error?.message || t('toastChannelUpdateFailed')
      );
      return false;
    } finally {
      setSavingConfig(false);
    }
  };

  // Who has a chat, read again after the server said someone else does.
  const refreshHolder = (channelId: string, conversationId: string) =>
    fetchConversations(channelId, true).then(list => {
      const fresh = list.find(item => item.id === conversationId);
      if (fresh) {
        setActiveConversation(prev =>
          prev && prev.id === conversationId ? { ...prev, ...fresh } : prev
        );
      }
    });

  // A search waits for a pause in the typing, then asks the server, which
  // looks through every chat of the channel.
  useEffect(() => {
    if (!selectedChannel || activeTab !== 'conversations') return;
    const text = searchText.trim();
    if (text === searchRef.current) return;
    const timer = setTimeout(() => {
      searchRef.current = text;
      fetchConversations(selectedChannel.id, true);
    }, SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [searchText, selectedChannel?.id, activeTab]);

  // More chats were asked for: read the longer list.
  useEffect(() => {
    if (listLimit === CONVERSATIONS_PAGE || !selectedChannel) return;
    fetchConversations(selectedChannel.id, true);
  }, [listLimit]);

  const handleConversationHandler = async (
    channelId: string,
    conversationId: string,
    handler: 'bot' | 'human',
    options: { assigneeId?: string; takeOver?: boolean } = {}
  ) => {
    if (savingHandler) return;
    setSavingHandler(true);
    try {
      const data = await utils.fetcher({
        url: `${apiBase}/${channelId}/conversation/${conversationId}/handler`,
        config: {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ handler, ...options })
        }
      });
      if (data && !data.error) {
        const {
          humanAt = null,
          metadata = null,
          assignedUserId = null
        } = data as Conversation;
        const assigneeName =
          members.find(member => member.userId === assignedUserId)?.name ??
          null;
        const patch = { humanAt, metadata, assignedUserId, assigneeName };
        viewRef.current.changedAt = Date.now();
        setActiveConversation(prev =>
          prev && prev.id === conversationId ? { ...prev, ...patch } : prev
        );
        setConversations(prev =>
          prev.map(conv =>
            conv.id === conversationId ? { ...conv, ...patch } : conv
          )
        );
        snackbar.success(
          t(
            handler === 'bot'
              ? 'toastHandlerBot'
              : options.assigneeId && options.assigneeId !== currentUserId
                ? 'toastAssigned'
                : 'toastTaken',
            { name: assigneeName ?? '' }
          )
        );
      } else if (data?.code === 'held') {
        // A teammate took it a moment ago: say so, and show who.
        snackbar.error(t('inboxHeldToast'));
        refreshHolder(channelId, conversationId);
      } else {
        snackbar.error(
          data?.code === 'not_member'
            ? t('inboxNotMember')
            : typeof data?.error === 'string'
              ? data.error
              : t('toastHandlerFailed')
        );
      }
    } catch {
      snackbar.error(t('toastHandlerFailed'));
    } finally {
      setSavingHandler(false);
    }
  };

  const handleClearMemory = async (
    channelId: string,
    participantId: string
  ) => {
    if (clearingMemory) return;
    setClearingMemory(true);
    try {
      const data = await utils.fetcher({
        url: `${apiBase}/${channelId}/participant/${participantId}/memory`,
        config: { method: 'DELETE', credentials: 'include' }
      });
      if (data && !data.error) {
        setMessages(prev =>
          prev.map(m =>
            m.participant?.id === participantId
              ? { ...m, participant: { ...m.participant, memory: null } }
              : m
          )
        );
        snackbar.success(t('toastMemoryCleared'));
      } else {
        snackbar.error(data?.error?.message || t('toastMemoryClearFailed'));
      }
    } catch {
      snackbar.error(t('toastMemoryClearFailed'));
    } finally {
      setClearingMemory(false);
    }
  };

  const handleMarketing = async (
    channelId: string,
    participantId: string,
    optedOut: boolean
  ) => {
    if (savingMarketing) return;
    setSavingMarketing(true);
    try {
      const data = await utils.fetcher({
        url: `${apiBase}/${channelId}/participant/${participantId}/marketing`,
        config: {
          method: 'PUT',
          credentials: 'include',
          body: JSON.stringify({ optedOut })
        }
      });
      if (data && !data.error) {
        setMessages(prev =>
          prev.map(m =>
            m.participant?.id === participantId
              ? {
                  ...m,
                  participant: {
                    ...m.participant,
                    marketingOptOutAt: data.marketingOptOutAt ?? null
                  }
                }
              : m
          )
        );
      } else {
        snackbar.error(t('toastMarketingFailed'));
      }
    } catch {
      snackbar.error(t('toastMarketingFailed'));
    } finally {
      setSavingMarketing(false);
    }
  };

  const handleCreateSubmit = async () => {
    if (submitting) return;
    setErrors({});

    const isSlack =
      createValues.platform === utils.constants.CHANNEL_PLATFORM_SLACK;
    const isDiscord =
      createValues.platform === utils.constants.CHANNEL_PLATFORM_DISCORD;
    const isWhatsapp =
      createValues.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP;

    const nextErrors: Record<string, string> = {};
    // WhatsApp authenticates with an access token (not a bot token); every other
    // platform uses a bot token.
    if (!isWhatsapp && !createValues.botToken.trim()) {
      nextErrors.botToken = t('errorBotToken');
    }
    if (isSlack && !createValues.signingSecret.trim()) {
      nextErrors.signingSecret = t('errorSigningSecret');
    }
    if (isDiscord && !createValues.applicationId.trim()) {
      nextErrors.applicationId = t('errorApplicationId');
    }
    if (isDiscord && !createValues.publicKey.trim()) {
      nextErrors.publicKey = t('errorPublicKey');
    }
    if (isWhatsapp && !createValues.accessToken.trim()) {
      nextErrors.accessToken = t('errorAccessToken');
    }
    if (isWhatsapp && !createValues.phoneNumberId.trim()) {
      nextErrors.phoneNumberId = t('errorPhoneNumberId');
    }
    if (isWhatsapp && !createValues.verifyToken.trim()) {
      nextErrors.verifyToken = t('errorVerifyToken');
    }
    if (isWhatsapp && !createValues.appSecret.trim()) {
      nextErrors.appSecret = t('errorAppSecret');
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const credentials: Record<string, string> = isWhatsapp
      ? {
          accessToken: createValues.accessToken.trim(),
          phoneNumberId: createValues.phoneNumberId.trim(),
          verifyToken: createValues.verifyToken.trim(),
          appSecret: createValues.appSecret.trim()
        }
      : { botToken: createValues.botToken.trim() };
    if (isSlack) {
      credentials.signingSecret = createValues.signingSecret.trim();
    }
    if (isDiscord) {
      credentials.applicationId = createValues.applicationId.trim();
      credentials.publicKey = createValues.publicKey.trim();
    }

    const body: Record<string, unknown> = {
      platform: createValues.platform,
      credentials,
      llmId:
        createValues.llmId === utils.constants.LLM_SYSTEM_DEFAULT
          ? null
          : createValues.llmId
    };

    setSubmitting(true);
    try {
      const data = await utils.fetcher({
        url: apiBase,
        config: {
          method: 'POST',
          credentials: 'include',
          body: JSON.stringify(body)
        }
      });

      if (data && !data.error) {
        setIsCreating(false);
        await fetchChannels();
        setSelectedChannel({ ...data, hasCredentials: true });
        setActiveTab('overview');
        snackbar.success(t('toastChannelConnected'));
      } else {
        snackbar.error(data?.error || t('toastChannelCreateFailed'));
      }
    } catch {
      snackbar.error(t('toastChannelCreateFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusToggle = async () => {
    if (!selectedChannel || statusUpdating) return;
    const next =
      selectedChannel.status === utils.constants.STATUS_ACTIVE
        ? utils.constants.STATUS_DISABLED
        : utils.constants.STATUS_ACTIVE;
    setStatusUpdating(true);
    try {
      const data = await utils.fetcher({
        url: `${apiBase}/${selectedChannel.id}`,
        config: {
          method: 'PUT',
          credentials: 'include',
          body: JSON.stringify({ status: next })
        }
      });
      if (data && !data.error) {
        setSelectedChannel(prev =>
          prev ? { ...prev, ...data, hasCredentials: true } : prev
        );
        setChannels(prev =>
          prev.map(c =>
            c.id === selectedChannel.id ? { ...c, status: next } : c
          )
        );
        snackbar.success(
          next === utils.constants.STATUS_ACTIVE
            ? t('toastChannelEnabled')
            : t('toastChannelDisabled')
        );
      } else {
        snackbar.error(data?.error || t('toastChannelUpdateFailed'));
      }
    } catch {
      snackbar.error(t('toastChannelUpdateFailed'));
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedChannel || submitting) return;
    setSubmitting(true);
    try {
      const data = await utils.fetcher({
        url: `${apiBase}/${selectedChannel.id}`,
        config: { method: 'DELETE', credentials: 'include' }
      });
      if (data && !data.error) {
        setDeleteAlert(false);
        setSelectedChannel(null);
        fetchChannels();
        snackbar.success(t('toastChannelRemoved'));
      } else {
        snackbar.error(data?.error || t('toastChannelRemoveFailed'));
      }
    } catch {
      snackbar.error(t('toastChannelRemoveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenResource = (resourceId: string) => {
    router.push(
      `/organization/${organizationId}/project/${projectId}/resources?selected=${resourceId}`
    );
  };

  const handleOpenTool = (artifactToolId: string) => {
    router.push(
      `/organization/${organizationId}/project/${projectId}/tools?selected=${artifactToolId}`
    );
  };

  const handleOpenPrompt = (promptId: string) => {
    router.push(
      `/organization/${organizationId}/project/${projectId}/prompts?selected=${promptId}`
    );
  };

  const handleResizeStart = (e: React.MouseEvent) => {
    isResizing.current = true;
    startX.current = e.clientX;
    startWidth.current = panelWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const move = (ev: MouseEvent) => {
      if (!isResizing.current) return;
      const diff = startX.current - ev.clientX;
      const next = Math.max(
        360,
        Math.min(startWidth.current + diff, window.innerWidth - 300)
      );
      setPanelWidth(next);
    };
    const end = () => {
      isResizing.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', end);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', end);
  };

  const showRightPanel = !!selectedChannel || isCreating;
  const isActive = selectedChannel?.status === utils.constants.STATUS_ACTIVE;
  const selectedProblem = utils.readChannelProblem(selectedChannel?.metadata);

  return (
    <Wrapper panelWidth={panelWidth}>
      {messengerPages && (
        <MetaAccountPicker
          connectUrl={`/organization/${organizationId}/project/${projectId}/messenger-connect`}
          title={t('messengerPickTitle')}
          hint={t('messengerPickHint')}
          pagesToken={messengerPages}
          onDone={messengerOutcome}
        />
      )}
      {instagramAccounts && (
        <MetaAccountPicker
          connectUrl={`/organization/${organizationId}/project/${projectId}/instagram-connect`}
          title={t('instagramPickTitle')}
          hint={t('instagramPickHint')}
          pagesToken={instagramAccounts}
          onDone={instagramOutcome}
        />
      )}
      <div className={`channels-list ${showRightPanel ? 'has-selection' : ''}`}>
        <div className="channels-header">
          <div className="channels-header-text">
            <h1 className="channels-title">{t('title')}</h1>
            <p className="channels-subtitle">{t('subtitle')}</p>
          </div>
          {roleKnown && !isSupport && (
            <div className="channels-header-actions">
              <UI.Button size="small" onClick={() => setInstructionsOpen(true)}>
                <TuneOutlined />
                <span className="button-text">{t('botInstructions')}</span>
              </UI.Button>
              {/* With no channels, the empty state has its own Add button. */}
              {channels.length > 0 && (
                <>
                  <UI.Button
                    size="small"
                    onClick={() => setBroadcastsOpen(true)}
                  >
                    <CampaignOutlined />
                    <span className="button-text">{tBroadcasts('open')}</span>
                  </UI.Button>
                  <UI.Button
                    variant="contained"
                    size="small"
                    onClick={handleCreate}
                  >
                    <Add />
                    <span className="button-text">{t('addChannel')}</span>
                  </UI.Button>
                </>
              )}
            </div>
          )}
        </div>
        <BotInstructions
          organizationId={organizationId}
          projectId={projectId}
          open={instructionsOpen}
          onClose={() => setInstructionsOpen(false)}
        />
        {!isSupport && (
          <Broadcasts
            organizationId={organizationId}
            projectId={projectId}
            channels={channels.map(channel => ({
              id: channel.id,
              platform: channel.platform,
              label: channelLabel(channel),
              conversationCount: channel.conversationCount
            }))}
            open={broadcastsOpen}
            onClose={() => setBroadcastsOpen(false)}
          />
        )}

        {((status === 'pending' && channels.length === 0) || !roleKnown) && (
          <div className="channels-items">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="channel-item channel-item-skeleton">
                <UI.Skeleton variant="rounded" width={36} height={36} />
                <div style={{ flex: 1 }}>
                  <UI.Skeleton variant="text" width="40%" height={18} />
                  <UI.Skeleton variant="text" width="60%" height={12} />
                </div>
              </div>
            ))}
          </div>
        )}

        {status !== 'pending' && roleKnown && channels.length === 0 && (
          <div className="channels-empty-state">
            <ForumOutlined />
            <h3>{t('emptyTitle')}</h3>
            <p>{t(isSupport ? 'emptyTextSupport' : 'emptyText')}</p>
            {!isSupport && (
              <UI.Button
                variant="contained"
                size="small"
                onClick={handleCreate}
              >
                <Add />
                <span className="button-text">{t('addChannel')}</span>
              </UI.Button>
            )}
          </div>
        )}

        <div className="channels-items">
          {(roleKnown ? channels : []).map(channel => {
            const active = channel.status === utils.constants.STATUS_ACTIVE;
            const broken =
              active && !!utils.readChannelProblem(channel.metadata);
            return (
              <div
                key={channel.id}
                className={`channel-item ${selectedChannel?.id === channel.id ? 'active' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => handleSelect(channel)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelect(channel);
                  }
                }}
              >
                <div className="channel-item-icon">
                  {platformIcon(channel.platform)}
                </div>
                <div className="channel-item-body">
                  <p className="channel-item-title">{channelLabel(channel)}</p>
                  <p className="channel-item-meta">
                    <span>
                      {t.plural(
                        'countConversations',
                        channel.conversationCount
                      )}
                    </span>
                    <span>·</span>
                    <span>
                      {t.plural('countMessages', channel.messageCount)}
                    </span>
                  </p>
                </div>
                <span
                  className={`channel-status-pill ${broken ? 'is-problem' : active ? 'is-active' : 'is-disabled'}`}
                >
                  {t(
                    broken
                      ? 'statusProblem'
                      : active
                        ? 'statusActive'
                        : 'statusDisabled'
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {showRightPanel && (
        <div
          className={`channel-panel ${activeConversation ? 'has-conversation' : ''}`}
        >
          <div
            className="panel-resize-handle"
            onMouseDown={handleResizeStart}
          />
          <div className="panel-header">
            {activeConversation ? (
              <IconButton
                className="panel-back-inline"
                onClick={() => setActiveConversation(null)}
              >
                <ArrowBack />
              </IconButton>
            ) : (
              <IconButton className="panel-back-btn" onClick={handleClose}>
                <ArrowBack />
              </IconButton>
            )}
            <h2 className="panel-title">
              {isCreating
                ? t('panelConnect')
                : activeConversation
                  ? activeConversation.title || t('panelConversation')
                  : selectedChannel
                    ? channelLabel(selectedChannel)
                    : ''}
            </h2>
            <div className="panel-actions">
              {selectedChannel && activeConversation && (
                <ChatStatusToggle
                  holder={holderOf(
                    activeConversation,
                    selectedChannel.config,
                    currentUserId,
                    t('inboxSomeone')
                  )}
                  open={statusOpen}
                  onToggle={() => setStatusOpen(open => !open)}
                />
              )}
              <IconButton className="panel-close-btn" onClick={handleClose}>
                <Close />
              </IconButton>
            </div>
          </div>

          {selectedChannel &&
            !isCreating &&
            !activeConversation &&
            !isSupport && (
              <div className="panel-tabs">
                <button
                  type="button"
                  className={`panel-tab ${activeTab === 'overview' ? 'active' : ''}`}
                  onClick={() => handleTabChange('overview')}
                >
                  {t('tabOverview')}
                </button>
                <button
                  type="button"
                  className={`panel-tab ${activeTab === 'conversations' ? 'active' : ''}`}
                  onClick={() => handleTabChange('conversations')}
                >
                  {t('tabConversations')}
                </button>
                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_WHATSAPP && (
                  <button
                    type="button"
                    className={`panel-tab ${activeTab === 'templates' ? 'active' : ''}`}
                    onClick={() => handleTabChange('templates')}
                  >
                    {t('tabTemplates')}
                  </button>
                )}
              </div>
            )}

          <div className="panel-content" ref={contentRef}>
            {isCreating && (
              <div className="panel-edit-form">
                <div className="panel-section">
                  <p className="panel-section-label">{t('platform')}</p>
                  <div className="panel-platform-grid">
                    {PLATFORMS.map(({ id, label, Icon, enabled: listed }) => {
                      const enabled =
                        listed &&
                        (id !== utils.constants.CHANNEL_PLATFORM_INSTAGRAM ||
                          instagramAvailable) &&
                        (id !== utils.constants.CHANNEL_PLATFORM_MESSENGER ||
                          messengerAvailable);
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={!enabled || submitting}
                          className={`panel-platform-option ${createValues.platform === id ? 'active' : ''}`}
                          onClick={() =>
                            setCreateValues(prev => ({ ...prev, platform: id }))
                          }
                        >
                          <Icon />
                          <span className="panel-platform-label">{label}</span>
                          {!enabled && (
                            <span className="panel-platform-soon">
                              {t('platformSoon')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <UI.Select
                  label={t('languageModel')}
                  name="llmId"
                  value={createValues.llmId}
                  disabled={submitting}
                  helperText={
                    llms.length === 0 ? t('llmHelpEmpty') : t('llmHelp')
                  }
                  options={[
                    {
                      label: t('systemDefault'),
                      value: utils.constants.LLM_SYSTEM_DEFAULT
                    },
                    ...llms.map(llm => ({ label: llm.name, value: llm.id }))
                  ]}
                  onChange={e => {
                    const value = e.target.value as string;
                    setCreateValues(prev => ({ ...prev, llmId: value }));
                  }}
                />

                {createValues.platform ===
                  utils.constants.CHANNEL_PLATFORM_TELEGRAM && (
                  <UI.Input
                    label={t('botToken')}
                    name="botToken"
                    type="password"
                    placeholder="123456:ABC-DEF..."
                    value={createValues.botToken}
                    disabled={submitting}
                    error={!!errors.botToken}
                    helperText={errors.botToken || t('telegramTokenHelp')}
                    onChange={e => {
                      setCreateValues(prev => ({
                        ...prev,
                        botToken: e.target.value
                      }));
                      if (errors.botToken) {
                        setErrors(prev => {
                          const n = { ...prev };
                          delete n.botToken;
                          return n;
                        });
                      }
                    }}
                  />
                )}

                {createValues.platform ===
                  utils.constants.CHANNEL_PLATFORM_SLACK && (
                  <>
                    <UI.Input
                      label={t('botToken')}
                      name="botToken"
                      type="password"
                      placeholder="xoxb-..."
                      value={createValues.botToken}
                      disabled={submitting}
                      error={!!errors.botToken}
                      helperText={errors.botToken || t('slackTokenHelp')}
                      onChange={e => {
                        setCreateValues(prev => ({
                          ...prev,
                          botToken: e.target.value
                        }));
                        if (errors.botToken) {
                          setErrors(prev => {
                            const n = { ...prev };
                            delete n.botToken;
                            return n;
                          });
                        }
                      }}
                    />
                    <UI.Input
                      label={t('signingSecret')}
                      name="signingSecret"
                      type="password"
                      placeholder={t('signingSecretPlaceholder')}
                      value={createValues.signingSecret}
                      disabled={submitting}
                      error={!!errors.signingSecret}
                      helperText={
                        errors.signingSecret || t('signingSecretHelp')
                      }
                      onChange={e => {
                        setCreateValues(prev => ({
                          ...prev,
                          signingSecret: e.target.value
                        }));
                        if (errors.signingSecret) {
                          setErrors(prev => {
                            const n = { ...prev };
                            delete n.signingSecret;
                            return n;
                          });
                        }
                      }}
                    />
                    <SlackRequirements t={t} />
                    <p className="panel-toggle-hint">
                      {t('slackAfterConnect')}
                    </p>
                  </>
                )}

                {createValues.platform ===
                  utils.constants.CHANNEL_PLATFORM_DISCORD && (
                  <>
                    <UI.Input
                      label={t('botToken')}
                      name="botToken"
                      type="password"
                      placeholder={t('discordTokenPlaceholder')}
                      value={createValues.botToken}
                      disabled={submitting}
                      error={!!errors.botToken}
                      helperText={errors.botToken || t('discordTokenHelp')}
                      onChange={e => {
                        setCreateValues(prev => ({
                          ...prev,
                          botToken: e.target.value
                        }));
                        if (errors.botToken) {
                          setErrors(prev => {
                            const n = { ...prev };
                            delete n.botToken;
                            return n;
                          });
                        }
                      }}
                    />
                    <UI.Input
                      label={t('applicationId')}
                      name="applicationId"
                      placeholder={t('applicationIdPlaceholder')}
                      value={createValues.applicationId}
                      disabled={submitting}
                      error={!!errors.applicationId}
                      helperText={
                        errors.applicationId || t('applicationIdHelp')
                      }
                      onChange={e => {
                        setCreateValues(prev => ({
                          ...prev,
                          applicationId: e.target.value
                        }));
                        if (errors.applicationId) {
                          setErrors(prev => {
                            const n = { ...prev };
                            delete n.applicationId;
                            return n;
                          });
                        }
                      }}
                    />
                    <UI.Input
                      label={t('publicKey')}
                      name="publicKey"
                      placeholder={t('publicKeyPlaceholder')}
                      value={createValues.publicKey}
                      disabled={submitting}
                      error={!!errors.publicKey}
                      helperText={errors.publicKey || t('publicKeyHelp')}
                      onChange={e => {
                        setCreateValues(prev => ({
                          ...prev,
                          publicKey: e.target.value
                        }));
                        if (errors.publicKey) {
                          setErrors(prev => {
                            const n = { ...prev };
                            delete n.publicKey;
                            return n;
                          });
                        }
                      }}
                    />
                    <DiscordRequirements t={t} />
                    <p className="panel-toggle-hint">
                      {t('discordAfterConnect')}
                    </p>
                  </>
                )}

                {createValues.platform ===
                  utils.constants.CHANNEL_PLATFORM_WHATSAPP && (
                  <>
                    <WhatsappSignup
                      projectBase={`/organization/${organizationId}/project/${projectId}`}
                      llmId={
                        createValues.llmId ===
                        utils.constants.LLM_SYSTEM_DEFAULT
                          ? null
                          : createValues.llmId
                      }
                      disabled={submitting}
                      onAvailability={setSignupAvailable}
                      tokenOpen={tokenOpen}
                      onToggleToken={() => setTokenOpen(open => !open)}
                      onConnected={async channel => {
                        setIsCreating(false);
                        await fetchChannels();
                        setSelectedChannel({
                          ...(channel as unknown as Channel),
                          hasCredentials: true
                        });
                        setActiveTab('overview');
                        snackbar.success(t('toastChannelConnected'));
                      }}
                    />
                    {(!signupAvailable || tokenOpen) && (
                      <>
                        <UI.Input
                          label={t('accessToken')}
                          name="accessToken"
                          type="password"
                          placeholder={t('accessTokenPlaceholder')}
                          value={createValues.accessToken}
                          disabled={submitting}
                          error={!!errors.accessToken}
                          helperText={
                            errors.accessToken || t('accessTokenHelp')
                          }
                          onChange={e => {
                            setCreateValues(prev => ({
                              ...prev,
                              accessToken: e.target.value
                            }));
                            if (errors.accessToken) {
                              setErrors(prev => {
                                const n = { ...prev };
                                delete n.accessToken;
                                return n;
                              });
                            }
                          }}
                        />
                        <UI.Input
                          label={t('phoneNumberId')}
                          name="phoneNumberId"
                          placeholder={t('phoneNumberIdPlaceholder')}
                          value={createValues.phoneNumberId}
                          disabled={submitting}
                          error={!!errors.phoneNumberId}
                          helperText={
                            errors.phoneNumberId || t('phoneNumberIdHelp')
                          }
                          onChange={e => {
                            setCreateValues(prev => ({
                              ...prev,
                              phoneNumberId: e.target.value
                            }));
                            if (errors.phoneNumberId) {
                              setErrors(prev => {
                                const n = { ...prev };
                                delete n.phoneNumberId;
                                return n;
                              });
                            }
                          }}
                        />
                        <UI.Input
                          label={t('verifyToken')}
                          name="verifyToken"
                          placeholder={t('verifyTokenPlaceholder')}
                          value={createValues.verifyToken}
                          disabled={submitting}
                          error={!!errors.verifyToken}
                          helperText={
                            errors.verifyToken || t('verifyTokenHelp')
                          }
                          onChange={e => {
                            setCreateValues(prev => ({
                              ...prev,
                              verifyToken: e.target.value
                            }));
                            if (errors.verifyToken) {
                              setErrors(prev => {
                                const n = { ...prev };
                                delete n.verifyToken;
                                return n;
                              });
                            }
                          }}
                        />
                        <UI.Input
                          label={t('appSecret')}
                          name="appSecret"
                          type="password"
                          placeholder={t('appSecretPlaceholder')}
                          value={createValues.appSecret}
                          disabled={submitting}
                          error={!!errors.appSecret}
                          helperText={errors.appSecret || t('appSecretHelp')}
                          onChange={e => {
                            setCreateValues(prev => ({
                              ...prev,
                              appSecret: e.target.value
                            }));
                            if (errors.appSecret) {
                              setErrors(prev => {
                                const n = { ...prev };
                                delete n.appSecret;
                                return n;
                              });
                            }
                          }}
                        />
                        <WhatsappRequirements t={t} />
                        <p className="panel-toggle-hint">
                          {t('whatsappAfterConnect')}
                        </p>
                        <p className="panel-toggle-hint">
                          {t('whatsappMoveNumber')}{' '}
                          <a
                            href={t('whatsappMoveNumberUrl')}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {t('whatsappMoveNumberLink')}
                          </a>
                        </p>
                      </>
                    )}
                  </>
                )}

                {createValues.platform ===
                  utils.constants.CHANNEL_PLATFORM_MESSENGER && (
                  <MessengerConnect
                    projectBase={`/organization/${organizationId}/project/${projectId}`}
                    llmId={
                      createValues.llmId === utils.constants.LLM_SYSTEM_DEFAULT
                        ? null
                        : createValues.llmId
                    }
                    disabled={submitting}
                  />
                )}

                {createValues.platform ===
                  utils.constants.CHANNEL_PLATFORM_INSTAGRAM && (
                  <InstagramConnect
                    projectBase={`/organization/${organizationId}/project/${projectId}`}
                    llmId={
                      createValues.llmId === utils.constants.LLM_SYSTEM_DEFAULT
                        ? null
                        : createValues.llmId
                    }
                    disabled={submitting}
                  />
                )}

                <div className="panel-edit-actions">
                  {/* With Meta's window offered, the form's own Connect is
                      for the token fields only. Instagram and Messenger
                      connect only by signing in. */}
                  {createValues.platform !==
                    utils.constants.CHANNEL_PLATFORM_INSTAGRAM &&
                    createValues.platform !==
                      utils.constants.CHANNEL_PLATFORM_MESSENGER &&
                    (createValues.platform !==
                      utils.constants.CHANNEL_PLATFORM_WHATSAPP ||
                      !signupAvailable ||
                      tokenOpen) && (
                      <UI.Button
                        variant="contained"
                        size="small"
                        disabled={submitting}
                        onClick={handleCreateSubmit}
                      >
                        {submitting ? t('connecting') : t('connect')}
                      </UI.Button>
                    )}
                  <UI.Button
                    size="small"
                    disabled={submitting}
                    onClick={() => setIsCreating(false)}
                  >
                    {c('cancel')}
                  </UI.Button>
                </div>
              </div>
            )}

            {selectedChannel &&
              !isCreating &&
              activeTab === 'templates' &&
              selectedChannel.platform ===
                utils.constants.CHANNEL_PLATFORM_WHATSAPP && (
                <WhatsappTemplates
                  channelPath={`${apiBase}/${selectedChannel.id}`}
                />
              )}

            {selectedChannel && !isCreating && activeTab === 'overview' && (
              <div>
                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_TELEGRAM &&
                  selectedChannel.metadata?.telegram?.bot && (
                    <div className="panel-bot-card">
                      <div className="panel-bot-avatar">
                        <Telegram />
                      </div>
                      <div className="panel-bot-text">
                        <p className="panel-bot-name">
                          {selectedChannel.metadata.telegram.bot.firstName}
                        </p>
                        {selectedChannel.metadata.telegram.bot.username && (
                          <p className="panel-bot-handle">
                            @{selectedChannel.metadata.telegram.bot.username}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_SLACK &&
                  selectedChannel.metadata?.slack?.bot && (
                    <div className="panel-bot-card">
                      <div className="panel-bot-avatar">
                        <UI.Icons.Slack width={22} height={22} />
                      </div>
                      <div className="panel-bot-text">
                        <p className="panel-bot-name">
                          {selectedChannel.metadata.slack.bot.teamName ||
                            t('fallbackSlackWorkspace')}
                        </p>
                        {selectedChannel.metadata.slack.bot.username && (
                          <p className="panel-bot-handle">
                            @{selectedChannel.metadata.slack.bot.username}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_SLACK && (
                  <div className="panel-section">
                    <p className="panel-section-label">{t('slackSetup')}</p>
                    <UI.CopyableBlock
                      label={t('requestUrl')}
                      text={`${process.env.NEXT_PUBLIC_API_URL || ''}/channel/${selectedChannel.id}/webhook/slack`}
                      onCopy={() =>
                        snackbar.success(t('toastRequestUrlCopied'))
                      }
                      onCopyError={() => snackbar.error(t('toastCopyFailed'))}
                    />
                    <p className="panel-toggle-hint">{t('slackSetupHint')}</p>
                    <SlackRequirements t={t} />
                  </div>
                )}

                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_DISCORD &&
                  selectedChannel.metadata?.discord?.bot && (
                    <div className="panel-bot-card">
                      <div className="panel-bot-avatar">
                        <UI.Icons.Discord width={22} height={22} />
                      </div>
                      <div className="panel-bot-text">
                        <p className="panel-bot-name">
                          {selectedChannel.metadata.discord.bot.globalName ||
                            selectedChannel.metadata.discord.bot.username ||
                            t('fallbackDiscordBot')}
                        </p>
                        {selectedChannel.metadata.discord.bot.username && (
                          <p className="panel-bot-handle">
                            @{selectedChannel.metadata.discord.bot.username}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_DISCORD && (
                  <div className="panel-section">
                    <p className="panel-section-label">{t('discordSetup')}</p>
                    <UI.CopyableBlock
                      label={t('interactionsUrl')}
                      text={`${process.env.NEXT_PUBLIC_API_URL || ''}/channel/${selectedChannel.id}/webhook/discord`}
                      onCopy={() =>
                        snackbar.success(t('toastInteractionsUrlCopied'))
                      }
                      onCopyError={() => snackbar.error(t('toastCopyFailed'))}
                    />
                    <p className="panel-toggle-hint">{t('discordSetupHint')}</p>
                    <DiscordRequirements t={t} />
                  </div>
                )}

                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_WHATSAPP &&
                  selectedChannel.metadata?.whatsapp?.bot && (
                    <div className="panel-bot-card">
                      <div className="panel-bot-avatar">
                        <WhatsApp />
                      </div>
                      <div className="panel-bot-text">
                        <p className="panel-bot-name">
                          {selectedChannel.metadata.whatsapp.bot.verifiedName ||
                            selectedChannel.metadata.whatsapp.bot
                              .displayPhoneNumber ||
                            t('fallbackWhatsappNumber')}
                        </p>
                        {selectedChannel.metadata.whatsapp.bot
                          .displayPhoneNumber && (
                          <p className="panel-bot-handle">
                            {
                              selectedChannel.metadata.whatsapp.bot
                                .displayPhoneNumber
                            }
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_WHATSAPP && (
                  <div className="panel-section">
                    <p className="panel-section-label">{t('whatsappSetup')}</p>
                    <UI.CopyableBlock
                      label={t('callbackUrl')}
                      text={`${process.env.NEXT_PUBLIC_API_URL || ''}/channel/${selectedChannel.id}/webhook/whatsapp`}
                      onCopy={() =>
                        snackbar.success(t('toastCallbackUrlCopied'))
                      }
                      onCopyError={() => snackbar.error(t('toastCopyFailed'))}
                    />
                    <p className="panel-toggle-hint">
                      {t('whatsappSetupHint')}
                    </p>
                    <WhatsappRequirements t={t} />
                  </div>
                )}

                <div className="panel-section">
                  <p className="panel-section-label">{t('statusLabel')}</p>
                  {selectedProblem && (
                    <ChannelProblemBox
                      channelBase={`${apiBase}/${selectedChannel.id}`}
                      problem={selectedProblem}
                      reconnect={
                        selectedChannel.platform ===
                        utils.constants.CHANNEL_PLATFORM_INSTAGRAM
                          ? {
                              text: t('problemInstagram'),
                              action: (
                                <InstagramConnect
                                  projectBase={`/organization/${organizationId}/project/${projectId}`}
                                  llmId={null}
                                  channelId={selectedChannel.id}
                                />
                              )
                            }
                          : selectedChannel.platform ===
                              utils.constants.CHANNEL_PLATFORM_MESSENGER
                            ? {
                                text: t('problemMessenger'),
                                action: (
                                  <MessengerConnect
                                    projectBase={`/organization/${organizationId}/project/${projectId}`}
                                    llmId={null}
                                    channelId={selectedChannel.id}
                                  />
                                )
                              }
                            : undefined
                      }
                      onFixed={() => {
                        const clear = (channel: Channel): Channel => ({
                          ...channel,
                          metadata: channel.metadata
                            ? { ...channel.metadata, problem: undefined }
                            : channel.metadata
                        });
                        setSelectedChannel(prev => (prev ? clear(prev) : prev));
                        setChannels(prev =>
                          prev.map(channel =>
                            channel.id === selectedChannel.id
                              ? clear(channel)
                              : channel
                          )
                        );
                      }}
                    />
                  )}
                  <div className="panel-toggle-row">
                    <div>
                      <p className="panel-toggle-label">
                        {t(isActive ? 'statusReceiving' : 'statusPaused')}
                      </p>
                      <p className="panel-toggle-hint">
                        {t(
                          isActive ? 'statusReceivingHint' : 'statusPausedHint'
                        )}
                      </p>
                    </div>
                    <Switch
                      checked={isActive}
                      disabled={statusUpdating}
                      onChange={handleStatusToggle}
                    />
                  </div>
                </div>

                {!selectedProblem &&
                  selectedChannel.platform !==
                    utils.constants.CHANNEL_PLATFORM_INSTAGRAM &&
                  selectedChannel.platform !==
                    utils.constants.CHANNEL_PLATFORM_MESSENGER &&
                  selectedChannel.platform !==
                    utils.constants.CHANNEL_PLATFORM_TEST && (
                    <div className="panel-section">
                      <p className="panel-section-label">
                        {t('replaceTokenLabel')}
                      </p>
                      <div className="channel-token">
                        <p className="panel-toggle-hint">
                          {t('replaceTokenHint')}
                        </p>
                        <button
                          type="button"
                          className="meta-signup-toggle"
                          onClick={() => setReplaceTokenOpen(open => !open)}
                        >
                          {t(
                            replaceTokenOpen
                              ? 'replaceTokenClose'
                              : 'replaceTokenOpen'
                          )}
                        </button>
                        {replaceTokenOpen && (
                          <ChannelTokenForm
                            channelBase={`${apiBase}/${selectedChannel.id}`}
                            onSaved={() => setReplaceTokenOpen(false)}
                          />
                        )}
                      </div>
                    </div>
                  )}

                <div className="panel-section">
                  <p className="panel-section-label">{t('languageModel')}</p>
                  <UI.Select
                    label=""
                    name="channelLlmId"
                    value={
                      selectedChannel.llmId ||
                      utils.constants.LLM_SYSTEM_DEFAULT
                    }
                    disabled={savingLlm && editingLlmId === selectedChannel.id}
                    helperText={
                      llms.length === 0
                        ? t('channelLlmHelpEmpty')
                        : t('channelLlmHelp')
                    }
                    options={[
                      {
                        label: t('systemDefault'),
                        value: utils.constants.LLM_SYSTEM_DEFAULT
                      },
                      ...llms.map(llm => ({
                        label: llm.name,
                        value: llm.id
                      }))
                    ]}
                    onChange={e => {
                      const value = e.target.value as string;
                      const current =
                        selectedChannel.llmId ||
                        utils.constants.LLM_SYSTEM_DEFAULT;
                      if (current === value) return;
                      handleChannelLlmChange(
                        selectedChannel.id,
                        value === utils.constants.LLM_SYSTEM_DEFAULT
                          ? ''
                          : value
                      );
                    }}
                  />
                </div>

                <div className="panel-section">
                  <p className="panel-section-label">{t('replyTiming')}</p>
                  <UI.Select
                    label=""
                    name="channelDebounceMs"
                    value={String(
                      utils.resolveDebounceMs(selectedChannel.config)
                    )}
                    disabled={savingDebounce}
                    helperText={t('replyTimingHelp')}
                    options={[
                      {
                        label: t('replyEveryMessage'),
                        value: String(utils.constants.CHANNEL_DEBOUNCE_DISABLED)
                      },
                      { label: t('replyWait2'), value: '2000' },
                      { label: t('replyWait5'), value: '5000' },
                      { label: t('replyWait10'), value: '10000' },
                      { label: t('replyWait30'), value: '30000' }
                    ]}
                    onChange={e => {
                      const value = e.target.value as string;
                      const current = String(
                        utils.resolveDebounceMs(selectedChannel.config)
                      );
                      if (current === value) return;
                      handleDebounceChange(selectedChannel.id, value);
                    }}
                  />
                </div>

                <div className="panel-section">
                  <p className="panel-section-label">{t('participantLimit')}</p>
                  <UI.Select
                    label=""
                    name="channelParticipantDailyLimit"
                    value={String(
                      utils.resolveParticipantDailyLimit(
                        selectedChannel.config
                      ) ?? utils.PARTICIPANT_DAILY_LIMIT_OFF
                    )}
                    disabled={savingConfig}
                    helperText={t('participantLimitHelp')}
                    options={[
                      {
                        label: t('participantLimitOff'),
                        value: String(utils.PARTICIPANT_DAILY_LIMIT_OFF)
                      },
                      ...[20, 50, 100, 200].map(limit => ({
                        label: t(
                          limit === utils.PARTICIPANT_DAILY_LIMIT_DEFAULT
                            ? 'participantLimitRecommended'
                            : 'participantLimitValue',
                          { count: limit }
                        ),
                        value: String(limit)
                      }))
                    ]}
                    onChange={e => {
                      const value = Number(e.target.value);
                      saveChannelConfig(
                        selectedChannel.id,
                        { participantDailyLimit: value },
                        t('toastParticipantLimitUpdated')
                      );
                    }}
                  />
                </div>

                <div className="panel-section">
                  <p className="panel-section-label">{t('handbackLabel')}</p>
                  <div className="panel-toggle-row">
                    <div>
                      <p className="panel-toggle-label">{t('handoffToggle')}</p>
                      <p className="panel-toggle-hint">{t('handoffHint')}</p>
                    </div>
                    <Switch
                      checked={utils.resolveHandoffEnabled(
                        selectedChannel.config
                      )}
                      disabled={savingConfig}
                      onChange={(_, checked) =>
                        saveChannelConfig(
                          selectedChannel.id,
                          { handoff: checked },
                          t(checked ? 'toastHandoffOn' : 'toastHandoffOff')
                        )
                      }
                    />
                  </div>
                  {selectedChannel.platform ===
                    utils.constants.CHANNEL_PLATFORM_WHATSAPP &&
                    utils.resolveHandoffEnabled(selectedChannel.config) && (
                      <HandoffAlerts
                        channelBase={`${apiBase}/${selectedChannel.id}`}
                        config={selectedChannel.config}
                        saving={savingConfig}
                        onSave={alertNumbers =>
                          saveChannelConfig(
                            selectedChannel.id,
                            { alertNumbers },
                            t('toastAlertNumbersSaved')
                          )
                        }
                      />
                    )}
                  <UI.Select
                    label=""
                    name="channelHandbackAfterHours"
                    value={String(
                      utils.resolveHandbackAfterHours(selectedChannel.config)
                    )}
                    disabled={savingConfig}
                    helperText={t('handbackHelp')}
                    options={[
                      ...new Set([
                        2,
                        6,
                        12,
                        24,
                        48,
                        // A value saved elsewhere, shown so the field isn't
                        // blank.
                        utils.resolveHandbackAfterHours(selectedChannel.config)
                      ])
                    ]
                      .sort((a, b) => a - b)
                      .map(hours => ({
                        label: t(
                          hours === utils.HANDBACK_AFTER_HOURS_DEFAULT
                            ? 'handbackHoursRecommended'
                            : 'handbackHoursValue',
                          { count: hours }
                        ),
                        value: String(hours)
                      }))}
                    onChange={e =>
                      saveChannelConfig(
                        selectedChannel.id,
                        { handbackAfterHours: Number(e.target.value) },
                        t('toastHandbackUpdated')
                      )
                    }
                  />
                </div>

                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_WHATSAPP && (
                  <div className="panel-section">
                    <p className="panel-section-label">{t('teamLabel')}</p>
                    <UI.Input
                      key={`${selectedChannel.id}-${utils.resolveOwnTeamNumbers(selectedChannel.config).join(',')}`}
                      label={t('teamNumbers')}
                      name="teamNumbers"
                      size="small"
                      placeholder="+57 300 123 4567, +57 310 765 4321"
                      defaultValue={utils
                        .resolveOwnTeamNumbers(selectedChannel.config)
                        .map(number => `+${number}`)
                        .join(', ')}
                      disabled={savingConfig}
                      helperText={t('teamNumbersHint')}
                      onBlur={e => {
                        const next = e.target.value
                          .split(/[,;\n]/)
                          .map(value => value.trim())
                          .filter(Boolean);
                        const cleaned = utils.resolveOwnTeamNumbers({
                          teamNumbers: next
                        });
                        const saved = utils.resolveOwnTeamNumbers(
                          selectedChannel.config
                        );
                        const typed = new Set(
                          next.map(value => value.replace(/\D/g, ''))
                        );
                        if (cleaned.length !== typed.size) {
                          snackbar.error(t('alertNumbersInvalid'));
                          return;
                        }
                        if (cleaned.join(',') === saved.join(',')) return;
                        saveChannelConfig(
                          selectedChannel.id,
                          { teamNumbers: cleaned.map(number => `+${number}`) },
                          t('toastTeamNumbersSaved')
                        );
                      }}
                    />
                  </div>
                )}

                {selectedChannel.platform ===
                  utils.constants.CHANNEL_PLATFORM_INSTAGRAM && (
                  <div className="panel-section">
                    <p className="panel-section-label">{t('commentLabel')}</p>
                    <CommentReply
                      key={selectedChannel.id}
                      channelBase={`${apiBase}/${selectedChannel.id}`}
                      config={selectedChannel.config}
                      saving={savingConfig}
                      onSave={commentReply =>
                        saveChannelConfig(
                          selectedChannel.id,
                          { commentReply },
                          t(
                            commentReply.enabled
                              ? 'toastCommentSaved'
                              : 'toastCommentOff'
                          ),
                          t('toastCommentFailed')
                        )
                      }
                    />
                  </div>
                )}

                <div className="panel-section">
                  <p className="panel-section-label">{t('memoryLabel')}</p>
                  <div className="panel-toggle-row">
                    <div>
                      <p className="panel-toggle-label">{t('memoryToggle')}</p>
                      <p className="panel-toggle-hint">{t('memoryHint')}</p>
                    </div>
                    <Switch
                      checked={utils.resolveParticipantMemoryEnabled(
                        selectedChannel.config
                      )}
                      disabled={savingConfig}
                      onChange={(_, checked) =>
                        saveChannelConfig(
                          selectedChannel.id,
                          { participantMemory: checked },
                          t(checked ? 'toastMemoryOn' : 'toastMemoryOff')
                        )
                      }
                    />
                  </div>
                </div>

                <div className="panel-section">
                  <p className="panel-section-label">{t('filesLabel')}</p>
                  <div className="panel-toggle-row">
                    <div>
                      <p className="panel-toggle-label">{t('filesToggle')}</p>
                      <p className="panel-toggle-hint">{t('filesHint')}</p>
                    </div>
                    <Switch
                      checked={utils.resolveReadFilesEnabled(
                        selectedChannel.config
                      )}
                      disabled={savingConfig}
                      onChange={(_, checked) =>
                        saveChannelConfig(
                          selectedChannel.id,
                          { readFiles: checked },
                          t(checked ? 'toastFilesOn' : 'toastFilesOff')
                        )
                      }
                    />
                  </div>
                </div>

                <div className="panel-section">
                  <p className="panel-section-label">{t('activity')}</p>
                  <div className="panel-stats">
                    <div className="panel-stat">
                      <p className="panel-stat-label">
                        {t('statConversations')}
                      </p>
                      <p className="panel-stat-value">
                        {t.n(selectedChannel.conversationCount)}
                      </p>
                    </div>
                    <div className="panel-stat">
                      <p className="panel-stat-label">{t('statMessages')}</p>
                      <p className="panel-stat-value">
                        {t.n(selectedChannel.messageCount)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="panel-danger-zone">
                  <p className="panel-danger-label">{t('dangerZone')}</p>
                  <UI.Button
                    size="small"
                    variant="outlined"
                    onClick={() => setDeleteAlert(true)}
                  >
                    <DeleteOutlined />
                    <span className="button-text">{t('removeChannel')}</span>
                  </UI.Button>
                </div>
              </div>
            )}

            {selectedChannel &&
              !isCreating &&
              activeTab === 'conversations' &&
              !activeConversation && (
                <div>
                  {conversationsStatus === 'pending' && (
                    <div className="panel-conversation-list">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <div key={i} className="panel-conversation-item">
                          <UI.Skeleton variant="text" width="50%" height={18} />
                          <UI.Skeleton variant="text" width="35%" height={12} />
                        </div>
                      ))}
                    </div>
                  )}
                  {(conversations.length > 0 || searchText) && (
                    <div className="inbox-search">
                      <UI.Input
                        size="small"
                        name="inboxSearch"
                        label={t('inboxSearch')}
                        placeholder={t('inboxSearchPlaceholder')}
                        value={searchText}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setSearchText(e.target.value)
                        }
                      />
                    </div>
                  )}
                  {conversationsStatus !== 'pending' &&
                    conversations.length === 0 && (
                      <p className="panel-empty">
                        {t(
                          searchText.trim()
                            ? 'inboxSearchEmpty'
                            : 'conversationsEmpty'
                        )}
                      </p>
                    )}
                  {conversations.length > 0 && (
                    <div className="inbox-filters" role="tablist">
                      {(
                        [
                          'all',
                          'unread',
                          'needsPerson',
                          'mine'
                        ] as InboxFilter[]
                      ).map(filter => {
                        const count = conversations.filter(conv =>
                          matchesFilter(
                            holderOf(
                              conv,
                              selectedChannel.config,
                              currentUserId,
                              t('inboxSomeone')
                            ),
                            filter,
                            conv.unread
                          )
                        ).length;
                        return (
                          <button
                            key={filter}
                            type="button"
                            role="tab"
                            aria-selected={inboxFilter === filter}
                            className={`inbox-filter${inboxFilter === filter ? ' is-active' : ''}`}
                            onClick={() => setInboxFilter(filter)}
                          >
                            {t(
                              filter === 'all'
                                ? 'inboxFilterAll'
                                : filter === 'unread'
                                  ? 'inboxFilterUnread'
                                  : filter === 'mine'
                                    ? 'inboxFilterMine'
                                    : 'inboxFilterNeedsPerson'
                            )}{' '}
                            <span className="inbox-filter-count">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="panel-conversation-list">
                    {conversations
                      .filter(conv =>
                        matchesFilter(
                          holderOf(
                            conv,
                            selectedChannel.config,
                            currentUserId,
                            t('inboxSomeone')
                          ),
                          inboxFilter,
                          conv.unread
                        )
                      )
                      .map(conv => (
                        <div
                          key={conv.id}
                          className={`panel-conversation-item${conv.unread ? ' is-unread' : ''}`}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleOpenConversation(conv)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenConversation(conv);
                            }
                          }}
                        >
                          <div className="panel-conversation-row">
                            <p className="panel-conversation-title">
                              {conv.unread && (
                                <span
                                  className="inbox-unread-dot"
                                  aria-label={t('inboxUnread')}
                                />
                              )}
                              {conv.title || t('conversationUntitled')}
                            </p>
                            {(() => {
                              const label = holderLabel(
                                holderOf(
                                  conv,
                                  selectedChannel.config,
                                  currentUserId,
                                  t('inboxSomeone')
                                ),
                                t
                              );
                              return label ? (
                                <span className="panel-conversation-scope is-person">
                                  {label}
                                </span>
                              ) : null;
                            })()}
                            {(() => {
                              const origin = utils.readConversationOrigin(
                                conv.metadata
                              );
                              return origin ? (
                                <span
                                  className="panel-conversation-scope"
                                  title={t('originTitle')}
                                >
                                  {utils.originLabel(origin)}
                                </span>
                              ) : null;
                            })()}
                            <span className="panel-conversation-scope">
                              {labelFor(SCOPE_KEY, conv.scope, t)}
                            </span>
                          </div>
                          {conv.lastMessage && (
                            <p className="panel-conversation-preview">
                              {conv.lastMessageRole !==
                                utils.constants.ROLE_MESSAGE_USER &&
                                `${t('previewYou')}: `}
                              {conv.lastMessage}
                            </p>
                          )}
                          <p className="panel-conversation-meta">
                            <span>
                              {t.plural('countMessages', conv.messageCount)}
                            </span>
                            <span>
                              {t.relative(conv.lastMessageAt, c('never'))}
                            </span>
                          </p>
                        </div>
                      ))}
                  </div>
                  {!searchText.trim() && conversations.length >= listLimit && (
                    <div className="inbox-more">
                      <UI.Button
                        size="small"
                        variant="outlined"
                        onClick={() =>
                          setListLimit(limit => limit + CONVERSATIONS_PAGE)
                        }
                      >
                        <span className="button-text">
                          {t('inboxLoadMore')}
                        </span>
                      </UI.Button>
                    </div>
                  )}
                </div>
              )}

            {selectedChannel && activeConversation && (
              <div
                className={`panel-messages-thread ${typingReply ? 'is-typing' : ''}`}
              >
                {!statusOpen ? null : messagesStatus === 'pending' ? (
                  <div className="thread-status">
                    <div className="chat-status is-loading">
                      <div className="chat-status-holder">
                        <UI.Skeleton
                          variant="circular"
                          width={32}
                          height={32}
                        />
                        <div className="chat-status-text">
                          <UI.Skeleton variant="text" width="55%" height={16} />
                          <UI.Skeleton variant="text" width="80%" height={12} />
                        </div>
                      </div>
                      <UI.Skeleton variant="rounded" width="45%" height={30} />
                    </div>
                  </div>
                ) : (
                  (() => {
                    const holder = holderOf(
                      activeConversation,
                      selectedChannel.config,
                      currentUserId,
                      t('inboxSomeone')
                    );
                    // What the bot told the team when it handed the chat over.
                    const handoff =
                      holder.kind !== 'bot' &&
                      utils.readHandoff(activeConversation.metadata);
                    const origin = utils.readConversationOrigin(
                      activeConversation.metadata
                    );
                    // Promotions are broadcasts and Marketing templates.
                    const participant =
                      activeConversation.scope ===
                      utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE
                        ? messages.find(
                            m =>
                              m.role === utils.constants.ROLE_MESSAGE_USER &&
                              m.participant
                          )?.participant
                        : null;
                    return (
                      <>
                        <div className="thread-status">
                          <ChatStatus
                            holder={holder}
                            origin={
                              origin &&
                              t(
                                origin.kind === 'code'
                                  ? 'originCode'
                                  : 'originAd',
                                { label: utils.originLabel(origin) }
                              )
                            }
                            members={members}
                            currentUserId={currentUserId}
                            saving={savingHandler}
                            onTake={takeOver =>
                              handleConversationHandler(
                                selectedChannel.id,
                                activeConversation.id,
                                'human',
                                { takeOver }
                              )
                            }
                            onAssign={assigneeId =>
                              handleConversationHandler(
                                selectedChannel.id,
                                activeConversation.id,
                                'human',
                                { assigneeId }
                              )
                            }
                            onGiveBack={() =>
                              handleConversationHandler(
                                selectedChannel.id,
                                activeConversation.id,
                                'bot'
                              )
                            }
                            promotions={
                              participant
                                ? {
                                    stoppedAt:
                                      participant.marketingOptOutAt ?? null,
                                    saving: savingMarketing,
                                    readOnly: isSupport,
                                    onToggle: () =>
                                      handleMarketing(
                                        selectedChannel.id,
                                        participant.id,
                                        !participant.marketingOptOutAt
                                      )
                                  }
                                : null
                            }
                          />
                        </div>
                        {handoff && (
                          <div className="panel-memory">
                            <dl className="panel-memory-facts">
                              {handoff.reason && (
                                <div>
                                  <dt>{t('handoffReason')}</dt>
                                  <dd>{handoff.reason}</dd>
                                </div>
                              )}
                              <div>
                                <dt>{t('handoffSummary')}</dt>
                                <dd>{handoff.summary}</dd>
                              </div>
                            </dl>
                          </div>
                        )}
                      </>
                    );
                  })()
                )}
                {messagesStatus === 'pending' && (
                  <div
                    className="thread-skeleton"
                    role="status"
                    aria-label={t('loadingMessages')}
                  >
                    {THREAD_SKELETON.map(({ user, width, lines }, i) => (
                      <div
                        key={i}
                        className={`panel-message-bubble ${user ? 'is-user' : 'is-assistant'}`}
                        style={{ width }}
                      >
                        <UI.Skeleton variant="text" width="35%" height={10} />
                        {Array.from({ length: lines }, (_, k) => (
                          <UI.Skeleton
                            key={k}
                            variant="text"
                            width={k === lines - 1 ? '70%' : '100%'}
                            height={14}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                )}
                {messagesStatus !== 'pending' && messages.length === 0 && (
                  <p className="panel-empty">{t('threadEmpty')}</p>
                )}
                {(() => {
                  // What the bot remembers about the customer in this
                  // conversation, with a way to forget it.
                  const participant = messages.find(
                    m =>
                      m.role === utils.constants.ROLE_MESSAGE_USER &&
                      m.participant
                  )?.participant;
                  const facts = Object.entries(
                    participant?.memory?.facts || {}
                  );
                  if (!participant || facts.length === 0) return null;
                  return (
                    <div className="panel-memory">
                      <div className="panel-memory-header">
                        <p className="panel-section-label">
                          {t('memoryRemembered')}
                        </p>
                        {!isSupport && (
                          <UI.Button
                            size="small"
                            variant="outlined"
                            disabled={clearingMemory}
                            onClick={() =>
                              handleClearMemory(
                                selectedChannel.id,
                                participant.id
                              )
                            }
                          >
                            <span className="button-text">
                              {t('memoryForget')}
                            </span>
                          </UI.Button>
                        )}
                      </div>
                      <dl className="panel-memory-facts">
                        {facts.map(([key, value]) => (
                          <div key={key}>
                            <dt>{key.replace(/_/g, ' ')}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  );
                })()}
                {[...messages].reverse().map(msg => {
                  const isUser = msg.role === utils.constants.ROLE_MESSAGE_USER;
                  const attachments = collectResourceAttachments(
                    msg.usages || []
                  );
                  const messageIndex = messages.findIndex(m => m.id === msg.id);
                  let userMessageForTurn: Message | null = null;
                  for (let k = messageIndex + 1; k < messages.length; k++) {
                    if (
                      messages[k].role === utils.constants.ROLE_MESSAGE_USER
                    ) {
                      userMessageForTurn = messages[k];
                      break;
                    }
                  }
                  return (
                    <div
                      key={msg.id}
                      className={`panel-message-bubble ${isUser ? 'is-user' : 'is-assistant'}`}
                    >
                      <div className="panel-message-meta">
                        {isUser && msg.participant?.linkedUser ? (
                          <>
                            <div className="panel-message-linked">
                              {msg.participant.linkedUser.image ? (
                                <img
                                  className="panel-message-linked-avatar"
                                  src={msg.participant.linkedUser.image}
                                  alt={msg.participant.linkedUser.name || ''}
                                />
                              ) : (
                                <span className="panel-message-linked-avatar is-fallback">
                                  {msg.participant.linkedUser.name
                                    .charAt(0)
                                    .toUpperCase()}
                                </span>
                              )}
                              <span>{msg.participant.linkedUser.name}</span>
                            </div>
                            <span>·</span>
                          </>
                        ) : (
                          isUser &&
                          msg.participant?.displayName && (
                            <>
                              <span>{msg.participant.displayName}</span>
                              <span>·</span>
                            </>
                          )
                        )}
                        <span>
                          {msg.metadata?.source ===
                          utils.CHANNEL_MESSAGE_SOURCE_TEAM
                            ? msg.metadata.member?.name
                              ? `${t('roleTeam')} · ${msg.metadata.member.name}`
                              : t('roleTeam')
                            : labelFor(ROLE_KEY, msg.role, t)}
                        </span>
                        <span>·</span>
                        <span>{t.relative(msg.createdAt)}</span>
                        {msg.metadata?.source ===
                          utils.CHANNEL_MESSAGE_SOURCE_COMMENT && (
                          <span className="panel-message-tag">
                            {t('tagComment', {
                              text: msg.metadata.commentText ?? ''
                            })}
                          </span>
                        )}
                        {msg.metadata?.voiceNote && (
                          <span className="panel-message-tag">
                            <MicNoneOutlined fontSize="inherit" />
                            {t(
                              msg.metadata.voiceNote.transcribed
                                ? 'tagVoiceNote'
                                : msg.metadata.voiceNote.tooLong
                                  ? 'tagVoiceNoteTooLong'
                                  : msg.metadata.voiceNote.skipped
                                    ? 'tagVoiceNoteSkipped'
                                    : 'tagVoiceNoteUnreadable'
                            )}
                          </span>
                        )}
                        {msg.metadata?.notSent && (
                          <span className="panel-message-tag">
                            {t(
                              msg.metadata.notSent ===
                                utils.CHANNEL_MESSAGE_NO_PERMISSION
                                ? 'tagNoPermission'
                                : msg.metadata.notSent ===
                                    utils.CHANNEL_MESSAGE_NOT_DELIVERED
                                  ? 'tagNotDelivered'
                                  : 'tagNotSent'
                            )}
                          </span>
                        )}
                        {msg.metadata?.participantLimit != null && (
                          <span className="panel-message-tag">
                            {t('tagParticipantLimit')}
                          </span>
                        )}
                      </div>
                      {msg.content ? (
                        <UI.Markdown
                          className="panel-message-content"
                          content={msg.content}
                        />
                      ) : msg.metadata?.unsent ? (
                        <p className="panel-message-content">
                          <em>{t('messageUnsent')}</em>
                        </p>
                      ) : msg.metadata?.file ? null : (
                        <p className="panel-message-content">...</p>
                      )}
                      {msg.metadata?.file &&
                        selectedChannel &&
                        activeConversation && (
                          <CustomerFile
                            file={msg.metadata.file}
                            href={`${process.env.NEXT_PUBLIC_API_URL || ''}${apiBase}/${selectedChannel.id}/conversation/${activeConversation.id}/message/${msg.id}/file`}
                          />
                        )}
                      {attachments.length > 0 && (
                        <div className="panel-message-attachments">
                          {attachments.map(resource => (
                            <button
                              key={resource.id}
                              type="button"
                              className="panel-attachment"
                              onClick={() => handleOpenResource(resource.id)}
                            >
                              <span className="panel-attachment-icon">
                                {resourceAttachmentIcon(resource.mimeType)}
                              </span>
                              <span className="panel-attachment-text">
                                <span className="panel-attachment-title">
                                  {resource.title}
                                </span>
                                <span className="panel-attachment-mime">
                                  {resource.mimeType}
                                </span>
                              </span>
                              <OpenInNew className="panel-attachment-open" />
                            </button>
                          ))}
                        </div>
                      )}
                      {msg.metadata?.sources &&
                        msg.metadata.sources.length > 0 && (
                          <div className="panel-message-sources">
                            <p className="panel-message-sources-label">
                              {t('messageSources')}
                            </p>
                            <div className="panel-source-pills">
                              {msg.metadata.sources.map(
                                (source, sourceIndex) => {
                                  const isFile = utils.isDownloadableSource(
                                    source.sourceType
                                  );
                                  const apiUrl =
                                    process.env.NEXT_PUBLIC_API_URL || '';
                                  const href = isFile
                                    ? utils.buildResourceDownloadUrl(
                                        { apiUrl, organizationId, projectId },
                                        source.resourceId,
                                        source.pageNumber
                                      )
                                    : source.uri;
                                  const label = isFile
                                    ? source.fileName || source.title
                                    : source.title;
                                  const domain = !isFile
                                    ? utils.safeHostname(source.uri)
                                    : null;
                                  const tooltip = (
                                    <div className="panel-source-tooltip">
                                      <span className="panel-source-tooltip-title">
                                        {label}
                                      </span>
                                      {isFile && source.pageNumber && (
                                        <span className="panel-source-tooltip-meta">
                                          {t('sourcePage', {
                                            number: source.pageNumber
                                          })}
                                        </span>
                                      )}
                                      {isFile && source.mimeType && (
                                        <span className="panel-source-tooltip-meta">
                                          {source.mimeType}
                                        </span>
                                      )}
                                      {!isFile && domain && (
                                        <span className="panel-source-tooltip-meta">
                                          {domain}
                                        </span>
                                      )}
                                      {source.excerpt && (
                                        <span className="panel-source-tooltip-excerpt">
                                          {source.excerpt}
                                        </span>
                                      )}
                                    </div>
                                  );
                                  return (
                                    <Tooltip
                                      key={`${source.resourceId}-${source.pageNumber ?? ''}-${sourceIndex}`}
                                      title={tooltip}
                                      placement="top"
                                      arrow
                                    >
                                      <a
                                        className="panel-source-pill"
                                        href={href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                      >
                                        <span className="panel-source-pill-number">
                                          {sourceIndex + 1}
                                        </span>
                                        <span className="panel-source-pill-icon">
                                          {isFile ? (
                                            resourceAttachmentIcon(
                                              source.mimeType
                                            )
                                          ) : (
                                            <OpenInNew />
                                          )}
                                        </span>
                                        <span className="panel-source-pill-label">
                                          {label}
                                        </span>
                                      </a>
                                    </Tooltip>
                                  );
                                }
                              )}
                            </div>
                          </div>
                        )}
                      {(msg.tokensIn || msg.tokensOut || msg.latencyMs) && (
                        <p className="panel-message-stats">
                          {msg.tokensIn != null && (
                            <span>↓ {t.n(msg.tokensIn)} tok</span>
                          )}
                          {msg.tokensOut != null && (
                            <span>↑ {t.n(msg.tokensOut)} tok</span>
                          )}
                          {msg.latencyMs != null && (
                            <span>{t.n(msg.latencyMs)}ms</span>
                          )}
                        </p>
                      )}
                      {msg.usages && msg.usages.length > 0 && (
                        <div className="panel-message-usages">
                          {msg.usages.map(u => {
                            const open = () =>
                              setViewingUsage({
                                usage: u,
                                message: msg,
                                userMessage: userMessageForTurn
                              });
                            return (
                              <div key={u.id} className="panel-usage-row">
                                <div
                                  className={`panel-usage-item ${u.errorMessage ? 'has-error' : ''} is-clickable`}
                                  role="button"
                                  tabIndex={0}
                                  onClick={open}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      open();
                                    }
                                  }}
                                >
                                  {usageIcon(u.kind)}
                                  <span className="panel-usage-kind">
                                    {labelFor(KIND_KEY, u.kind, t)}
                                  </span>
                                  <span className="panel-usage-name">
                                    {usageLabel(u, t)}
                                  </span>
                                  {u.latencyMs != null && (
                                    <span className="panel-usage-latency">
                                      {t.n(u.latencyMs)}ms
                                    </span>
                                  )}
                                </div>
                                {u.errorMessage && (
                                  <p className="panel-usage-error">
                                    {u.errorMessage}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
                {messagesStatus === 'resolved' &&
                  (() => {
                    const holder = holderOf(
                      activeConversation,
                      selectedChannel.config,
                      currentUserId,
                      t('inboxSomeone')
                    );
                    return holder.kind === 'other' ? (
                      <div className="inbox-held">
                        <p>{t('inboxHeldNotice', { name: holder.name })}</p>
                        <UI.Button
                          size="small"
                          variant="contained"
                          disabled={savingHandler}
                          onClick={() =>
                            handleConversationHandler(
                              selectedChannel.id,
                              activeConversation.id,
                              'human',
                              { takeOver: true }
                            )
                          }
                        >
                          <span className="button-text">
                            {t('inboxTakeOver')}
                          </span>
                        </UI.Button>
                      </div>
                    ) : null;
                  })()}
                {messagesStatus === 'resolved' &&
                  holderOf(
                    activeConversation,
                    selectedChannel.config,
                    currentUserId,
                    t('inboxSomeone')
                  ).kind !== 'other' && (
                    <ReplyBox
                      channelBase={`${apiBase}/${selectedChannel.id}`}
                      platform={selectedChannel.platform}
                      conversationId={activeConversation.id}
                      scope={activeConversation.scope}
                      onHeld={() =>
                        refreshHolder(selectedChannel.id, activeConversation.id)
                      }
                      onTyping={setTypingReply}
                      lastCustomerAt={
                        messages.find(
                          m => m.role === utils.constants.ROLE_MESSAGE_USER
                        )?.createdAt ?? null
                      }
                      onSent={() => {
                        // Answering takes the chat.
                        viewRef.current.changedAt = Date.now();
                        const patch = {
                          humanAt: new Date().toISOString(),
                          assignedUserId: currentUserId ?? null
                        };
                        setActiveConversation(prev =>
                          prev ? { ...prev, ...patch } : prev
                        );
                        setConversations(prev =>
                          prev.map(conv =>
                            conv.id === activeConversation.id
                              ? { ...conv, ...patch }
                              : conv
                          )
                        );
                        fetchMessages(
                          selectedChannel.id,
                          activeConversation.id,
                          true
                        );
                      }}
                    />
                  )}
              </div>
            )}
          </div>
        </div>
      )}

      <UI.Alert
        open={deleteAlert}
        title={t('confirmRemoveTitle')}
        description={t('confirmRemoveText', {
          name: selectedChannel
            ? channelLabel(selectedChannel)
            : t('confirmRemoveFallback')
        })}
        confirmText={t('confirmRemove')}
        cancelText={c('cancel')}
        loadingText={c('deleting')}
        loading={submitting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteAlert(false)}
      />
      {viewingUsage && (
        <UI.Portal>
          <UsageModalOverlay
            role="button"
            tabIndex={0}
            aria-label={t('closeDetails')}
            onClick={() => setViewingUsage(null)}
            onKeyDown={e => {
              if (e.key === 'Escape') setViewingUsage(null);
            }}
          >
            <div
              className="usage-modal"
              role="dialog"
              aria-modal="true"
              onClick={e => e.stopPropagation()}
            >
              <div className="usage-modal-header">
                <div className="usage-modal-header-text">
                  <p className="usage-modal-kind">
                    {labelFor(KIND_KEY, viewingUsage.usage.kind, t)}
                  </p>
                  <h2 className="usage-modal-title">
                    {usageLabel(viewingUsage.usage, t)}
                  </h2>
                  {viewingUsage.usage.latencyMs != null && (
                    <p className="usage-modal-meta">
                      {t.n(viewingUsage.usage.latencyMs)}ms
                    </p>
                  )}
                </div>
                <IconButton size="small" onClick={() => setViewingUsage(null)}>
                  <Close />
                </IconButton>
              </div>
              <div className="usage-modal-body">
                {viewingUsage.userMessage && (
                  <UI.CopyableBlock
                    label={t('usageUserMessage')}
                    text={viewingUsage.userMessage.content || ''}
                    onCopy={() => snackbar.success(t('toastUserMessageCopied'))}
                    onCopyError={() => snackbar.error(t('toastCopyFailed'))}
                    meta={`${viewingUsage.userMessage.participant?.linkedUser?.name || viewingUsage.userMessage.participant?.displayName || t('usageUnknownActor')} · ${t.relative(viewingUsage.userMessage.createdAt)}`}
                  />
                )}
                {(viewingUsage.message.tokensIn != null ||
                  viewingUsage.message.tokensOut != null ||
                  viewingUsage.message.latencyMs != null) && (
                  <div className="usage-modal-section">
                    <p className="usage-modal-label">
                      {t('usageAssistantTurn')}
                    </p>
                    <p className="usage-modal-meta">
                      {viewingUsage.message.tokensIn != null && (
                        <span>↓ {viewingUsage.message.tokensIn} tok</span>
                      )}
                      {viewingUsage.message.tokensOut != null && (
                        <span> · ↑ {viewingUsage.message.tokensOut} tok</span>
                      )}
                      {viewingUsage.message.latencyMs != null && (
                        <span> · {viewingUsage.message.latencyMs}ms total</span>
                      )}
                    </p>
                  </div>
                )}
                {viewingUsage.usage.errorMessage && (
                  <UI.CopyableBlock
                    label={t('usageError')}
                    text={viewingUsage.usage.errorMessage}
                    variant="error"
                    onCopy={() => snackbar.success(t('toastErrorCopied'))}
                    onCopyError={() => snackbar.error(t('toastCopyFailed'))}
                  />
                )}
                {viewingUsage.usage.input &&
                  Object.keys(viewingUsage.usage.input).length > 0 && (
                    <UI.CopyableBlock
                      label={t('usageInput')}
                      text={JSON.stringify(viewingUsage.usage.input, null, 2)}
                      onCopy={() => snackbar.success(t('toastInputCopied'))}
                      onCopyError={() => snackbar.error(t('toastCopyFailed'))}
                    />
                  )}
                {(() => {
                  const raw = extractUsageText(viewingUsage.usage.output);
                  if (!raw) return null;
                  let pretty = raw;
                  try {
                    pretty = JSON.stringify(JSON.parse(raw), null, 2);
                  } catch {
                    pretty = raw;
                  }
                  return (
                    <UI.CopyableBlock
                      label={t('usageOutput')}
                      text={pretty}
                      onCopy={() => snackbar.success(t('toastOutputCopied'))}
                      onCopyError={() => snackbar.error(t('toastCopyFailed'))}
                    />
                  );
                })()}
              </div>
              {(() => {
                const u = viewingUsage.usage;
                const targets: {
                  label: string;
                  Icon: typeof BuildOutlined;
                  onClick: () => void;
                }[] = [];
                if (u.artifactTool?.id) {
                  const id = u.artifactTool.id;
                  targets.push({
                    label: t('usageOpenInTools'),
                    Icon: BuildOutlined,
                    onClick: () => {
                      setViewingUsage(null);
                      handleOpenTool(id);
                    }
                  });
                }
                if (u.artifactResource?.id) {
                  const id = u.artifactResource.id;
                  targets.push({
                    label: t('usageOpenInResources'),
                    Icon: AttachFileOutlined,
                    onClick: () => {
                      setViewingUsage(null);
                      handleOpenResource(id);
                    }
                  });
                }
                if (u.artifactPrompt?.id) {
                  const id = u.artifactPrompt.id;
                  targets.push({
                    label: t('usageOpenInPrompts'),
                    Icon: AutoAwesomeOutlined,
                    onClick: () => {
                      setViewingUsage(null);
                      handleOpenPrompt(id);
                    }
                  });
                }
                if (targets.length === 0) return null;
                return (
                  <div className="usage-modal-footer">
                    {targets.map(({ label, Icon, onClick }) => (
                      <UI.Button
                        key={label}
                        variant="contained"
                        size="small"
                        onClick={onClick}
                      >
                        <Icon />
                        <span className="button-text">{label}</span>
                      </UI.Button>
                    ))}
                  </div>
                );
              })()}
            </div>
          </UsageModalOverlay>
        </UI.Portal>
      )}
    </Wrapper>
  );
};
