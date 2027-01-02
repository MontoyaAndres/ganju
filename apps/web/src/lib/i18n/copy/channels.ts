import type { Catalog } from '../core';

/**
 * The channels view — connecting Telegram, Slack, Discord and WhatsApp bots,
 * and reading back the conversations they produced.
 *
 * Most of the setup copy names things in someone else's dashboard: `Bot User
 * OAuth Token`, `Privileged Gateway Intents`, `Basic Information → App
 * Credentials`. Those navigation paths stay in English on purpose — the Meta,
 * Slack and Discord consoles are English regardless of what Ganju is set to,
 * and translating the label a reader has to hunt for makes it harder to find,
 * not easier. What is translated is the sentence around them.
 */
const en = {
  title: 'Channels',
  subtitle:
    'Connect this project to messaging platforms so users can chat with it.',
  addChannel: 'Add channel',
  botInstructions: 'Bot instructions',
  botInstructionsHelp:
    'How your bot answers on every channel and in Try it: its language, length and tone, or what it should always or never say. Facts like prices and hours go in Resources.',
  botInstructionsPlaceholder:
    'Answer in two sentences at most.\nAlways answer in Spanish.\nCall customers by their first name.',
  botInstructionsCount: '{count} of {max} characters',
  botInstructionsSave: 'Save',
  botInstructionsSaved: 'Instructions saved',
  botInstructionsSaveFailed: "We couldn't save the instructions",
  botInstructionsLoadFailed: "We couldn't load the instructions",
  emptyTitle: 'No channels yet',
  emptyText: 'Connect a Telegram or Slack bot to start receiving messages.',
  emptyTextSupport:
    'This project has no channels yet. An admin connects them; then the chats show up here.',
  statusActive: 'Active',
  statusDisabled: 'Disabled',
  /** The card meta line: "3 conversations · 12 messages". */
  countConversations_one: '{count} conversation',
  countConversations_other: '{count} conversations',
  countMessages_one: '{count} message',
  countMessages_other: '{count} messages',

  panelConnect: 'Connect channel',
  panelConversation: 'Conversation',
  tabOverview: 'Overview',
  tabConversations: 'Conversations',
  tabTemplates: 'Message templates',

  // Create form.
  platform: 'Platform',
  platformSoon: 'Soon',
  languageModel: 'Language model',
  systemDefault: 'System default',
  llmHelpEmpty:
    'No LLMs configured for this organization — the system default will be used. Add one in Settings.',
  llmHelp: 'Pick the model this channel will use, or leave the system default.',
  connect: 'Connect',
  connecting: 'Connecting...',

  // Credential fields, one set per platform.
  botToken: 'Bot token',
  telegramTokenHelp:
    'Get a token from @BotFather on Telegram. We register the webhook automatically.',
  slackTokenHelp:
    'Bot User OAuth Token (OAuth & Permissions, after installing the app with the scopes below).',
  signingSecret: 'Signing secret',
  signingSecretPlaceholder: 'Slack app signing secret',
  signingSecretHelp:
    'Found under Basic Information → App Credentials. Used to verify incoming events.',
  discordTokenPlaceholder: 'Bot token from the Bot tab',
  discordTokenHelp:
    'Discord Developer Portal → your application → Bot → Reset Token.',
  applicationId: 'Application ID',
  applicationIdPlaceholder: 'Application (client) ID',
  applicationIdHelp:
    'General Information → Application ID. Used to register slash commands.',
  publicKey: 'Public key',
  publicKeyPlaceholder: 'Application public key',
  publicKeyHelp:
    'General Information → Public Key. Used to verify incoming interactions.',
  accessToken: 'Access token',
  accessTokenPlaceholder: 'System User access token',
  accessTokenHelp:
    'A permanent System User token with the whatsapp_business_messaging permission.',
  phoneNumberId: 'Phone number ID',
  phoneNumberIdPlaceholder: 'WhatsApp phone number ID',
  phoneNumberIdHelp:
    'WhatsApp → Production setup → Register your phone number: the Phone number ID, not the display number. API Setup shows only the test number.',
  verifyToken: 'Verify token',
  verifyTokenPlaceholder: 'A token you choose',
  verifyTokenHelp:
    'Any value you choose. Enter the same token in the Meta dashboard when you set the Callback URL.',
  appSecret: 'App secret',
  appSecretPlaceholder: 'Meta app secret',
  appSecretHelp:
    'App → Settings → Basic → App secret. Used to verify incoming webhooks.',
  discordAfterConnect:
    "After connecting, you'll get an Interactions Endpoint URL to paste into your application's General Information page — that's what powers slash commands.",
  slackAfterConnect:
    "After connecting, you'll get a Request URL to paste into your Slack app's Event Subscriptions. The same URL works for any Slash Commands you add.",
  whatsappAfterConnect:
    "After connecting, you'll get a Callback URL to paste into the Meta app dashboard → WhatsApp → Configuration, together with the Verify token above.",
  whatsappMoveNumber:
    'Want to use the number you already have on the WhatsApp Business app? Customers keep writing to it and you answer from Ganju, but moving it deletes the chat history in the app. If you need those chats, connect a new number instead.',
  whatsappMoveNumberLink: 'How to move it',
  whatsappMoveNumberUrl:
    'https://ganju.ai/docs/channels/whatsapp/#use-the-number-you-already-have',

  errorBotToken: 'Bot token is required',
  errorSigningSecret: 'Signing secret is required',
  errorApplicationId: 'Application ID is required',
  errorPublicKey: 'Public key is required',
  errorAccessToken: 'Access token is required',
  errorPhoneNumberId: 'Phone number ID is required',
  errorVerifyToken: 'Verify token is required',
  errorAppSecret: 'App secret is required',

  // Platform requirement panels.
  scopesRequired: 'Bot token scopes — required',
  scopesRequiredHint:
    'files:read lets the bot listen to voice clips. An app installed before it was added needs the scope added and the app reinstalled — until then voice clips get a "please type it" reply.',
  scopesRecommended: 'Bot token scopes — recommended',
  scopesRecommendedHint:
    'Optional — without these the bot still works but falls back to user and channel IDs instead of names.',
  botEvents: 'Subscribe to bot events',
  botEventsHint:
    'Also enable the Messages tab (App Home) so users can DM the bot.',
  discordIntents: 'Privileged Gateway Intents',
  discordIntentsHint:
    "Enable these under Bot → Privileged Gateway Intents in the Discord Developer Portal. Without MESSAGE CONTENT the bot can only read messages in DMs or when it's @mentioned.",
  discordInviteScopes: 'Invite scopes',
  discordInviteHint:
    'Invite the bot with the Send Messages, Read Message History, and Attach Files permissions so it can reply and share files.',
  whatsappWebhookFields: 'Webhook fields',
  /** Split around the `<code>messages</code>` chip the sentence names. */
  whatsappWebhookHintBefore:
    'In the Meta app dashboard → WhatsApp → Configuration, subscribe the webhook to the ',
  whatsappWebhookHintAfter:
    ' field. Use the same Verify token you entered here.',
  whatsappTemplateWebhookHint:
    ": optional. With it, a message template's review shows as soon as Meta decides; without it, Ganju checks pending templates every hour.",
  whatsappPreferencesWebhookHint:
    ': optional. With it, a customer who stops marketing messages from WhatsApp’s own menu stops getting your Marketing templates and broadcasts here too.',
  whatsappTemplatesPermissionBefore:
    'For message templates, the token also needs ',
  whatsappTemplatesPermissionAfter:
    '. Without it the bot still answers; the Message templates tab explains how to add it.',
  whatsappCredentials: 'Credentials',
  whatsappCredentialsBefore:
    'Access token: a permanent System User token with ',
  whatsappCredentialsAfter:
    ' permission. The Phone number ID is under WhatsApp → Production setup, and the App secret under App → Settings → Basic.',

  // Overview tab.
  fallbackSlackWorkspace: 'Slack workspace',
  fallbackDiscordBot: 'Discord bot',
  fallbackWhatsappNumber: 'WhatsApp number',
  slackSetup: 'Slack setup',
  requestUrl: 'Request URL',
  slackSetupHint:
    'Paste this into your Slack app under Event Subscriptions, and as the Request URL for any Slash Commands you add.',
  discordSetup: 'Discord setup',
  interactionsUrl: 'Interactions Endpoint URL',
  discordSetupHint:
    'Paste this into the Discord Developer Portal → General Information → Interactions Endpoint URL (needed for slash commands). Normal messages and @mentions arrive over the Gateway automatically.',
  whatsappSetup: 'WhatsApp setup',
  callbackUrl: 'Callback URL',
  whatsappSetupHint:
    'Paste this into the Meta app dashboard → WhatsApp → Configuration → Callback URL, with the Verify token you set when connecting, then subscribe to the messages field.',

  statusLabel: 'Status',
  statusReceiving: 'Receiving messages',
  statusPaused: 'Paused',
  statusReceivingHint: 'Incoming webhook events are processed by the agent.',
  statusProblem: 'Not working',
  problemTitle: 'Not sending messages',
  problemNotReceivingTitle: 'Not receiving messages',
  problemNotReceiving:
    "The messages customers write aren't reaching Ganju, so the bot can't answer them. Connect the channel again.",
  problemSince: 'Since {date}:',
  problemToken:
    "The platform no longer accepts this channel's token, so customers who write get no answer. Paste a new token for the same bot or number.",
  problemMessenger:
    "Facebook no longer accepts Ganju's access to this Page, so customers who write get no answer. Sign in with Facebook again.",
  problemInstagram:
    "Instagram no longer accepts Ganju's access to this account, so customers who write get no answer. Sign in with the account again.",
  problemPermission:
    "The channel's token is missing a permission it needs to send. Give it the permission and paste it here.",
  problemBlocked:
    "Meta blocked or locked this WhatsApp Business account, so the bot can't answer anyone. Check the account's status in Meta's Business Support Home.",
  problemUnregistered:
    "This number isn't registered on WhatsApp's Cloud API, so nothing can be sent from it. Register it in Meta's WhatsApp Manager.",
  problemNewToken: 'New token',
  problemNewTokenHint:
    "Saved encrypted and never shown again. It's checked with the platform before it's saved.",
  problemSave: 'Save token',
  problemSaving: 'Saving…',
  problemSaved: 'Token saved. The channel is working again.',
  problemSaveFailed: "The token wasn't saved",
  replaceTokenLabel: 'Token',
  replaceTokenHint:
    'If the token leaked or you made a new one, paste the new token of the same bot or number. Conversations stay.',
  replaceTokenOpen: 'Replace token',
  replaceTokenClose: 'Cancel',
  statusPausedHint:
    'Webhook still configured but events are dropped until re-enabled.',
  channelLlmHelpEmpty:
    'No LLMs configured. Add one in Settings to switch from the system default.',
  channelLlmHelp: 'Change which language model this channel uses.',

  replyTiming: 'Reply timing',
  replyTimingHelp:
    'People often send one thought across several messages. Waiting for a pause lets the bot answer them all in a single reply.',
  replyEveryMessage: 'Answer every message',
  replyWait2: 'Wait 2 seconds',
  replyWait5: 'Wait 5 seconds (recommended)',
  replyWait10: 'Wait 10 seconds',
  replyWait30: 'Wait 30 seconds',

  participantLimit: 'Replies per customer',
  participantLimitHelp:
    'How many replies one customer gets in 24 hours. Past it, they are told once and then the bot stays quiet until the day frees up, so spam and all-day chats stop costing you messages and model time.',
  participantLimitOff: 'No limit',
  participantLimitValue: '{count} a day',
  participantLimitRecommended: '{count} a day (recommended)',

  memoryLabel: 'Customer memory',
  memoryToggle: 'Remember customers',
  memoryHint:
    'The bot keeps what each customer tells it about themselves (name, address, allergies, important dates) and uses it next time ("same address as always?"). Private chats only. Customers can ask it to forget; you can clear it from a conversation.',
  memoryRemembered: 'Remembered about this customer',
  memoryForget: 'Forget',
  marketingOn: 'Gets promotions',
  marketingStopped: 'Stopped promotions on {date}',

  handbackLabel: 'When a person steps in',
  handbackHelp:
    'When you answer a customer from Ganju, pause the bot in a conversation, or the bot hands a chat over, the bot stops answering that chat. It takes the chat back after this long without a word from your team, or when you select Give back to the bot.',
  handbackHoursValue: '{count} hours later',
  handbackHoursRecommended: '{count} hours later (recommended)',
  handbackKeyword: 'Keyword to give the chat back',
  personHandlingHint:
    'The bot keeps the messages but stays quiet until it gets the chat back.',
  returnToBot: 'Give back to the bot',
  tagPerson: 'Person',
  tagNeedsPerson: 'Needs a person',
  inboxTake: 'Take this chat',
  inboxTakeOver: 'Take it over',
  inboxAssign: 'Pass to…',
  inboxSomeone: 'Someone on the team',
  chatStatusShow: "Show who's answering",
  chatStatusHide: "Hide who's answering",
  inboxFilterAll: 'All',
  inboxFilterNeedsPerson: 'Need a person',
  inboxFilterMine: 'Mine',
  inboxFilterUnread: 'Unread',
  inboxUnread: 'Unread',
  inboxSearch: 'Search chats',
  inboxSearchPlaceholder: 'Name, number or something they said',
  inboxSearchEmpty: 'No chat matches that search.',
  inboxYouHandling: "You're answering this chat",
  inboxOtherHandling: '{name} is answering this chat',
  inboxNobodyHandling: 'A person should answer this chat',
  inboxTagMine: 'With you',
  inboxTagOther: 'With {name}',
  inboxHeldNotice:
    "{name} is answering this customer. Take it over to reply, so they don't get two answers.",
  toastTaken: "You're answering this chat; the bot stays quiet",
  inboxHeldToast: 'Someone else on your team is answering this chat now',
  inboxNotMember: "That person isn't on this project any more",
  inboxLoadMore: 'Show older chats',
  toastAssigned: '{name} is answering this chat now',
  originTitle: 'Where this customer came from',
  originCode: 'Came from the link or button with the code {label}.',
  originAd: 'Came from the WhatsApp ad or post "{label}".',
  previewYou: 'Business',
  botAnswering: 'The bot is answering this chat',
  replyLabel: 'Reply to the customer',
  replyHint:
    "Sent as your business. The bot stays quiet in this chat while you're answering.",
  replySend: 'Send',
  replySending: 'Sending…',
  replyFailed: "The message wasn't sent",
  replyNeedsTemplate:
    'This customer last wrote more than 24 hours ago, so WhatsApp only allows an approved message template.',
  replyNoTemplates:
    'There are no approved templates yet. Create one in the Message templates tab.',
  replyTemplate: 'Template',
  replyGroupsLater: 'Answering from Ganju works in private chats only for now.',
  handoffToggle: 'Let the bot hand chats to a person',
  handoffHint:
    "In private chats, when a customer asks for a person or your bot instructions say someone handles it (a price, a complaint), the bot tells them someone will continue, stops answering and emails your organization's admins a summary with a link to the chat.",
  handoffReason: 'Why',
  teamLabel: 'Your team',
  teamNumbers: 'Team numbers',
  teamNumbersHint:
    'Personal numbers of people who work with you, with their country code, separated by commas. When they write to this number, the bot treats them as staff, not customers: it helps them look up or update customers and cases, and your functions see every customer. The alert numbers count as team too, while the bot can hand chats to a person.',
  toastTeamNumbersSaved: 'Team numbers saved',
  alertNumbers: 'Alert on WhatsApp',
  alertNumbersHint:
    'Personal numbers with their country code, separated by commas (up to 5). Each gets a WhatsApp message from this number when the bot hands a chat over.',
  alertNumbersInvalid:
    'Write each number with its country code, like +57 300 123 4567.',
  alertTemplateMissing:
    "Past 24 hours since the person last wrote to this number, WhatsApp only delivers an approved template. Send Ganju's alert template for review; until it's approved, those alerts go by email only.",
  alertTemplateWaiting:
    "The alert template is waiting for Meta's review. Until it's approved, alerts past 24 hours go by email only.",
  alertTemplateStopped:
    "Meta isn't delivering the alert template ({status}), so alerts past 24 hours go by email only. Open it in the Message templates tab to see why and edit it.",
  alertTemplateApproved:
    'The alert template is approved: alerts arrive at any time.',
  alertTemplateSubmit: 'Send the alert template for review',
  alertTemplateSent: 'Sent to Meta for review',
  alertTemplateFailed: "The template wasn't sent",
  toastAlertNumbersSaved: 'Alert numbers saved',
  handoffSummary: "The bot's summary",
  roleTeam: 'Team',

  signupTitle: 'Keep your WhatsApp Business app',
  signupText:
    'Your team keeps answering from the phone and WhatsApp Web, and the bot answers on the same number.',
  signupStep1: 'Log in to Meta and pick your business.',
  signupStep2: 'Choose the number you use on the WhatsApp Business app.',
  signupStep3: 'Scan the QR code with that phone and share your chats.',
  signupNote:
    "Before you start, update the app and turn off its greeting and away messages, so they don't pause the bot.",
  signupUseToken: 'Connect with a token instead',
  signupHideToken: 'Hide the token setup',
  signupButton: 'Connect with Meta',
  signupBusy: 'Connecting…',
  signupPartial:
    "The channel was created, but Meta didn't take every setting. Write to this number from another phone: if the bot doesn't answer, remove the channel and connect it again.",
  signupUnavailable: "Meta's window didn't open. Try again.",
  tagNotSent: 'Not sent · a person answered first',
  tagNotDelivered: 'Not delivered · the platform refused it',
  tagNoPermission:
    "Not delivered · the bot can't write in this chat. Let it send messages there.",
  messageUnsent: 'The customer unsent this message.',

  tagVoiceNote: 'Voice note',
  tagVoiceNoteUnreadable: 'Voice note · not understood',
  tagVoiceNoteSkipped: 'Voice note · not transcribed',
  tagVoiceNoteTooLong: 'Voice note · too long',
  fileImage: 'Photo',
  filePdf: 'PDF',
  fileOther: 'File',
  fileReadEmpty: 'The bot found nothing it could make out in it.',
  fileTooLarge: 'Not read: the file is too large.',
  fileUnsupported: 'Not read: the bot reads photos, PDFs and text files.',
  fileSkipped: 'Kept for you; the bot did not read it.',
  fileNotDownloaded: 'Not downloaded: the bot did not answer this message.',
  fileUnreadable: "Not read: we couldn't open it.",
  tagParticipantLimit: 'Daily limit reached',

  activity: 'Activity',
  statConversations: 'Conversations',
  statMessages: 'Messages',
  dangerZone: 'Danger zone',
  removeChannel: 'Remove channel',
  confirmRemoveTitle: 'Remove channel',
  confirmRemoveText:
    'This will disconnect {name} and delete its conversation history. This cannot be undone.',
  confirmRemoveFallback: 'this channel',
  confirmRemove: 'Remove',

  // Conversations tab.
  conversationsEmpty:
    'No conversations yet. Send a message to your bot to start one.',
  conversationUntitled: 'Untitled',
  loadingMessages: 'Loading messages...',
  threadEmpty: 'No messages in this thread.',
  sourcePage: 'Page {number}',

  // Usage detail modal.
  closeDetails: 'Close details',
  /** Heading over the resources an answer cited. */
  messageSources: 'Sources',

  /**
   * Values the API sends, rendered as labels: a conversation's scope, a
   * message's role, and what an agent reached for mid-turn. They arrive in
   * English and stay English on the wire — only the label is translated.
   */
  scopePrivate: 'Private',
  scopeGroup: 'Group',
  scopeChannel: 'Channel',
  roleUser: 'User',
  roleAssistant: 'Assistant',
  roleSystem: 'System',
  roleTool: 'Tool',
  kindPrompt: 'Prompt',
  kindTool: 'Tool',
  kindResource: 'Resource',
  usageUserMessage: 'User message',
  usageAssistantTurn: 'Assistant turn',
  usageError: 'Error',
  usageInput: 'Input',
  usageOutput: 'Output',
  usageUnknownActor: 'Unknown',
  usageOpenInTools: 'Open in Tools',
  usageOpenInResources: 'Open in Resources',
  usageOpenInPrompts: 'Open in Prompts',
  fallbackTool: 'Tool',
  fallbackResource: 'Resource',
  fallbackPrompt: 'Prompt',

  toastRequestUrlCopied: 'Request URL copied',
  toastInteractionsUrlCopied: 'Interactions Endpoint URL copied',
  toastCallbackUrlCopied: 'Callback URL copied',
  toastUserMessageCopied: 'User message copied',
  toastErrorCopied: 'Error copied',
  toastInputCopied: 'Input copied',
  toastOutputCopied: 'Output copied',
  toastCopyFailed: 'Failed to copy',
  toastModelUpdated: 'Model updated',
  toastModelUpdateFailed: 'Failed to update model',
  toastReplyEveryMessage: 'The bot will answer every message as it arrives',
  toastReplyTimingUpdated: 'Reply timing updated',
  toastReplyTimingFailed: 'Failed to update reply timing',
  toastParticipantLimitUpdated: 'Replies per customer updated',
  toastMemoryOn: 'The bot will remember customers',
  toastMemoryOff: 'The bot will no longer remember customers',
  commentLabel: 'Comments on your posts',
  commentToggle: 'Send a private message to people who comment',
  commentHint:
    'When someone comments on one of your posts, Ganju sends them your message in private. If they answer, the bot continues the chat.',
  commentWhich: 'Which comments',
  commentWithKeywords: 'Only comments with a keyword',
  commentEvery: 'Every comment',
  commentKeywords: 'Keywords',
  commentKeywordsExample: 'MENU, PRICE',
  commentKeywordsHint:
    "Separate them with commas. Capital letters and accents don't matter.",
  commentKeywordsInvalid:
    'Use up to {count} keywords of {length} characters each.',
  commentMessage: 'Private message',
  commentMessageExample:
    'Hi! Here is our menu: https://… Would you like to order?',
  commentMessageHint:
    'End with a question: Instagram only lets the bot write again once the person answers.',
  commentMessageTooLong: 'Too long for one Instagram message. Shorten it.',
  commentPublic: 'Public reply (optional)',
  commentPublicExample: 'We sent you a message!',
  commentPublicHint:
    'Posted under the comment after the private message goes out.',
  commentPublicTooLong: 'Use up to {count} characters.',
  commentLimit: 'Daily limit',
  commentLimitHint:
    'Comments past the limit get no message, even later. Each person gets one message per post.',
  commentLimitValue: '{count} messages in 24 hours',
  commentLimitRecommended: '{count} messages in 24 hours (recommended)',
  commentTurnOn: 'Turn on',
  commentSave: 'Save',
  commentStats: 'Sent in the last 24 hours: {count}.',
  commentStatsLimited: 'Left out by the limit: {count}.',
  commentStatsFailed: 'Not sent: {count}. Last reason: {error}',
  tagComment: 'Comment: “{text}”',
  toastCommentSaved: 'People who comment will get your message',
  toastCommentOff: 'Comments no longer get a private message',
  toastCommentFailed:
    "Instagram didn't let Ganju read this account's comments. Connect the account again and allow access to comments.",
  filesLabel: 'Photos and documents',
  filesToggle: 'Read photos and documents',
  filesHint:
    'When a customer sends a photo, a PDF or a text file on this channel, the bot reads it and answers from what it says. You see the file and a short summary in the conversation. Word, Excel and other files are kept for you, but the bot does not read them.',
  toastFilesOn: 'The bot will read photos and documents on this channel',
  toastFilesOff:
    'The bot will no longer read photos and documents on this channel',
  toastMemoryCleared: 'Forgotten',
  toastMarketingFailed: "Couldn't change it. Try again.",
  toastMemoryClearFailed: 'Failed to clear what the bot remembers',
  toastHandbackUpdated: 'Saved',
  toastHandoffOn: 'The bot can hand chats to a person',
  toastHandoffOff: 'The bot no longer hands chats to a person',
  toastHandlerBot: 'The bot answers this chat again',
  toastHandlerFailed: 'Failed to update this chat',
  toastChannelConnected: 'Channel connected',
  instagramConnect: 'Connect with Instagram',
  instagramTitle: 'Answer your Instagram messages',
  instagramHelp:
    'The bot answers the direct messages your Instagram account gets, and your team can step in at any time.',
  instagramStep1:
    "In Meta's window, sign in with the business's Instagram or with Facebook.",
  instagramStep2: 'Pick your business portfolio and the Instagram account.',
  instagramStep3: 'Allow Ganju to read and answer its messages.',
  instagramRequirements:
    'The account must be Professional (Business or Creator). In the Instagram phone app, turn on Settings → Messages and story replies → Message controls → Connected tools → Allow access to messages.',
  instagramCanceled: 'Instagram was not connected.',
  instagramFailed: "Instagram couldn't be connected. Try again.",
  instagramConflict:
    'That Instagram account is already connected to another project. Remove it there first.',
  instagramOtherAccount:
    "Meta didn't share this channel's account, so nothing changed. Sign in again and select that account.",
  instagramNoAccounts:
    "Meta didn't share any Instagram account. Sign in again and select the business's account.",
  instagramPickTitle: 'Which account does the bot answer?',
  instagramPickHint:
    'Your business shared several Instagram accounts. Pick the one the bot answers for.',
  instagramLimit:
    "Your plan's channels are all in use. Remove one or change your plan to connect Instagram.",
  instagramSubscribeFailed:
    "Instagram was connected, but Ganju couldn't subscribe to its messages. Connect it again.",
  messengerConnect: 'Connect with Facebook',
  messengerTitle: "Answer your Page's messages",
  messengerHelp:
    'The bot answers the messages your Facebook Page gets on Messenger, and your team can step in at any time.',
  messengerStep1: 'Sign in with Facebook.',
  messengerStep2: "Pick the business's Page.",
  messengerStep3: "Allow Ganju to read and answer the Page's messages.",
  messengerRequirements:
    'You must be an admin of the Page, or have a role on it that can manage messages.',
  messengerCanceled: 'Messenger was not connected.',
  messengerFailed: "Messenger couldn't be connected. Try again.",
  messengerConflict:
    'That Page is already connected to another project. Remove it there first.',
  messengerOtherPage:
    "Facebook didn't share this channel's Page, so nothing changed. Sign in again and select that Page.",
  messengerLimit:
    "Your plan's channels are all in use. Remove one or change your plan to connect Messenger.",
  messengerNoPages:
    "Facebook didn't share any Page you can answer messages for. Sign in again and select the Page.",
  messengerSubscribeFailed:
    "Messenger was connected, but Ganju couldn't subscribe to the Page's messages. Connect it again.",
  messengerPickTitle: 'Which Page answers on Messenger?',
  messengerPickHint:
    'You manage several Pages. Pick the one the bot answers for.',
  toastChannelCreateFailed: 'Failed to create channel',
  toastChannelEnabled: 'Channel enabled',
  toastChannelDisabled: 'Channel disabled',
  toastChannelUpdateFailed: 'Failed to update channel',
  toastChannelRemoved: 'Channel removed',
  toastChannelRemoveFailed: 'Failed to remove channel'
};

type ChannelsCopy = typeof en;

export const CHANNELS: Catalog<ChannelsCopy> = {
  en,
  es: {
    title: 'Canales',
    subtitle:
      'Conecta este proyecto con plataformas de mensajería para que la gente pueda chatear con él.',
    addChannel: 'Agregar canal',
    botInstructions: 'Instrucciones del bot',
    botInstructionsHelp:
      'Cómo responde tu bot en todos los canales y en Pruébalo: su idioma, largo y tono, o lo que siempre o nunca debe decir. Datos como precios y horarios van en Recursos.',
    botInstructionsPlaceholder:
      'Responde en dos frases como máximo.\nResponde siempre en español.\nLlama a los clientes por su nombre.',
    botInstructionsCount: '{count} de {max} caracteres',
    botInstructionsSave: 'Guardar',
    botInstructionsSaved: 'Instrucciones guardadas',
    botInstructionsSaveFailed: 'No pudimos guardar las instrucciones',
    botInstructionsLoadFailed: 'No pudimos cargar las instrucciones',
    emptyTitle: 'Todavía no hay canales',
    emptyText:
      'Conecta un bot de Telegram o de Slack para empezar a recibir mensajes.',
    emptyTextSupport:
      'Este proyecto aún no tiene canales. Un administrador los conecta y luego los chats aparecen aquí.',
    statusActive: 'Activo',
    statusDisabled: 'Desactivado',
    countConversations_one: '{count} conversación',
    countConversations_other: '{count} conversaciones',
    countMessages_one: '{count} mensaje',
    countMessages_other: '{count} mensajes',

    panelConnect: 'Conectar canal',
    panelConversation: 'Conversación',
    tabOverview: 'Resumen',
    tabConversations: 'Conversaciones',
    tabTemplates: 'Plantillas de mensaje',

    platform: 'Plataforma',
    platformSoon: 'Pronto',
    languageModel: 'Modelo de lenguaje',
    systemDefault: 'Modelo por defecto',
    llmHelpEmpty:
      'Esta organización no tiene modelos configurados — se usará el modelo por defecto. Agrega uno en Ajustes.',
    llmHelp:
      'Elige el modelo que usará este canal, o deja el modelo por defecto.',
    connect: 'Conectar',
    connecting: 'Conectando...',

    botToken: 'Token del bot',
    telegramTokenHelp:
      'Consigue un token con @BotFather en Telegram. Nosotros registramos el webhook automáticamente.',
    slackTokenHelp:
      'El Bot User OAuth Token (OAuth & Permissions, después de instalar la app con los scopes de abajo).',
    signingSecret: 'Signing secret',
    signingSecretPlaceholder: 'Signing secret de la app de Slack',
    signingSecretHelp:
      'Está en Basic Information → App Credentials. Sirve para verificar los eventos que llegan.',
    discordTokenPlaceholder: 'Token del bot, en la pestaña Bot',
    discordTokenHelp:
      'Discord Developer Portal → tu aplicación → Bot → Reset Token.',
    applicationId: 'Application ID',
    applicationIdPlaceholder: 'Application (client) ID',
    applicationIdHelp:
      'General Information → Application ID. Sirve para registrar los comandos.',
    publicKey: 'Public key',
    publicKeyPlaceholder: 'Public key de la aplicación',
    publicKeyHelp:
      'General Information → Public Key. Sirve para verificar las interacciones que llegan.',
    accessToken: 'Access token',
    accessTokenPlaceholder: 'Access token de System User',
    accessTokenHelp:
      'Un token permanente de System User con el permiso whatsapp_business_messaging.',
    phoneNumberId: 'Phone number ID',
    phoneNumberIdPlaceholder: 'Phone number ID de WhatsApp',
    phoneNumberIdHelp:
      'WhatsApp → Configuración de producción → Registra tu número: el Phone number ID, no el número que se muestra. API Setup solo muestra el número de prueba.',
    verifyToken: 'Verify token',
    verifyTokenPlaceholder: 'Un token que elijas',
    verifyTokenHelp:
      'El valor que quieras. Escribe el mismo token en el panel de Meta cuando configures la Callback URL.',
    appSecret: 'App secret',
    appSecretPlaceholder: 'App secret de Meta',
    appSecretHelp:
      'App → Settings → Basic → App secret. Sirve para verificar los webhooks que llegan.',
    discordAfterConnect:
      'Después de conectar te damos una Interactions Endpoint URL para pegar en la página General Information de tu aplicación — eso es lo que hace funcionar los slash commands.',
    slackAfterConnect:
      'Después de conectar te damos una Request URL para pegar en Event Subscriptions de tu app de Slack. La misma URL sirve para los Slash Commands que agregues.',
    whatsappAfterConnect:
      'Después de conectar te damos una Callback URL para pegar en el panel de Meta → WhatsApp → Configuration, junto con el Verify token de arriba.',
    whatsappMoveNumber:
      '¿Quieres usar el número que ya tienes en la app WhatsApp Business? Tus clientes le siguen escribiendo y tú respondes desde Ganju, pero pasarlo borra el historial de chats de la app. Si necesitas esos chats, conecta un número nuevo.',
    whatsappMoveNumberLink: 'Cómo pasarlo',
    whatsappMoveNumberUrl:
      'https://ganju.ai/es/docs/channels/whatsapp/#usa-el-número-que-ya-tienes',

    errorBotToken: 'El token del bot es obligatorio',
    errorSigningSecret: 'El signing secret es obligatorio',
    errorApplicationId: 'El Application ID es obligatorio',
    errorPublicKey: 'La public key es obligatoria',
    errorAccessToken: 'El access token es obligatorio',
    errorPhoneNumberId: 'El Phone number ID es obligatorio',
    errorVerifyToken: 'El Verify token es obligatorio',
    errorAppSecret: 'El App secret es obligatorio',

    scopesRequired: 'Scopes del token del bot — obligatorios',
    scopesRequiredHint:
      'files:read permite que el bot escuche los clips de voz. Una app instalada antes de que se agregara necesita el scope y volver a instalarse; mientras tanto, los clips reciben una respuesta pidiendo que lo escriban.',
    scopesRecommended: 'Scopes del token del bot — recomendados',
    scopesRecommendedHint:
      'Opcionales — sin ellos el bot funciona igual, pero muestra IDs de usuario y de canal en vez de nombres.',
    botEvents: 'Eventos del bot a los que suscribirse',
    botEventsHint:
      'Activa también la pestaña Messages (App Home) para que la gente pueda escribirle por mensaje directo.',
    discordIntents: 'Privileged Gateway Intents',
    discordIntentsHint:
      'Actívalos en Bot → Privileged Gateway Intents, en el Discord Developer Portal. Sin MESSAGE CONTENT el bot solo puede leer mensajes directos o cuando lo mencionan con @.',
    discordInviteScopes: 'Scopes de la invitación',
    discordInviteHint:
      'Invita al bot con los permisos Send Messages, Read Message History y Attach Files para que pueda responder y compartir archivos.',
    whatsappWebhookFields: 'Campos del webhook',
    whatsappWebhookHintBefore:
      'En el panel de Meta → WhatsApp → Configuration, suscribe el webhook al campo ',
    whatsappWebhookHintAfter:
      '. Usa el mismo Verify token que escribiste aquí.',
    whatsappTemplateWebhookHint:
      ': opcional. Con él, la revisión de una plantilla se ve apenas Meta decide; sin él, Ganju revisa las plantillas pendientes cada hora.',
    whatsappPreferencesWebhookHint:
      ': opcional. Con él, un cliente que deja de recibir mensajes de marketing desde el menú de WhatsApp tampoco recibe tus plantillas de Marketing ni difusiones desde aquí.',
    whatsappTemplatesPermissionBefore:
      'Para las plantillas de mensaje, el token también necesita ',
    whatsappTemplatesPermissionAfter:
      '. Sin él el bot responde igual; la pestaña Plantillas de mensaje explica cómo agregarlo.',
    whatsappCredentials: 'Credenciales',
    whatsappCredentialsBefore:
      'Access token: un token permanente de System User con el permiso ',
    whatsappCredentialsAfter:
      '. El Phone number ID está en WhatsApp → Configuración de producción, y el App secret en App → Settings → Basic.',

    fallbackSlackWorkspace: 'Espacio de Slack',
    fallbackDiscordBot: 'Bot de Discord',
    fallbackWhatsappNumber: 'Número de WhatsApp',
    slackSetup: 'Configuración de Slack',
    requestUrl: 'Request URL',
    slackSetupHint:
      'Pega esto en tu app de Slack, en Event Subscriptions, y como Request URL de los Slash Commands que agregues.',
    discordSetup: 'Configuración de Discord',
    interactionsUrl: 'Interactions Endpoint URL',
    discordSetupHint:
      'Pega esto en el Discord Developer Portal → General Information → Interactions Endpoint URL (hace falta para los comandos). Los mensajes normales y las menciones llegan solos por el Gateway.',
    whatsappSetup: 'Configuración de WhatsApp',
    callbackUrl: 'Callback URL',
    whatsappSetupHint:
      'Pega esto en el panel de Meta → WhatsApp → Configuration → Callback URL, con el Verify token que pusiste al conectar, y luego suscríbete al campo messages.',

    statusLabel: 'Estado',
    statusReceiving: 'Recibiendo mensajes',
    statusPaused: 'En pausa',
    statusReceivingHint: 'El agente procesa los eventos que llegan al webhook.',
    statusProblem: 'No funciona',
    problemTitle: 'No está enviando mensajes',
    problemNotReceivingTitle: 'No está recibiendo mensajes',
    problemNotReceiving:
      'Los mensajes que escriben los clientes no le llegan a Ganju, así que el bot no puede responderlos. Conecta el canal de nuevo.',
    problemSince: 'Desde {date}:',
    problemToken:
      'La plataforma ya no acepta el token de este canal, así que los clientes que escriben no reciben respuesta. Pega un token nuevo del mismo bot o número.',
    problemMessenger:
      'Facebook ya no acepta el acceso de Ganju a esta página, así que los clientes que escriben no reciben respuesta. Vuelve a iniciar sesión con Facebook.',
    problemInstagram:
      'Instagram ya no acepta el acceso de Ganju a esta cuenta, así que los clientes que escriben no reciben respuesta. Vuelve a iniciar sesión con la cuenta.',
    problemPermission:
      'Al token del canal le falta un permiso para enviar. Dale el permiso y pégalo aquí.',
    problemBlocked:
      'Meta bloqueó esta cuenta de WhatsApp Business, así que el bot no le puede responder a nadie. Revisa el estado de la cuenta en el Business Support Home de Meta.',
    problemUnregistered:
      'Este número no está registrado en la Cloud API de WhatsApp, así que no se puede enviar nada desde él. Regístralo en WhatsApp Manager de Meta.',
    problemNewToken: 'Token nuevo',
    problemNewTokenHint:
      'Se guarda cifrado y no se vuelve a mostrar. Se revisa con la plataforma antes de guardarlo.',
    problemSave: 'Guardar token',
    problemSaving: 'Guardando…',
    problemSaved: 'Token guardado. El canal volvió a funcionar.',
    problemSaveFailed: 'El token no se guardó',
    replaceTokenLabel: 'Token',
    replaceTokenHint:
      'Si el token se filtró o creaste uno nuevo, pega el token nuevo del mismo bot o número. Las conversaciones se mantienen.',
    replaceTokenOpen: 'Cambiar el token',
    replaceTokenClose: 'Cancelar',
    statusPausedHint:
      'El webhook sigue configurado, pero los eventos se descartan hasta que lo vuelvas a activar.',
    channelLlmHelpEmpty:
      'No hay modelos configurados. Agrega uno en Ajustes para cambiar el modelo por defecto.',
    channelLlmHelp: 'Cambia el modelo de lenguaje que usa este canal.',

    replyTiming: 'Tiempo de respuesta',
    replyTimingHelp:
      'La gente suele mandar una misma idea en varios mensajes. Esperar una pausa deja que el bot responda a todos de una vez.',
    replyEveryMessage: 'Responder cada mensaje',
    replyWait2: 'Esperar 2 segundos',
    replyWait5: 'Esperar 5 segundos (recomendado)',
    replyWait10: 'Esperar 10 segundos',
    replyWait30: 'Esperar 30 segundos',

    participantLimit: 'Respuestas por cliente',
    participantLimitHelp:
      'Cuántas respuestas recibe un cliente en 24 horas. Al pasarse, se le avisa una vez y el bot no responde hasta que se libere el día, así el spam y los chats de todo el día dejan de costarte mensajes y tiempo de modelo.',
    participantLimitOff: 'Sin límite',
    participantLimitValue: '{count} al día',
    participantLimitRecommended: '{count} al día (recomendado)',

    memoryLabel: 'Memoria de clientes',
    memoryToggle: 'Recordar a los clientes',
    memoryHint:
      'El bot guarda lo que cada cliente le cuenta de sí mismo (nombre, dirección, alergias, fechas importantes) y lo usa la próxima vez («¿a la misma dirección de siempre?»). Solo en chats privados. El cliente puede pedirle que olvide; tú puedes borrarlo desde una conversación.',
    memoryRemembered: 'Lo que recuerda de este cliente',
    memoryForget: 'Olvidar',
    marketingOn: 'Recibe promociones',
    marketingStopped: 'Dejó de recibir promociones el {date}',

    handbackLabel: 'Cuando una persona interviene',
    handbackHelp:
      'Cuando respondes a un cliente desde Ganju, pausas el bot en una conversación o el bot pasa un chat, el bot deja de responder ese chat. Lo retoma después de este tiempo sin mensajes de tu equipo, o cuando seleccionas Devolver al bot.',
    handbackHoursValue: '{count} horas después',
    handbackHoursRecommended: '{count} horas después (recomendado)',
    handbackKeyword: 'Palabra clave para devolver el chat',
    personHandlingHint:
      'El bot guarda los mensajes pero no responde hasta que le devuelvan el chat.',
    returnToBot: 'Devolver al bot',
    tagPerson: 'Persona',
    tagNeedsPerson: 'Necesita una persona',
    inboxTake: 'Tomar este chat',
    inboxTakeOver: 'Tomarlo',
    inboxAssign: 'Pasar a…',
    inboxSomeone: 'Alguien del equipo',
    chatStatusShow: 'Ver quién atiende',
    chatStatusHide: 'Ocultar quién atiende',
    inboxFilterAll: 'Todos',
    inboxFilterNeedsPerson: 'Necesitan una persona',
    inboxFilterMine: 'Míos',
    inboxFilterUnread: 'Sin leer',
    inboxUnread: 'Sin leer',
    inboxSearch: 'Buscar chats',
    inboxSearchPlaceholder: 'Nombre, número o algo que dijo',
    inboxSearchEmpty: 'Ningún chat coincide con esa búsqueda.',
    inboxYouHandling: 'Tú estás atendiendo este chat',
    inboxOtherHandling: '{name} está atendiendo este chat',
    inboxNobodyHandling: 'Una persona debe atender este chat',
    inboxTagMine: 'Contigo',
    inboxTagOther: 'Con {name}',
    inboxHeldNotice:
      '{name} está atendiendo a este cliente. Tómalo para responder, así no recibe dos respuestas.',
    toastTaken: 'Estás atendiendo este chat; el bot no responde',
    inboxHeldToast: 'Alguien más de tu equipo está atendiendo este chat ahora',
    inboxNotMember: 'Esa persona ya no está en este proyecto',
    inboxLoadMore: 'Ver chats más antiguos',
    toastAssigned: 'Ahora {name} atiende este chat',
    originTitle: 'De dónde llegó este cliente',
    originCode: 'Llegó desde el enlace o botón con el código {label}.',
    originAd: 'Llegó desde el anuncio o publicación de WhatsApp «{label}».',
    previewYou: 'Negocio',
    botAnswering: 'El bot está respondiendo este chat',
    replyLabel: 'Responder al cliente',
    replyHint:
      'Se envía como tu negocio. El bot no responde en este chat mientras tú atiendes.',
    replySend: 'Enviar',
    replySending: 'Enviando…',
    replyFailed: 'El mensaje no se envió',
    replyNeedsTemplate:
      'Este cliente escribió por última vez hace más de 24 horas, así que WhatsApp solo permite una plantilla de mensaje aprobada.',
    replyNoTemplates:
      'Todavía no hay plantillas aprobadas. Crea una en la pestaña Plantillas de mensaje.',
    replyTemplate: 'Plantilla',
    replyGroupsLater:
      'Responder desde Ganju funciona solo en chats privados por ahora.',
    handoffToggle: 'Dejar que el bot pase chats a una persona',
    handoffHint:
      'En chats privados, cuando un cliente pide hablar con una persona o tus instrucciones del bot dicen que alguien se encarga (un precio, una queja), el bot le avisa que alguien continuará, deja de responder y envía a los administradores de tu organización un resumen con el enlace al chat.',
    handoffReason: 'Motivo',
    teamLabel: 'Tu equipo',
    teamNumbers: 'Números del equipo',
    teamNumbersHint:
      'Números personales de quienes trabajan contigo, con su código de país, separados por comas. Cuando le escriben a este número, el bot los trata como equipo, no como clientes: les ayuda a buscar o actualizar clientes y casos, y tus funciones ven a todos los clientes. Los números de aviso también cuentan como equipo, mientras el bot pueda pasar chats a una persona.',
    toastTeamNumbersSaved: 'Números del equipo guardados',
    alertNumbers: 'Avisar por WhatsApp',
    alertNumbersHint:
      'Números personales con su código de país, separados por comas (hasta 5). Cada uno recibe un WhatsApp desde este número cuando el bot pasa un chat.',
    alertNumbersInvalid:
      'Escribe cada número con su código de país, como +57 300 123 4567.',
    alertTemplateMissing:
      'Si pasaron más de 24 horas desde que la persona le escribió a este número, WhatsApp solo entrega una plantilla aprobada. Envía la plantilla de aviso de Ganju a revisión; mientras no esté aprobada, esos avisos llegan solo por correo.',
    alertTemplateWaiting:
      'La plantilla de aviso está en revisión de Meta. Mientras no esté aprobada, los avisos después de 24 horas llegan solo por correo.',
    alertTemplateStopped:
      'Meta no está entregando la plantilla de aviso ({status}), así que los avisos después de 24 horas llegan solo por correo. Ábrela en la pestaña Plantillas de mensaje para ver por qué y editarla.',
    alertTemplateApproved:
      'La plantilla de aviso está aprobada: los avisos llegan a cualquier hora.',
    alertTemplateSubmit: 'Enviar la plantilla de aviso a revisión',
    alertTemplateSent: 'Enviada a Meta para revisión',
    alertTemplateFailed: 'La plantilla no se envió',
    toastAlertNumbersSaved: 'Números de aviso guardados',
    handoffSummary: 'Resumen del bot',
    roleTeam: 'Equipo',

    signupTitle: 'Sigue usando tu app WhatsApp Business',
    signupText:
      'Tu equipo sigue respondiendo desde el celular y WhatsApp Web, y el bot responde en el mismo número.',
    signupStep1: 'Inicia sesión en Meta y elige tu negocio.',
    signupStep2: 'Elige el número que usas en la app WhatsApp Business.',
    signupStep3: 'Escanea el código QR con ese celular y comparte tus chats.',
    signupNote:
      'Antes de empezar, actualiza la app y desactiva sus mensajes de bienvenida y de ausencia, para que no pausen el bot.',
    signupUseToken: 'Conectar con un token',
    signupHideToken: 'Ocultar la conexión con token',
    signupButton: 'Conectar con Meta',
    signupBusy: 'Conectando…',
    signupPartial:
      'El canal se creó, pero Meta no aceptó todos los ajustes. Escríbele a este número desde otro celular: si el bot no responde, elimina el canal y conéctalo de nuevo.',
    signupUnavailable: 'No se abrió la ventana de Meta. Inténtalo de nuevo.',
    tagNotSent: 'No enviado · una persona respondió primero',
    tagNotDelivered: 'No entregado · la plataforma lo rechazó',
    tagNoPermission:
      'No entregado · el bot no puede escribir en este chat. Dale permiso para enviar mensajes ahí.',
    messageUnsent: 'El cliente anuló el envío de este mensaje.',

    tagVoiceNote: 'Nota de voz',
    tagVoiceNoteUnreadable: 'Nota de voz · no se entendió',
    tagVoiceNoteSkipped: 'Nota de voz · sin transcribir',
    tagVoiceNoteTooLong: 'Nota de voz · muy larga',
    fileImage: 'Foto',
    filePdf: 'PDF',
    fileOther: 'Archivo',
    fileReadEmpty: 'El bot no encontró nada que se pudiera leer.',
    fileTooLarge: 'Sin leer: el archivo es muy grande.',
    fileUnsupported: 'Sin leer: el bot lee fotos, PDF y archivos de texto.',
    fileSkipped: 'Guardado para ti; el bot no lo leyó.',
    fileNotDownloaded: 'Sin descargar: el bot no respondió este mensaje.',
    fileUnreadable: 'Sin leer: no pudimos abrirlo.',
    tagParticipantLimit: 'Límite diario alcanzado',

    activity: 'Actividad',
    statConversations: 'Conversaciones',
    statMessages: 'Mensajes',
    dangerZone: 'Zona de riesgo',
    removeChannel: 'Eliminar canal',
    confirmRemoveTitle: 'Eliminar canal',
    confirmRemoveText:
      'Esto desconecta {name} y borra su historial de conversaciones. No se puede deshacer.',
    confirmRemoveFallback: 'este canal',
    confirmRemove: 'Eliminar',

    conversationsEmpty:
      'Todavía no hay conversaciones. Escríbele a tu bot para empezar una.',
    conversationUntitled: 'Sin título',
    loadingMessages: 'Cargando los mensajes...',
    threadEmpty: 'No hay mensajes en este hilo.',
    sourcePage: 'Página {number}',

    closeDetails: 'Cerrar los detalles',
    messageSources: 'Fuentes',

    scopePrivate: 'Privado',
    scopeGroup: 'Grupo',
    scopeChannel: 'Canal',
    roleUser: 'Usuario',
    roleAssistant: 'Asistente',
    roleSystem: 'Sistema',
    roleTool: 'Herramienta',
    kindPrompt: 'Prompt',
    kindTool: 'Herramienta',
    kindResource: 'Recurso',
    usageUserMessage: 'Mensaje del usuario',
    usageAssistantTurn: 'Turno del asistente',
    usageError: 'Error',
    usageInput: 'Entrada',
    usageOutput: 'Salida',
    usageUnknownActor: 'Desconocido',
    usageOpenInTools: 'Abrir en Herramientas',
    usageOpenInResources: 'Abrir en Recursos',
    usageOpenInPrompts: 'Abrir en Prompts',
    fallbackTool: 'Herramienta',
    fallbackResource: 'Recurso',
    fallbackPrompt: 'Prompt',

    toastRequestUrlCopied: 'Request URL copiada',
    toastInteractionsUrlCopied: 'Interactions Endpoint URL copiada',
    toastCallbackUrlCopied: 'Callback URL copiada',
    toastUserMessageCopied: 'Mensaje del usuario copiado',
    toastErrorCopied: 'Error copiado',
    toastInputCopied: 'Entrada copiada',
    toastOutputCopied: 'Salida copiada',
    toastCopyFailed: 'No pudimos copiar',
    toastModelUpdated: 'Modelo actualizado',
    toastModelUpdateFailed: 'No pudimos actualizar el modelo',
    toastReplyEveryMessage: 'El bot responderá cada mensaje apenas llegue',
    toastReplyTimingUpdated: 'Tiempo de respuesta actualizado',
    toastReplyTimingFailed: 'No pudimos actualizar el tiempo de respuesta',
    toastParticipantLimitUpdated: 'Respuestas por cliente actualizadas',
    toastMemoryOn: 'El bot recordará a los clientes',
    toastMemoryOff: 'El bot ya no recordará a los clientes',
    commentLabel: 'Comentarios en tus publicaciones',
    commentToggle: 'Enviar un mensaje privado a quien comenta',
    commentHint:
      'Cuando alguien comenta una de tus publicaciones, Ganju le envía tu mensaje en privado. Si responde, el bot sigue la conversación.',
    commentWhich: 'Qué comentarios',
    commentWithKeywords: 'Solo los que tienen una palabra clave',
    commentEvery: 'Todos los comentarios',
    commentKeywords: 'Palabras clave',
    commentKeywordsExample: 'MENÚ, PRECIO',
    commentKeywordsHint:
      'Sepáralas con comas. No importan las mayúsculas ni las tildes.',
    commentKeywordsInvalid:
      'Usa hasta {count} palabras clave de {length} caracteres cada una.',
    commentMessage: 'Mensaje privado',
    commentMessageExample:
      '¡Hola! Aquí está nuestro menú: https://… ¿Quieres hacer un pedido?',
    commentMessageHint:
      'Termina con una pregunta: Instagram solo deja que el bot vuelva a escribir cuando la persona responde.',
    commentMessageTooLong:
      'Es muy largo para un mensaje de Instagram. Acórtalo.',
    commentPublic: 'Respuesta pública (opcional)',
    commentPublicExample: '¡Te enviamos un mensaje!',
    commentPublicHint:
      'Se publica debajo del comentario después de enviar el mensaje privado.',
    commentPublicTooLong: 'Usa hasta {count} caracteres.',
    commentLimit: 'Límite diario',
    commentLimitHint:
      'Los comentarios que pasan el límite no reciben mensaje, ni después. Cada persona recibe un mensaje por publicación.',
    commentLimitValue: '{count} mensajes en 24 horas',
    commentLimitRecommended: '{count} mensajes en 24 horas (recomendado)',
    commentTurnOn: 'Activar',
    commentSave: 'Guardar',
    commentStats: 'Enviados en las últimas 24 horas: {count}.',
    commentStatsLimited: 'Quedaron por fuera del límite: {count}.',
    commentStatsFailed: 'No se enviaron: {count}. Último motivo: {error}',
    tagComment: 'Comentario: «{text}»',
    toastCommentSaved: 'Quienes comenten recibirán tu mensaje',
    toastCommentOff: 'Los comentarios ya no reciben un mensaje privado',
    toastCommentFailed:
      'Instagram no dejó que Ganju lea los comentarios de esta cuenta. Conecta la cuenta de nuevo y permite el acceso a los comentarios.',
    filesLabel: 'Fotos y documentos',
    filesToggle: 'Leer fotos y documentos',
    filesHint:
      'Cuando un cliente envía una foto, un PDF o un archivo de texto por este canal, el bot lo lee y responde según lo que dice. En la conversación ves el archivo y un resumen corto. Los archivos de Word, Excel y otros se guardan para ti, pero el bot no los lee.',
    toastFilesOn: 'El bot leerá fotos y documentos en este canal',
    toastFilesOff: 'El bot ya no leerá fotos y documentos en este canal',
    toastMemoryCleared: 'Olvidado',
    toastMarketingFailed: 'No se pudo cambiar. Inténtalo de nuevo.',
    toastMemoryClearFailed: 'No pudimos borrar lo que recuerda el bot',
    toastHandbackUpdated: 'Guardado',
    toastHandoffOn: 'El bot puede pasar chats a una persona',
    toastHandoffOff: 'El bot ya no pasa chats a una persona',
    toastHandlerBot: 'El bot vuelve a responder este chat',
    toastHandlerFailed: 'No pudimos actualizar este chat',
    toastChannelConnected: 'Canal conectado',
    instagramConnect: 'Conectar con Instagram',
    instagramTitle: 'Responde tus mensajes de Instagram',
    instagramHelp:
      'El bot responde los mensajes directos que recibe tu cuenta de Instagram, y tu equipo puede intervenir cuando quiera.',
    instagramStep1:
      'En la ventana de Meta, inicia sesión con el Instagram del negocio o con Facebook.',
    instagramStep2: 'Elige tu portafolio comercial y la cuenta de Instagram.',
    instagramStep3: 'Permite que Ganju lea y responda sus mensajes.',
    instagramRequirements:
      'La cuenta debe ser profesional (empresa o creador). En la app de Instagram del celular, activa Configuración → Mensajes y respuestas a historias → Controles de mensajes → Herramientas conectadas → Permitir acceso a los mensajes.',
    instagramCanceled: 'No se conectó Instagram.',
    instagramFailed: 'No se pudo conectar Instagram. Inténtalo de nuevo.',
    instagramConflict:
      'Esa cuenta de Instagram ya está conectada a otro proyecto. Quítala allá primero.',
    instagramOtherAccount:
      'Meta no compartió la cuenta de este canal, así que no se cambió nada. Inicia sesión de nuevo y selecciona esa cuenta.',
    instagramNoAccounts:
      'Meta no compartió ninguna cuenta de Instagram. Inicia sesión de nuevo y selecciona la cuenta del negocio.',
    instagramPickTitle: '¿Qué cuenta atiende el bot?',
    instagramPickHint:
      'Tu negocio compartió varias cuentas de Instagram. Elige la que atiende el bot.',
    instagramLimit:
      'Ya usaste todos los canales de tu plan. Quita uno o cambia de plan para conectar Instagram.',
    instagramSubscribeFailed:
      'Instagram quedó conectado, pero Ganju no pudo suscribirse a sus mensajes. Conéctalo de nuevo.',
    messengerConnect: 'Conectar con Facebook',
    messengerTitle: 'Responde los mensajes de tu página',
    messengerHelp:
      'El bot responde los mensajes que recibe tu página de Facebook en Messenger, y tu equipo puede intervenir cuando quiera.',
    messengerStep1: 'Inicia sesión con Facebook.',
    messengerStep2: 'Elige la página del negocio.',
    messengerStep3:
      'Permite que Ganju lea y responda los mensajes de la página.',
    messengerRequirements:
      'Debes ser administrador de la página, o tener en ella un rol que pueda gestionar mensajes.',
    messengerCanceled: 'No se conectó Messenger.',
    messengerFailed: 'No se pudo conectar Messenger. Inténtalo de nuevo.',
    messengerConflict:
      'Esa página ya está conectada a otro proyecto. Quítala allá primero.',
    messengerOtherPage:
      'Facebook no compartió la página de este canal, así que no se cambió nada. Inicia sesión de nuevo y selecciona esa página.',
    messengerLimit:
      'Ya usaste todos los canales de tu plan. Quita uno o cambia de plan para conectar Messenger.',
    messengerNoPages:
      'Facebook no compartió ninguna página en la que puedas responder mensajes. Inicia sesión de nuevo y selecciona la página.',
    messengerSubscribeFailed:
      'Messenger quedó conectado, pero Ganju no pudo suscribirse a los mensajes de la página. Conéctalo de nuevo.',
    messengerPickTitle: '¿Qué página responde en Messenger?',
    messengerPickHint:
      'Administras varias páginas. Elige la que atiende el bot.',
    toastChannelCreateFailed: 'No pudimos crear el canal',
    toastChannelEnabled: 'Canal activado',
    toastChannelDisabled: 'Canal desactivado',
    toastChannelUpdateFailed: 'No pudimos actualizar el canal',
    toastChannelRemoved: 'Canal eliminado',
    toastChannelRemoveFailed: 'No pudimos eliminar el canal'
  }
};
