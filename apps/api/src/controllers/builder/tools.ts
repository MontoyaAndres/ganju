import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  ne,
  sql
} from 'drizzle-orm';
import { createTwoFilesPatch } from 'diff';
import { utils } from '@ganju/utils';
import { db } from '@ganju/db';
import type { Database } from '@ganju/db';
import type { CodeEdit } from '@ganju/utils';

import * as customCodeActions from '../artifact/customCodeActions';
import {
  readCustomCodeConfig,
  resolveCustomCodeToolReadOnly
} from '../artifact/customCode';
import { buildArtifactConnections } from '../artifact/connections';
import { DATA_TOOL_MAX_LIMIT } from '@ganju/utils/data';
import { generateEmbedding } from '../../utils/embedding';

import { BUILDER_DOCS } from './docs.generated';
import { lastSchemaPush, stageData, testEmail } from './dataItems';
import { stageProject } from './projectItems';
import { broadcastsTool } from './broadcastItems';

import type { Bindings } from '../../types';
import type { StagedItem } from './items';

export type { StagedItem } from './items';

export interface BuilderCard {
  kind: 'change_set' | 'patch' | 'connect_account' | 'secret' | 'upload';
  [key: string]: unknown;
}

export interface BuilderToolContext {
  env: Bindings;
  db: Database;
  organizationId: string;
  projectId: string;
  artifactId: string;
  userId: string;
  conversationId: string;
  staged: StagedItem[];
  onCard: (card: BuilderCard) => void;
}

export interface BuilderToolResult {
  content: string;
  isError: boolean;
  endsTurn?: boolean;
}

const MAX_RESULT = 24_000;
// Leaves room for the line that says which part it is.
const MAX_FILE_PART = MAX_RESULT - 500;
const clip = (text: string) =>
  text.length > MAX_RESULT
    ? `${text.slice(0, MAX_RESULT)}\n…(${text.length - MAX_RESULT} more characters cut)`
    : text;
const json = (value: unknown) => JSON.stringify(value, null, 1);
const outside = (source: string, value: unknown) =>
  utils.wrapUntrustedContent(
    source,
    typeof value === 'string' ? value : json(value)
  );

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  required
});
const anyObject = (description: string) => ({
  type: 'object',
  description,
  additionalProperties: true
});

// Accounts a project connects with one click (the Tools page's sign-ins).
const ACCOUNT_PROVIDERS = Object.keys(utils.oauthProviders);

export const BUILDER_TOOLS = [
  {
    name: 'project',
    description: `Read now: overview, what the project is made of right now: the bot's instructions, its actions (and whether a developer uploads them), tools (on/off), data tables, saved queries, triggers, knowledge, prompts, connected accounts, secret labels, the owner's account, and how its tools have been doing (calls, errors) over the last 7 days.
chats {channelId?, query?, private?}: the groups and channels the bot can post to on Telegram, Slack and Discord, newest first, with the channelId and chatId a chat trigger takes. query finds one by name. private: true lists one-to-one chats instead, only for when the owner wants to alert one person.
Stage (needs label): set_instructions {text}, the whole new text of the bot's instructions (at most ${utils.constants.BOT_INSTRUCTIONS_MAX_LENGTH} characters; empty clears them).`,
    input_schema: obj(
      {
        action: {
          type: 'string',
          enum: ['overview', 'chats', 'set_instructions']
        },
        label: { type: 'string' },
        text: { type: 'string' },
        channelId: { type: 'string', description: 'chats: only this channel' },
        query: { type: 'string', description: "chats: part of a chat's name" },
        private: { type: 'boolean' }
      },
      ['action']
    )
  },
  {
    name: 'functions',
    description: `The project's actions (code).
- read: the files, manifest and config of a version (default: the live one, or the newest draft when nothing is live). Lists recent versions too. When it is too long for one answer, files come as their sizes: read each with file (one path), and go on from the fromLine (and fromColumn, for one very long line) it gives while it says there is more. If the manifest comes as names too, read one action's definition with tool.
- edit_draft: save a new draft that is a copy of versionId (default: the one read shows) with only your changes. Prefer it over save_draft for changing actions that exist: it costs less and leaves everything else exactly as it was. files adds or replaces whole files; then edits replace exact pieces of code, in order; removeFiles drops files; manifest.tools has only the new or changed actions, each complete (the rest stay); removeTools drops actions by name. Read the code you change first. To go on from a draft you saved (a second change, a fix), pass its versionId, or its changes are left out. config has only the settings that change. Same limits as save_draft.
- save_draft: for the first actions of a project, or a rewrite. Save a new draft from the complete set of files plus the manifest (and optionally config). Returns its versionId. Nobody sees drafts. Always send every file and every action of the project, not only the changed ones. Not available when a developer uploads the live actions: use propose_patch.
- logs: the latest real calls of the live actions (optionally one tool), with their errors and ctx.log lines.
- turn_on {versionId}: stage making a version live (the owner applies it with the change set): a new draft, or an earlier version to go back to (one with publishedAt was live before; read lists the last 20 with their dates). Going back puts that version's actions back as they were, and drops any action added since.`,
    input_schema: obj(
      {
        action: {
          type: 'string',
          enum: ['read', 'edit_draft', 'save_draft', 'logs', 'turn_on']
        },
        versionId: { type: 'string' },
        files: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'path -> file content (save_draft, edit_draft)'
        },
        file: { type: 'string', description: 'read: one file path' },
        fromLine: {
          type: 'integer',
          description: 'read with file: the first line wanted (default 1)'
        },
        fromColumn: {
          type: 'integer',
          description: 'read with file: where to go on in a very long line'
        },
        edits: {
          type: 'array',
          description: 'edit_draft: pieces of code to replace, in order',
          items: obj(
            {
              file: { type: 'string' },
              old_text: {
                type: 'string',
                description:
                  'copied exactly from the file, with enough around it to be there only once'
              },
              new_text: { type: 'string' }
            },
            ['file', 'old_text', 'new_text']
          )
        },
        removeFiles: { type: 'array', items: { type: 'string' } },
        removeTools: { type: 'array', items: { type: 'string' } },
        manifest: anyObject('{ "tools": [...] } (save_draft, edit_draft)'),
        config: anyObject(
          '{ allowedHosts? (["none"] when no action fetches), connections?, timeoutMs? }. save_draft: all of it, or left out to keep it. edit_draft: only what changes'
        ),
        tool: { type: 'string', description: 'logs, read: one action name' },
        limit: { type: 'integer' },
        label: {
          type: 'string',
          description: 'turn_on: the line the owner reads on the card'
        }
      },
      ['action']
    )
  },
  {
    name: 'run_test',
    description:
      'Run one action of a saved version (draft or live) on a sample input, the way the bot would call it. Real effects happen for real (emails sent, rows written). Returns the output, errors, ctx.log lines and schema violations.',
    input_schema: obj(
      {
        versionId: { type: 'string' },
        tool: { type: 'string' },
        input: anyObject('the action input')
      },
      ['versionId', 'tool']
    )
  },
  {
    name: 'data',
    description: `The project's database.
Read now: describe (tables, columns, saved queries, triggers, time zone, and whether a developer pushes the tables from code), rows {table, where?, limit?}, run_query {name, params?}.
Send now: test_email {table, email: {to, subject?, text}, rowId?}: an email trigger's message built from a row (the newest by default), sent only to the owner's own address whatever "to" says. For a schedule's email: test_email {schedule: {query?, params?}, email}, its query run for today (a query staged here and not applied yet runs as staged). Use it so the owner sees an email before it is due.
Stage for the change set (each needs label, the plain line the owner reads):
- create_database {name?}, delete_database
- set_time_zone {timeZone}: the database's time zone, an IANA name such as America/Bogota, or null for UTC. Schedules and {{today}} run in it, and its clocks restart in the new zone (a time that already passed there today isn't sent late).
- create_table {table: {name, label?, description?, displayColumn?, access?, customerScoped?, history?, source?, columns: [...]}} (source {uri, sheet?, key}: rows synced from a spreadsheet in knowledge, the way to import one), change_table {table, patch}, drop_table {table}
- add_column {table, column: {name, type, ...}}, change_column {table, column, patch}, drop_column {table, column}
- add_rows {table, rows: [{...}]}, change_rows {table, updates: [{id, set}]}, delete_rows {table, ids}
- save_query {query: {name, description?, sql, params?, assistant?}}, drop_query {name}
- save_trigger {trigger: {name, table, on, after?, when?, and one action: function | webhook | chat {channelId, chatId, text} (ids from project chats; text takes {{column}}) | email | customer}}, turn_trigger {name, enabled}, drop_trigger {name}
- a schedule is a save_trigger with on "schedule", no table or when: {name, on: "schedule", every: "day" | "week", days?: ["mon", ...], at: "21:00" (the database's time zone), query?: a saved query whose rows go with each run, params?: {name: "{{today}}" | "{{yesterday}}" (dates) | "{{today_start}}" | "{{today_end}}" (the local day's bounds as UTC datetimes, for created_at) | "{{now}}" | a value}, skipEmpty?: true (nothing runs when the query returns no rows), and one action: email (the rows listed after its text; text takes {{date}} and {{count}}) | function | webhook}. At most 5 per database; daily is the most often.
Deletes (drop_*, delete_*) make the owner type the name of what goes. Stage in the order they must happen (a table before the trigger on it).`,
    input_schema: obj(
      {
        action: {
          type: 'string',
          enum: [
            'describe',
            'rows',
            'run_query',
            'test_email',
            'create_database',
            'delete_database',
            'set_time_zone',
            'create_table',
            'change_table',
            'drop_table',
            'add_column',
            'change_column',
            'drop_column',
            'add_rows',
            'change_rows',
            'delete_rows',
            'save_query',
            'drop_query',
            'save_trigger',
            'turn_trigger',
            'drop_trigger'
          ]
        },
        label: { type: 'string' },
        table: {
          description: 'a table name, or for create_table the table',
          type: ['string', 'object']
        },
        column: {
          description: 'a column name, or for add_column the column',
          type: ['string', 'object']
        },
        patch: anyObject('change_table / change_column: only what changes'),
        where: anyObject('rows: filter like {"status":"open"}'),
        limit: { type: 'integer' },
        name: { type: 'string', description: 'a query or trigger name' },
        params: anyObject('run_query params'),
        rows: { type: 'array', items: { type: 'object' } },
        updates: { type: 'array', items: { type: 'object' } },
        ids: { type: 'array', items: { type: 'integer' } },
        query: anyObject('save_query'),
        timeZone: {
          type: ['string', 'null'],
          description: 'set_time_zone: an IANA name, or null for UTC'
        },
        trigger: anyObject('save_trigger'),
        enabled: { type: 'boolean' },
        email: anyObject('test_email: {to, subject?, text}'),
        schedule: anyObject(
          "test_email for a schedule's email: {query?, params?}"
        ),
        rowId: { type: 'integer' }
      },
      ['action']
    )
  },
  {
    name: 'knowledge',
    description: `What the bot knows.
Read now: list (notes, files and websites with their id and status), search {query} (the excerpts the bot would find).
Stage (each needs label): add_note {title, text, description?}, edit_note {id, text?, title?}, add_website {title, url, maxPages?, maxDepth?}, remove {id} (the owner types its title; a removed file's contents can't come back). Files are uploaded by the owner through ask_owner.`,
    input_schema: obj(
      {
        action: {
          type: 'string',
          enum: [
            'list',
            'search',
            'add_note',
            'edit_note',
            'add_website',
            'remove'
          ]
        },
        label: { type: 'string' },
        query: { type: 'string' },
        id: { type: 'string' },
        title: { type: 'string' },
        text: { type: 'string' },
        description: { type: 'string' },
        url: { type: 'string' },
        maxPages: { type: 'integer' },
        maxDepth: { type: 'integer' }
      },
      ['action']
    )
  },
  {
    name: 'prompts',
    description: `Slash-command prompt templates the bot's users can pick.
Read now: list (with ids).
Stage (each needs label): create {title, description?, messages: [{role, content}], schema?}, edit {id, ...only what changes}, remove {id} (the owner types its title). {{name}} in a message is filled from schema's properties.`,
    input_schema: obj(
      {
        action: { type: 'string', enum: ['list', 'create', 'edit', 'remove'] },
        label: { type: 'string' },
        id: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        messages: { type: 'array', items: { type: 'object' } },
        schema: anyObject('JSON schema of the arguments')
      },
      ['action']
    )
  },
  {
    name: 'tools',
    description: `Ready-made tools.
Read now: catalog {query?} (what can be added, and which account each needs), list (what the project has, with id and on/off).
Stage (each needs label): add {toolKey, config?} (a catalog tool; "http-endpoint" with its config, where {{name}} in its url, query, headers or body is filled from inputSchema's property of that name, so a path like /todos/{id} is written /todos/{{id}}; "mcp-proxy" for a catalog MCP server without sign-in), change {id, config}, turn {id, enabled}, remove {id} (the owner types its name; its own key or sign-in goes with it). A catalog tool that needs an account works only once the owner connects it (ask_owner).`,
    input_schema: obj(
      {
        action: {
          type: 'string',
          enum: ['catalog', 'list', 'add', 'change', 'turn', 'remove']
        },
        label: { type: 'string' },
        query: { type: 'string' },
        id: { type: 'string' },
        toolKey: { type: 'string' },
        config: anyObject('the tool settings'),
        metadata: anyObject('optional tool metadata'),
        enabled: { type: 'boolean' }
      },
      ['action']
    )
  },
  {
    name: 'broadcasts',
    description: `One message to many customers of the project, on its channels: now (the owner's "Send now"), once at a time, or every day or week, in the project's time zone. Use it for the same message to a group (a weekly menu, a promotion, a phrase every morning, "we're closed tomorrow"), not for a message that depends on one customer's data or on something that just happened (that is a customer trigger or an action).
Read now: list; estimate {broadcast}: who gets a normal message, who a WhatsApp template, who is skipped and why, Meta's cost and warnings.
Send now: test {broadcast}: the message sent only to the owner's own chats on its channels (the ones they linked), never to customers. Use it so the owner sees the message before applying.
Stage (each needs label): create {broadcast, enabled?}, edit {id, broadcast} (the whole broadcast again), turn {id, enabled}, remove {id} (the owner types its name). A staged broadcast always has a schedule; sending one now is the owner's button.
broadcast: {name, channelIds: [the channels' ids, from the overview], audience: {kind: "everyone", activeDays?} | {kind: "table", table, idColumn (participant_id on a customer-scoped table, or a text column holding participant ids), where?: {column: value}}, content: {kind: "fixed", text, resourceId? (a photo, video or PDF of knowledge)} | {kind: "rotate", table, textColumn, orderColumn? ("id" or a unique column), resourceColumn? (a file column), whenDone: "restart" | "stop"}, template?: {name, language, params: one per variable, each fixed text or "{{name}}" (the customer's name) or "{{text}}" (the message's text)}, schedule: {once: ISO date-time} | {every: "day" | "week", at: "08:00", days?: ["mon", ...]}}.
On WhatsApp only customers who wrote in the last 24 hours get the text; the rest get the template (an approved one, from the channel's templates; with a photo or document, one whose header is that kind of file), or are skipped without one. Discord takes only a table audience. Customers who asked to stop promotions are always skipped. A project sends at most 5 in 24 hours and has at most 5 repeating ones on; paid plans only.`,
    input_schema: obj(
      {
        action: {
          type: 'string',
          enum: ['list', 'estimate', 'test', 'create', 'edit', 'turn', 'remove']
        },
        label: { type: 'string' },
        id: { type: 'string' },
        enabled: { type: 'boolean' },
        broadcast: anyObject('the broadcast (estimate, test, create, edit)')
      },
      ['action']
    )
  },
  {
    name: 'docs',
    description: `Ganju's documentation for developers, as the docs site has it. topic "cli": the ganju command line (install, sign in, deploy actions from a computer, test, logs, versions, secrets, CI tokens). topic "cli_data": its ganju data commands (rows, imports, schema as code, restore). Read it before answering a question about the command line.`,
    input_schema: obj(
      { topic: { type: 'string', enum: Object.keys(BUILDER_DOCS) } },
      ['topic']
    )
  },
  {
    name: 'propose_changes',
    description:
      'Show the owner everything staged so far as one change set card with an Apply button. summary: one or two plain sentences of what the change does for them, in the language the owner writes in. Nothing changes until they click Apply; you hear how it went in their next message.',
    input_schema: obj({ summary: { type: 'string' } }, ['summary'])
  },
  {
    name: 'propose_patch',
    description:
      'When a developer uploads the live actions: the changed files of their project (path -> full new content, or null to delete), shown to the owner as a patch to pass on. note: one or two plain sentences of what it changes, in the language the owner writes in. Nothing is saved here.',
    input_schema: obj(
      {
        files: {
          type: 'object',
          additionalProperties: { type: ['string', 'null'] },
          description: 'path -> full new content, or null to delete'
        },
        note: { type: 'string' }
      },
      ['files', 'note']
    )
  },
  {
    name: 'ask_owner',
    description:
      'Show the owner a card for something only they can do: kind "connect_account" (provider, e.g. google-calendar), "secret" (label, plus step-by-step where to find it in message), or "upload" (what file you need in message). Values never enter the conversation. The card ends your reply; their next message says what they did.',
    input_schema: obj(
      {
        kind: { type: 'string', enum: ['connect_account', 'secret', 'upload'] },
        provider: { type: 'string', enum: ACCOUNT_PROVIDERS },
        label: { type: 'string' },
        message: { type: 'string' }
      },
      ['kind', 'message']
    )
  }
];

type ManifestTool = {
  name: string;
  title?: string;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
  data?: { access?: string; tables?: string[] };
};

const caller = (ctx: BuilderToolContext) => ({ env: ctx.env, db: ctx.db });
const ids = (ctx: BuilderToolContext) => ({
  organizationId: ctx.organizationId,
  projectId: ctx.projectId,
  userId: ctx.userId
});

const openDatabase = (ctx: BuilderToolContext) =>
  db.data.openArtifactDatabase(
    ctx.db,
    ctx.env.PROJECT_DATABASE,
    ctx.artifactId
  );

const dataCallerFor = (
  ctx: BuilderToolContext,
  opened: NonNullable<Awaited<ReturnType<typeof openDatabase>>>
) => db.data.dataCaller(opened, { actor: `user:${ctx.userId}` });

const settledValue = <T>(result: PromiseSettledResult<T>): T => {
  if (result.status === 'rejected') throw result.reason;
  return result.value;
};

const describeData = async (ctx: BuilderToolContext) => {
  const opened = await openDatabase(ctx);
  if (!opened) return null;
  const who = dataCallerFor(ctx, opened);
  // Metered: the first call after the object's alarm carries what the alarm
  // read and wrote, and an unmetered one would drop it.
  const tally = db.data.createDataUsageTally();
  const settled = await Promise.allSettled([
    db.data.callData('describe', () => opened.stub.describe(who), tally),
    db.data.callData('schemaRead', () => opened.stub.schemaRead(), tally),
    db.data.callData('listQueries', () => opened.stub.listQueries(who), tally),
    db.data.callData('listTriggers', () => opened.stub.listTriggers(who), tally)
  ]);
  // Recorded once every call has settled, so none adds to it after.
  await db.data
    .recordDataUsage(ctx.db, opened.row.organizationId, opened.row.id, tally)
    .catch(error => console.error('data-usage-record-failed', error));
  const described = settledValue(settled[0]);
  const stored = settledValue(settled[1]);
  const queries = settledValue(settled[2]);
  const triggers = settledValue(settled[3]);
  // describe answers with the caller's access, which for the owner is always
  // full; what the bot may do is the table's own setting.
  const botAccess = new Map(stored.tables.map(t => [t.name, t.access]));
  const shown = described as { tables: { name: string; access: string }[] };
  const schema = {
    ...shown,
    tables: shown.tables.map(table => ({
      ...table,
      access: botAccess.get(table.name) ?? table.access
    }))
  };
  const pushed = await lastSchemaPush(caller(ctx), ctx.artifactId, opened.row);
  return {
    timeZone: stored.timeZone ?? 'UTC (none set)',
    schema,
    queries,
    triggers,
    ...(pushed
      ? {
          tablesFromCode: `A developer pushes these tables from a schema file (last on ${pushed.toISOString()}). Table and column changes made here are put back by their next push.`
        }
      : {})
  };
};

const versionsSummary = async (ctx: BuilderToolContext) => {
  const listed = await customCodeActions.listVersions(caller(ctx), ids(ctx));
  const live = listed.versions.find(v => v.id === listed.activeVersionId);
  return {
    liveVersionId: listed.activeVersionId,
    developerUploaded: Boolean(
      live && live.sourceKind !== utils.constants.CUSTOM_CODE_SOURCE_KIND_EDITOR
    ),
    versions: listed.versions.slice(0, 20).map(v => ({
      id: v.id,
      version: v.version,
      status: v.status,
      byDeveloper:
        v.sourceKind !== utils.constants.CUSTOM_CODE_SOURCE_KIND_EDITOR,
      tools: (v.tools as ManifestTool[]).map(t => t.name),
      error: v.error,
      createdAt: v.createdAt.toISOString(),
      publishedAt: v.publishedAt?.toISOString() ?? null
    }))
  };
};

// Where a chat trigger can post.
const POSTABLE_PLATFORMS = [
  utils.constants.CHANNEL_PLATFORM_TELEGRAM,
  utils.constants.CHANNEL_PLATFORM_SLACK,
  utils.constants.CHANNEL_PLATFORM_DISCORD
];
const MAX_CHATS = 50;

const listChats = async (
  ctx: BuilderToolContext,
  input: { channelId?: string; query?: string; private?: boolean }
) => {
  const { channel, channelConversation: chat } = db.schema;
  const PRIVATE = utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE;
  const query = input.query?.trim().replace(/[\\%_]/g, m => `\\${m}`);
  const rows = await ctx.db
    .select({
      channelId: chat.channelId,
      platform: channel.platform,
      channelStatus: channel.status,
      chatId: chat.externalConversationId,
      name: chat.title,
      kind: chat.scope,
      lastMessageAt: chat.lastMessageAt
    })
    .from(chat)
    .innerJoin(channel, eq(channel.id, chat.channelId))
    .where(
      and(
        eq(channel.artifactId, ctx.artifactId),
        inArray(channel.platform, POSTABLE_PLATFORMS),
        input.private ? eq(chat.scope, PRIVATE) : ne(chat.scope, PRIVATE),
        input.channelId ? eq(channel.id, input.channelId) : undefined,
        query ? ilike(chat.title, `%${query}%`) : undefined
      )
    )
    .orderBy(sql`${chat.lastMessageAt} desc nulls last`, desc(chat.id))
    .limit(MAX_CHATS + 1);
  return {
    chats: rows.slice(0, MAX_CHATS),
    ...(rows.length > MAX_CHATS ? { more: 'Narrow it with query.' } : {})
  };
};

const toolHealth = async (ctx: BuilderToolContext) => {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  return ctx.db
    .select({
      name: db.schema.mcpRequest.toolName,
      calls: sql<number>`count(*)::int`,
      errors: sql<number>`count(*) filter (where ${db.schema.mcpRequest.errorMessage} is not null)::int`
    })
    .from(db.schema.mcpRequest)
    .innerJoin(
      db.schema.mcpSession,
      eq(db.schema.mcpRequest.sessionId, db.schema.mcpSession.id)
    )
    .where(
      and(
        eq(db.schema.mcpSession.artifactId, ctx.artifactId),
        eq(db.schema.mcpRequest.method, 'tools/call'),
        isNotNull(db.schema.mcpRequest.toolName),
        gte(db.schema.mcpRequest.createdAt, since)
      )
    )
    .groupBy(db.schema.mcpRequest.toolName);
};

// Instagram and Messenger show only where the app's keys are set.
const channelsToConnect = (ctx: BuilderToolContext): string[] => {
  const has = (...keys: string[]) =>
    keys.every(key => !!utils.getEnv({ env: ctx.env }, key));
  return [
    'WhatsApp',
    ...(has(
      'INSTAGRAM_APP_ID',
      'INSTAGRAM_APP_SECRET',
      'INSTAGRAM_LOGIN_CONFIG_ID'
    )
      ? ['Instagram']
      : []),
    ...(has('MESSENGER_APP_ID', 'MESSENGER_APP_SECRET') ? ['Messenger'] : []),
    'Telegram',
    'Slack',
    'Discord'
  ];
};

// The bot's handle or number, as the owner sees the channel.
const channelName = (metadata: unknown): string | null => {
  const m = (metadata ?? {}) as Record<
    string,
    { bot?: Record<string, unknown> } | undefined
  >;
  for (const platform of [
    'telegram',
    'slack',
    'discord',
    'whatsapp',
    'instagram',
    'messenger'
  ]) {
    const bot = m[platform]?.bot;
    const name =
      bot?.username ?? bot?.displayPhoneNumber ?? bot?.verifiedName ?? null;
    if (typeof name === 'string' && name) {
      return platform === 'whatsapp' ? name : `@${name}`;
    }
    // A Facebook Page without a username goes by its name.
    if (platform === 'messenger' && typeof bot?.name === 'string' && bot.name) {
      return bot.name;
    }
  }
  return null;
};

const overview = async (ctx: BuilderToolContext) => {
  const [owner] = await ctx.db
    .select({ name: db.schema.user.name, email: db.schema.user.email })
    .from(db.schema.user)
    .where(eq(db.schema.user.id, ctx.userId))
    .limit(1);
  const [
    [project],
    tools,
    prompts,
    resources,
    credentials,
    actions,
    data,
    health,
    channels,
    broadcasts
  ] = await Promise.all([
    ctx.db
      .select({
        botInstructions: db.schema.project.botInstructions,
        slug: db.schema.artifact.slug
      })
      .from(db.schema.project)
      .innerJoin(db.schema.artifact, eq(db.schema.artifact.id, ctx.artifactId))
      .where(eq(db.schema.project.id, ctx.projectId))
      .limit(1),
    ctx.db
      .select()
      .from(db.schema.artifactTool)
      .where(eq(db.schema.artifactTool.artifactId, ctx.artifactId)),
    ctx.db
      .select({
        id: db.schema.artifactPrompt.id,
        title: db.schema.artifactPrompt.title
      })
      .from(db.schema.artifactPrompt)
      .where(eq(db.schema.artifactPrompt.artifactId, ctx.artifactId)),
    ctx.db
      .select({
        id: db.schema.artifactResource.id,
        title: db.schema.artifactResource.title,
        uri: db.schema.artifactResource.uri,
        status: db.schema.artifactResource.status,
        sourceType: db.schema.artifactResource.sourceType
      })
      .from(db.schema.artifactResource)
      .where(eq(db.schema.artifactResource.artifactId, ctx.artifactId)),
    ctx.db
      .select()
      .from(db.schema.artifactCredential)
      .where(eq(db.schema.artifactCredential.artifactId, ctx.artifactId)),
    versionsSummary(ctx),
    describeData(ctx).catch((error: Error) => ({ error: error.message })),
    toolHealth(ctx),
    ctx.db
      .select({
        id: db.schema.channel.id,
        platform: db.schema.channel.platform,
        metadata: db.schema.channel.metadata,
        status: db.schema.channel.status,
        conversations: db.schema.channel.conversationCount
      })
      .from(db.schema.channel)
      .where(eq(db.schema.channel.artifactId, ctx.artifactId)),
    ctx.db
      .select({
        id: db.schema.broadcast.id,
        name: db.schema.broadcast.name,
        enabled: db.schema.broadcast.enabled,
        schedule: db.schema.broadcast.schedule,
        nextRunAt: db.schema.broadcast.nextRunAt
      })
      .from(db.schema.broadcast)
      .where(eq(db.schema.broadcast.projectId, ctx.projectId))
  ]);

  const mcpRoot = utils
    .getEnv({ env: ctx.env }, 'NEXT_PUBLIC_MCP_URL')
    ?.replace(/\/+$/, '');

  return {
    owner: owner ?? null,
    mcpUrl: mcpRoot && project?.slug ? `${mcpRoot}/${project.slug}` : null,
    botInstructions: project?.botInstructions ?? null,
    tools: tools.map(t => ({
      id: t.id,
      toolKey: t.toolKey,
      enabled: t.enabled,
      name: (t.config as { name?: string } | null)?.name ?? null
    })),
    actions,
    data: data ?? 'no database yet',
    knowledge: resources,
    prompts,
    secretLabels: credentials
      .filter(
        row => row.provider === utils.constants.CREDENTIAL_PROVIDER_CUSTOM_CODE
      )
      .map(row => (row.metadata as { label?: string } | null)?.label)
      .filter(Boolean),
    accounts: buildArtifactConnections({ env: ctx.env }, credentials)
      .filter(connection => connection.configured)
      .map(({ provider, connected, needsReauth }) => ({
        provider,
        connected,
        needsReauth
      })),
    health: health.filter(row => row.calls > 0),
    channels: channels.map(({ metadata, ...channel }) => ({
      ...channel,
      name:
        channel.platform === utils.constants.CHANNEL_PLATFORM_TEST
          ? 'Try it as a customer (reaches only the owner)'
          : channelName(metadata)
    })),
    channelsToConnect: channelsToConnect(ctx),
    broadcasts
  };
};

type VersionsSummary = Awaited<ReturnType<typeof versionsSummary>>;

const shownVersionId = (summary: VersionsSummary, versionId?: string) =>
  versionId ?? summary.liveVersionId ?? summary.versions[0]?.id;

const readVersion = async (ctx: BuilderToolContext, versionId?: string) => {
  const summary = await versionsSummary(ctx);
  const id = shownVersionId(summary, versionId);
  if (!id) return { ...summary, note: 'The project has no actions yet.' };
  const source = await customCodeActions.readSource(caller(ctx), {
    ...ids(ctx),
    versionId: id
  });
  const { tool } = await resolveCustomCodeToolReadOnly(
    ctx.db,
    ctx.organizationId,
    ctx.projectId
  );
  const { activeVersionId: _, ...config } = tool
    ? readCustomCodeConfig(tool)
    : {};
  return {
    ...summary,
    shown: {
      versionId: id,
      byDeveloper:
        source.sourceKind !== utils.constants.CUSTOM_CODE_SOURCE_KIND_EDITOR,
      readableSource: source.snapshot || source.editable,
      files: source.files,
      manifest: { tools: source.tools }
    },
    config
  };
};

// What `read` answers: everything when it fits, or what is left to read and
// how. Cut in the middle, the assistant could neither see the rest nor save
// without it.
const readActions = async (
  ctx: BuilderToolContext,
  input: {
    versionId?: string;
    file?: string;
    fromLine?: number;
    fromColumn?: number;
    tool?: string;
  }
): Promise<string> => {
  const version = await readVersion(ctx, input.versionId);
  if (!('shown' in version)) return json(version);
  const { shown } = version;
  const files: Record<string, string> = shown.files ?? {};

  if (input.file) {
    if (!Object.keys(files).includes(input.file)) {
      throw new Error(
        `No file ${input.file}. The files are: ${Object.keys(files).join(', ')}`
      );
    }
    const part = utils.readCodePart(
      files[input.file],
      input.fromLine ?? 1,
      MAX_FILE_PART,
      input.fromColumn ?? 1
    );
    const next = part.nextColumn
      ? `fromLine ${part.fromLine} and fromColumn ${part.nextColumn}`
      : part.toLine < part.totalLines
        ? `fromLine ${part.toLine + 1}`
        : null;
    return [
      `${input.file} of version ${shown.versionId}, lines ${part.fromLine} to ${part.toLine} of ${part.totalLines}.`,
      part.nextColumn || (input.fromColumn ?? 1) > 1
        ? ' This is one piece of a very long line.'
        : '',
      next
        ? ` There is more: read it with ${next}.`
        : ' That is the end of the file.',
      ` The code starts on the next line.\n${part.text}`
    ].join('');
  }

  if (input.tool) {
    const found = (shown.manifest.tools as ManifestTool[]).find(
      tool => tool.name === input.tool
    );
    if (!found) throw new Error(`No action ${input.tool} in this version`);
    return json(found);
  }

  const whole = json(version);
  if (whole.length <= MAX_RESULT) return whole;
  const sized = {
    ...version,
    note: 'Too long for one answer. Read each file you need with file, and change it with edit_draft.',
    shown: {
      ...shown,
      files: Object.fromEntries(
        Object.entries(files).map(([path, text]) => [
          path,
          { lines: text.split('\n').length, characters: text.length }
        ])
      )
    }
  };
  const withoutFiles = json(sized);
  if (withoutFiles.length <= MAX_RESULT) return withoutFiles;
  return json({
    ...sized,
    note: `${sized.note} The manifest is only names here: read an action's definition with tool.`,
    shown: {
      ...sized.shown,
      manifest: {
        tools: (shown.manifest.tools as ManifestTool[]).map(tool => tool.name)
      }
    }
  });
};

const saveDraft = async (
  ctx: BuilderToolContext,
  input: {
    files?: Record<string, string>;
    manifest?: { tools?: unknown[] };
    config?: unknown;
  }
) => {
  const summary = await versionsSummary(ctx);
  if (summary.developerUploaded) {
    throw new Error(
      'A developer uploads the live actions, so drafts are not saved here. Answer the change with propose_patch.'
    );
  }
  const files = input.files ?? {};
  if (!files[utils.constants.CUSTOM_CODE_MAIN_MODULE]) {
    throw new Error('save_draft needs files with index.js');
  }
  if (!input.manifest?.tools?.length) {
    throw new Error('save_draft needs manifest.tools');
  }
  utils.validateProjectFiles(files);

  const values =
    await utils.Schema.ARTIFACT_CUSTOM_CODE_CREATE_VERSION.parseAsync({
      ...ids(ctx),
      manifest: input.manifest,
      ...(input.config ? { config: input.config } : {})
    });
  const created = await customCodeActions.createDraft(caller(ctx), values);
  const bundle = new TextEncoder().encode(utils.encodeProject(files));
  const stored = await customCodeActions.storeBundle(
    caller(ctx),
    await utils.Schema.ARTIFACT_CUSTOM_CODE_UPLOAD_BUNDLE.parseAsync({
      ...ids(ctx),
      versionId: created.id,
      sourceKind: utils.constants.CUSTOM_CODE_SOURCE_KIND_EDITOR
    }),
    bundle.buffer as ArrayBuffer
  );
  return {
    versionId: stored.id,
    status: stored.status,
    error: stored.error,
    warnings: created.warnings
  };
};

const editDraft = async (
  ctx: BuilderToolContext,
  input: {
    versionId?: string;
    edits?: CodeEdit[];
    files?: Record<string, string>;
    removeFiles?: string[];
    manifest?: { tools?: ManifestTool[] };
    removeTools?: string[];
    config?: Record<string, unknown>;
  }
) => {
  const summary = await versionsSummary(ctx);
  const id = shownVersionId(summary, input.versionId);
  if (!id) {
    throw new Error('There are no actions to edit yet: use save_draft.');
  }
  // Without this, a second edit would start from the live version again and
  // leave the first one's changes out.
  const live = summary.versions.find(v => v.id === summary.liveVersionId);
  const newer = summary.versions.find(
    v => live && v.version > live.version && !v.byDeveloper
  );
  if (!input.versionId && newer) {
    throw new Error(
      `There is a draft (${newer.id}, version ${newer.version}) newer than the live version. Pass versionId: that draft's to go on from it, or ${id} to start again from the live version.`
    );
  }
  const source = await customCodeActions.readSource(caller(ctx), {
    ...ids(ctx),
    versionId: id
  });
  if (source.sourceKind !== utils.constants.CUSTOM_CODE_SOURCE_KIND_EDITOR) {
    throw new Error(
      'A developer uploaded this version, so it is not edited here. Answer the change with propose_patch.'
    );
  }
  if (!source.files) {
    throw new Error("This version's code isn't available to edit.");
  }

  const files = utils.applyCodeEdits(
    { ...source.files, ...input.files },
    input.edits ?? []
  );
  for (const path of input.removeFiles ?? []) {
    if (!Object.keys(files).includes(path)) throw new Error(`No file ${path}`);
    delete files[path];
  }

  const tools = new Map(
    (source.tools as ManifestTool[]).map(tool => [tool.name, tool])
  );
  for (const name of input.removeTools ?? []) {
    if (!tools.delete(name)) throw new Error(`No action ${name}`);
  }
  for (const tool of input.manifest?.tools ?? []) tools.set(tool.name, tool);

  // A draft's config replaces the project's whole config, the live actions'
  // too, so settings that were not sent are kept.
  let config: Record<string, unknown> | undefined;
  if (input.config) {
    const { tool } = await resolveCustomCodeToolReadOnly(
      ctx.db,
      ctx.organizationId,
      ctx.projectId
    );
    const { activeVersionId: _, ...current } = tool
      ? readCustomCodeConfig(tool)
      : {};
    config = { ...current, ...input.config };
  }

  return saveDraft(ctx, {
    files,
    manifest: { tools: [...tools.values()] },
    config
  });
};

// What turning a version on lets the bot do, from its settings rather than
// from the model's words: the card lists these.
const turnOnEffects = async (ctx: BuilderToolContext, versionId: string) => {
  const source = await customCodeActions.readSource(caller(ctx), {
    ...ids(ctx),
    versionId
  });
  const { tool } = await resolveCustomCodeToolReadOnly(
    ctx.db,
    ctx.organizationId,
    ctx.projectId
  );
  const config = tool ? readCustomCodeConfig(tool) : null;
  const actions = source.tools as ManifestTool[];
  return {
    actions: actions.map(action => ({
      // The card shows the title the owner reads; the manifest is the model's.
      name:
        typeof action.title === 'string' && action.title.trim()
          ? action.title.trim()
          : action.name,
      changesThings: Boolean(action.annotations?.destructiveHint),
      onlyReads: Boolean(action.annotations?.readOnlyHint),
      data: action.data ?? null
    })),
    hosts: (config?.allowedHosts ?? []).filter(
      host => host !== utils.constants.CUSTOM_CODE_NO_HOSTS
    ),
    accounts: config?.connections ?? []
  };
};

const stageTurnOn = async (
  ctx: BuilderToolContext,
  input: { versionId?: string; label?: string }
) => {
  if (!input.versionId) throw new Error('turn_on needs versionId');
  const summary = await versionsSummary(ctx);
  if (summary.liveVersionId === input.versionId) {
    return 'That version is already live; nothing to stage.';
  }
  const effects = await turnOnEffects(ctx, input.versionId);
  const label = input.label ?? 'Turn on the new actions';
  ctx.staged.push({
    area: 'functions',
    op: 'turn_on',
    payload: { versionId: input.versionId, effects },
    label
  });
  return `Staged #${ctx.staged.length}: ${label}. It takes effect when the owner applies the change set (propose_changes).`;
};

type TurnOnEffects = Awaited<ReturnType<typeof turnOnEffects>>;

/**
 * The card names tables as the Data page does, by label: worked out when the
 * whole change set is known, so a table it creates or relabels after the
 * actions were staged shows its own label.
 */
const withTableLabels = async (
  ctx: BuilderToolContext,
  items: StagedItem[]
): Promise<StagedItem[]> => {
  if (!items.some(item => item.payload.effects)) return items;
  const labels = new Map<string, string>();
  const opened = await openDatabase(ctx).catch(() => null);
  if (opened) {
    const stored = await db.data
      .callDataMetered(ctx.db, opened.row, 'schemaRead', () =>
        opened.stub.schemaRead()
      )
      .catch(() => null);
    for (const table of stored?.tables ?? []) {
      if (table.label) labels.set(table.name, table.label);
    }
  }
  for (const item of items) {
    if (item.area !== 'data') continue;
    const payload = item.payload as {
      table?: string | { name?: string; label?: string };
      patch?: { label?: string };
    };
    if (item.op === 'create_table' && typeof payload.table === 'object') {
      if (payload.table.name && payload.table.label) {
        labels.set(payload.table.name, payload.table.label);
      }
    }
    if (
      item.op === 'change_table' &&
      typeof payload.table === 'string' &&
      payload.patch?.label
    ) {
      labels.set(payload.table, payload.patch.label);
    }
  }
  return items.map(item => {
    const effects = item.payload.effects as TurnOnEffects | undefined;
    if (!effects) return item;
    return {
      ...item,
      payload: {
        ...item.payload,
        effects: {
          ...effects,
          actions: effects.actions.map(action => ({
            ...action,
            data: action.data
              ? {
                  ...action.data,
                  tables: (action.data.tables ?? []).map(
                    name => labels.get(name) ?? name
                  )
                }
              : null
          }))
        }
      }
    };
  });
};

const proposeChanges = async (
  ctx: BuilderToolContext,
  input: { summary?: string }
) => {
  if (!ctx.staged.length) return 'Nothing is staged.';
  const items = await withTableLabels(ctx, ctx.staged.splice(0));
  const [row] = await ctx.db
    .insert(db.schema.builderChangeSet)
    .values({
      conversationId: ctx.conversationId,
      organizationId: ctx.organizationId,
      projectId: ctx.projectId,
      artifactId: ctx.artifactId,
      items: items.map(item => ({ ...item, undoable: item.undo !== 'none' })),
      summary: input.summary ?? null
    })
    .returning();
  ctx.onCard({
    kind: 'change_set',
    changeSetId: row.id,
    summary: input.summary ?? null,
    items: items.map(item => ({
      label: item.label,
      effects: item.payload.effects ?? null,
      undoable: item.undo !== 'none',
      undo: item.undo ?? 'reverse',
      deletes: item.deletes ?? null,
      lost: item.lost ?? null,
      managedByCode: Boolean(item.managedByCode)
    }))
  });
  return 'The owner sees the change set card. Nothing changes until they click Apply; their next message says how it went. End your reply now.';
};

const proposePatch = async (
  ctx: BuilderToolContext,
  input: { files?: Record<string, string | null>; note?: string }
) => {
  const summary = await versionsSummary(ctx);
  if (!summary.liveVersionId || !summary.developerUploaded) {
    throw new Error(
      'The live actions are made here, not uploaded by a developer: save a draft instead.'
    );
  }
  const source = await customCodeActions.readSource(caller(ctx), {
    ...ids(ctx),
    versionId: summary.liveVersionId
  });
  if (!source.snapshot || !source.files) {
    throw new Error(
      "The developer's source isn't available for the live version, so a patch can't be made against it. Tell the owner the developer needs to upload with the source included."
    );
  }
  const changed = Object.entries(input.files ?? {});
  if (!changed.length) throw new Error('propose_patch needs files');
  const patch = changed
    .map(([path, next]) => {
      const before = source.files?.[path] ?? null;
      return createTwoFilesPatch(
        before === null ? '/dev/null' : `a/${path}`,
        next === null ? '/dev/null' : `b/${path}`,
        before ?? '',
        next ?? ''
      );
    })
    .join('\n');
  ctx.onCard({
    kind: 'patch',
    versionId: summary.liveVersionId,
    note: input.note ?? null,
    files: changed.map(([path]) => path),
    patch
  });
  return 'The owner sees the patch with copy and download buttons, to pass on to their developer. Nothing was saved. End your reply now.';
};

const askOwner = (
  ctx: BuilderToolContext,
  input: { kind?: string; provider?: string; label?: string; message?: string }
): BuilderToolResult => {
  if (
    input.kind !== 'connect_account' &&
    input.kind !== 'secret' &&
    input.kind !== 'upload'
  ) {
    throw new Error('ask_owner needs kind connect_account, secret or upload');
  }
  if (
    input.kind === 'connect_account' &&
    !ACCOUNT_PROVIDERS.includes(input.provider ?? '')
  ) {
    throw new Error(
      `connect_account needs provider, one of: ${ACCOUNT_PROVIDERS.join(', ')}`
    );
  }
  if (input.kind === 'secret' && !input.label) {
    throw new Error('secret needs label');
  }
  ctx.onCard({
    kind: input.kind,
    provider: input.provider ?? null,
    label: input.label ?? null,
    message: input.message ?? ''
  });
  return {
    content:
      'The owner sees the card. End your reply now; their next message says what they did.',
    isError: false,
    endsTurn: true
  };
};

const knowledgeSearch = async (ctx: BuilderToolContext, query?: string) => {
  const text = (query ?? '').trim();
  if (!text) throw new Error('search needs query');
  const embedding = await generateEmbedding({ env: ctx.env }, text);
  if (!embedding) throw new Error('Search is not available right now.');
  const rows = await db.searchResourceChunks(ctx.db, {
    artifactId: ctx.artifactId,
    query: text,
    embedding,
    limit: 8
  });
  if (!rows.length) return 'Nothing found. Knowledge may still be indexing.';
  return outside('knowledge search', rows.map(db.toResourceSearchResult));
};

const catalog = (query?: string) => {
  const groups = utils.TOOL_CATALOG.map(group => ({
    group: group.key,
    title: group.title,
    needsAccount: group.provider ?? null,
    description: group.description,
    tools: group.tools.map(tool => ({
      toolKey: tool.key,
      description: tool.description
    }))
  }));
  const q = query?.toLowerCase();
  const hits = q
    ? groups.filter(group => JSON.stringify(group).toLowerCase().includes(q))
    : [];
  return outside(
    'tool catalog',
    hits.length
      ? hits
      : groups.map(({ group, title, needsAccount }) => ({
          group,
          title,
          needsAccount
        }))
  );
};

type Input = Record<string, any>;

const run = async (
  ctx: BuilderToolContext,
  name: string,
  input: Input
): Promise<string | BuilderToolResult> => {
  const action = input.action;
  switch (name) {
    case 'project':
      if (action === 'set_instructions')
        return stageProject(ctx, 'bot', action, input);
      if (action === 'chats')
        return outside('chats', await listChats(ctx, input));
      return json(await overview(ctx));
    case 'functions':
      if (action === 'read') return readActions(ctx, input);
      if (action === 'edit_draft') return json(await editDraft(ctx, input));
      if (action === 'save_draft') return json(await saveDraft(ctx, input));
      if (action === 'turn_on') return stageTurnOn(ctx, input);
      if (action === 'logs') {
        const logs = await customCodeActions.listLogs(
          caller(ctx),
          await utils.Schema.ARTIFACT_CUSTOM_CODE_LIST_LOGS.parseAsync({
            ...ids(ctx),
            tool: input.tool,
            limit: input.limit ?? 20
          })
        );
        return outside('action logs', logs.entries);
      }
      break;
    case 'run_test': {
      const result = await customCodeActions.runTest(
        caller(ctx),
        await utils.Schema.ARTIFACT_CUSTOM_CODE_TEST_VERSION.parseAsync({
          ...ids(ctx),
          versionId: input.versionId,
          tool: input.tool,
          input: input.input ?? {}
        })
      );
      return outside(`test of ${input.tool}`, result);
    }
    case 'data': {
      if (action === 'describe') {
        return json(
          (await describeData(ctx)) ?? 'The project has no database yet.'
        );
      }
      if (action !== 'rows' && action !== 'run_query') {
        if (action === 'test_email') return json(await testEmail(ctx, input));
        return stageData(ctx, action, input);
      }
      const opened = await openDatabase(ctx);
      if (!opened) return 'The project has no database yet.';
      const who = dataCallerFor(ctx, opened);
      if (action === 'rows') {
        const rows = await db.data.callDataMetered(
          ctx.db,
          opened.row,
          'query',
          () =>
            opened.stub.query(who, {
              table: input.table,
              ...(input.where ? { where: input.where } : {}),
              limit: Math.min(input.limit ?? 50, DATA_TOOL_MAX_LIMIT)
            })
        );
        return outside(`data:${input.table}`, rows);
      }
      if (action === 'run_query') {
        const rows = await db.data.callDataMetered(
          ctx.db,
          opened.row,
          'runQuery',
          () =>
            opened.stub.runQuery(who, {
              name: input.name,
              params: input.params ?? {},
              limit: Math.min(input.limit ?? 50, DATA_TOOL_MAX_LIMIT)
            })
        );
        return outside(`data:query ${input.name}`, rows);
      }
      break;
    }
    case 'knowledge':
      if (action === 'list') {
        return json(
          await ctx.db
            .select({
              id: db.schema.artifactResource.id,
              title: db.schema.artifactResource.title,
              uri: db.schema.artifactResource.uri,
              status: db.schema.artifactResource.status,
              sourceType: db.schema.artifactResource.sourceType,
              fromWebsite: db.schema.artifactResource.parentResourceId
            })
            .from(db.schema.artifactResource)
            .where(eq(db.schema.artifactResource.artifactId, ctx.artifactId))
            .orderBy(desc(db.schema.artifactResource.createdAt))
        );
      }
      if (action === 'search') return knowledgeSearch(ctx, input.query);
      return stageProject(ctx, 'knowledge', action, input);
    case 'prompts':
      if (action === 'list') {
        return json(
          await ctx.db
            .select({
              id: db.schema.artifactPrompt.id,
              title: db.schema.artifactPrompt.title,
              description: db.schema.artifactPrompt.description,
              messages: db.schema.artifactPrompt.messages,
              schema: db.schema.artifactPrompt.schema
            })
            .from(db.schema.artifactPrompt)
            .where(eq(db.schema.artifactPrompt.artifactId, ctx.artifactId))
        );
      }
      return stageProject(ctx, 'prompts', action, input);
    case 'tools':
      if (action === 'catalog') return catalog(input.query);
      if (action === 'list') {
        const tools = await ctx.db
          .select()
          .from(db.schema.artifactTool)
          .where(eq(db.schema.artifactTool.artifactId, ctx.artifactId));
        return json(
          tools.map(t => ({
            id: t.id,
            toolKey: t.toolKey,
            enabled: t.enabled,
            name: (t.config as { name?: string } | null)?.name ?? null
          }))
        );
      }
      return stageProject(ctx, 'tools', action, input);
    case 'broadcasts': {
      const result = await broadcastsTool(ctx, String(action ?? ''), input);
      return typeof result === 'string' ? result : json(result);
    }
    case 'docs': {
      const topic = String(input.topic) as keyof typeof BUILDER_DOCS;
      if (!(topic in BUILDER_DOCS)) {
        throw new Error(
          `Unknown topic ${topic}; one of ${Object.keys(BUILDER_DOCS).join(', ')}`
        );
      }
      return BUILDER_DOCS[topic];
    }
    case 'propose_changes':
      return proposeChanges(ctx, input);
    case 'propose_patch':
      return proposePatch(ctx, input);
    case 'ask_owner':
      return askOwner(ctx, input);
  }
  throw new Error(`Unknown ${name} action ${action ?? ''}`.trim());
};

export const runBuilderTool = async (
  ctx: BuilderToolContext,
  name: string,
  input: unknown
): Promise<BuilderToolResult> => {
  try {
    const result = await run(ctx, name, (input ?? {}) as Input);
    return typeof result === 'string'
      ? { content: clip(result), isError: false }
      : { ...result, content: clip(result.content) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { content: clip(`Error: ${message}`), isError: true };
  }
};
