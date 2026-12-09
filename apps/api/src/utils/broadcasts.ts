import { and, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { createChannelMediaSender } from '@ganju/containers';
import { db } from '@ganju/db';
import { utils } from '@ganju/utils';
import {
  BROADCAST_BATCH,
  BROADCAST_FAILS_TO_STOP,
  BROADCAST_MAX_REPEATING,
  BROADCAST_MAX_RUNS_PER_DAY,
  DataError,
  WHATSAPP_RATE_CARD_DATE,
  broadcastDueStep,
  broadcastNextRun,
  broadcastRoute,
  broadcastTemplateParams,
  isRepeating,
  whatsappMessageRate
} from '@ganju/utils/data';

// types
import type { DbExecutor } from '@ganju/db';
import type { EnvSource } from '@ganju/utils';
import type {
  BroadcastAudience,
  BroadcastContent,
  BroadcastInput,
  BroadcastSchedule,
  BroadcastSkipReason,
  BroadcastTemplate
} from '@ganju/utils/data';
import type { Bindings } from '../types';

import { emailEach, organizationAdminEmails } from './dataTriggers';
import { Plan } from './plan';
import { whatsappCredentials } from './whatsappTemplates';

// Broadcasts: who a broadcast reaches and how, what it will cost on
// WhatsApp, and sending it. The minute's cron starts due runs; a run fills
// its recipients and queues them in batches; each batch sends through
// sendToParticipant, so the window, templates, files, opt-out and the record
// in each conversation work as for any other message.

type ApiEnvSource = EnvSource & { env: Bindings };

// What the queue carries: a run to fill and start, or a batch of its
// recipients to send.
export type BroadcastJob =
  | { kind: 'start'; runId: string }
  | { kind?: 'batch'; runId: string; recipientIds: string[] };

type BroadcastRow = typeof db.schema.broadcast.$inferSelect;

const ACTOR = 'system:broadcast';
// How many ids a table audience reads at most.
const MAX_AUDIENCE = 10_000;
const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
// How many due broadcasts one minute starts.
const TICK_LIMIT = 25;

export class BroadcastError extends Error {
  readonly status: 400 | 404 | 409 | 429;
  constructor(message: string, status: BroadcastError['status'] = 400) {
    super(message);
    this.name = 'BroadcastError';
    this.status = status;
  }
}

/** The project's artifact, organization and the time zone broadcasts use. */
export const broadcastProject = async (
  source: ApiEnvSource,
  executor: DbExecutor,
  projectId: string
) => {
  const [row] = await executor
    .select({
      artifactId: db.schema.artifact.id,
      organizationId: db.schema.project.organizationId,
      projectName: db.schema.project.name,
      creatorTimeZone: db.schema.user.timeZone
    })
    .from(db.schema.project)
    .innerJoin(
      db.schema.artifact,
      eq(db.schema.artifact.projectId, db.schema.project.id)
    )
    .leftJoin(
      db.schema.user,
      eq(db.schema.user.id, db.schema.project.createdById)
    )
    .where(eq(db.schema.project.id, projectId))
    .limit(1);
  if (!row) throw new BroadcastError('Project not found.', 404);
  const database = await db.data
    .findArtifactDatabase(executor, row.artifactId)
    .catch(() => null);
  const ready =
    database &&
    database.status === utils.constants.ARTIFACT_DATABASE_STATUS_READY &&
    source.env.PROJECT_DATABASE
      ? database
      : null;
  const stub = ready
    ? db.data.databaseStub(source.env.PROJECT_DATABASE, ready.objectName)
    : null;
  let databaseZone: string | null = null;
  if (ready && stub) {
    const schema = (await db.data
      .callDataMetered(executor, ready, 'schemaRead', () => stub.schemaRead(), {
        retryRead: true,
        ganju: true
      })
      .catch(() => null)) as { timeZone?: string | null } | null;
    databaseZone = schema?.timeZone ?? null;
  }
  return {
    ...row,
    database: ready,
    stub,
    timeZone: utils.firstTimeZone(databaseZone, row.creatorTimeZone) ?? 'UTC'
  };
};

type ProjectInfo = Awaited<ReturnType<typeof broadcastProject>>;

const dataQuery = async (
  executor: DbExecutor,
  project: ProjectInfo,
  args: Record<string, unknown>
): Promise<{ rows: Record<string, unknown>[]; nextCursor?: string }> => {
  if (!project.database || !project.stub) {
    throw new BroadcastError(
      "This project has no database, so tables can't be used.",
      409
    );
  }
  const stub = project.stub;
  return (await db.data.callDataMetered(
    executor,
    project.database,
    'query',
    () => stub.query({ actor: ACTOR }, args),
    { retryRead: true }
  )) as { rows: Record<string, unknown>[]; nextCursor?: string };
};

// The channels a broadcast goes out on, as the project has them.
const loadChannels = async (
  executor: DbExecutor,
  artifactId: string,
  channelIds: string[]
) => {
  const rows = await executor
    .select()
    .from(db.schema.channel)
    .where(
      and(
        eq(db.schema.channel.artifactId, artifactId),
        inArray(db.schema.channel.id, channelIds)
      )
    );
  if (rows.length !== channelIds.length) {
    throw new BroadcastError(
      "One of the broadcast's channels isn't in this project anymore.",
      409
    );
  }
  return rows;
};

interface Candidate {
  participantId: string | null;
  channelId: string;
  platform: string;
  externalUserId: string;
  name: string | null;
  lastUserAt: Date | null;
  optedOut: boolean;
  hasChat: boolean;
}

// Customers of the channels with their last private message, optionally
// only these participants.
const customersOf = async (
  executor: DbExecutor,
  channelIds: string[],
  participantIds?: string[]
): Promise<Candidate[]> => {
  if (channelIds.length === 0) return [];
  const p = db.schema.channelParticipant;
  const m = db.schema.channelMessage;
  const cv = db.schema.channelConversation;
  const rows = await executor
    .select({
      participantId: p.id,
      channelId: p.channelId,
      platform: db.schema.channel.platform,
      externalUserId: p.externalUserId,
      name: p.displayName,
      optedOutAt: p.marketingOptOutAt,
      lastUserAt: sql<Date | null>`max(${m.createdAt}) filter (where ${cv.scope} = ${utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE})`
    })
    .from(p)
    .innerJoin(db.schema.channel, eq(db.schema.channel.id, p.channelId))
    .leftJoin(
      m,
      and(
        eq(m.participantId, p.id),
        eq(m.role, utils.constants.ROLE_MESSAGE_USER)
      )
    )
    .leftJoin(cv, eq(cv.id, m.conversationId))
    .where(
      and(
        inArray(p.channelId, channelIds),
        ...(participantIds ? [inArray(p.id, participantIds)] : [])
      )
    )
    .groupBy(p.id, db.schema.channel.platform);
  return rows.map(row => {
    const last = row.lastUserAt ? new Date(row.lastUserAt) : null;
    return {
      participantId: row.participantId,
      channelId: row.channelId,
      platform: row.platform,
      externalUserId: row.externalUserId,
      name: row.name,
      lastUserAt: last,
      optedOut: !!row.optedOutAt,
      hasChat: !!last
    };
  });
};

/** Everyone the broadcast is for, with the ids of a table that match no customer. */
const resolveAudience = async (
  executor: DbExecutor,
  project: ProjectInfo,
  channelIds: string[],
  audience: BroadcastAudience,
  now: Date
): Promise<{ candidates: Candidate[]; unknownIds: string[] }> => {
  if (audience.kind === 'everyone') {
    const all = await customersOf(executor, channelIds);
    const since = audience.activeDays
      ? now.getTime() - audience.activeDays * 24 * 3_600_000
      : null;
    return {
      candidates: all.filter(
        c =>
          c.hasChat &&
          (since === null || (c.lastUserAt?.getTime() ?? 0) >= since)
      ),
      unknownIds: []
    };
  }
  const ids = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await dataQuery(executor, project, {
      table: audience.table,
      ...(audience.where ? { where: audience.where } : {}),
      limit: 500,
      ...(cursor ? { cursor } : {})
    });
    for (const row of page.rows) {
      const value = row[audience.idColumn];
      if (typeof value === 'string' && value) ids.add(value);
    }
    cursor = page.nextCursor;
  } while (cursor && ids.size < MAX_AUDIENCE);
  const list = [...ids].slice(0, MAX_AUDIENCE);
  const found = list.length
    ? await customersOf(executor, channelIds, list)
    : [];
  const known = new Set(found.map(c => c.participantId));
  return {
    candidates: found,
    unknownIds: list.filter(id => !known.has(id))
  };
};

interface ResolvedContent {
  text: string;
  media: { resourceId?: string; uri?: string } | null;
  // Rotating content: the row and its order value.
  rowId?: number;
  orderValue?: unknown;
  // The rows ran out and "whenDone" is stop.
  exhausted?: boolean;
}

// The run's file, still in Knowledge with a stored copy: otherwise the run
// fails before anyone is sent anything.
const assertFileExists = async (
  source: ApiEnvSource,
  executor: DbExecutor,
  artifactId: string,
  media: ResolvedContent['media']
) => {
  if (!media) return;
  const table = db.schema.artifactResource;
  const [row] = await executor
    .select({ id: table.id, fileKey: table.fileKey })
    .from(table)
    .where(
      and(
        eq(table.artifactId, artifactId),
        media.resourceId
          ? eq(table.id, media.resourceId)
          : eq(table.uri, media.uri ?? '')
      )
    )
    .limit(1);
  // The row can outlive its stored copy.
  const stored = row?.fileKey
    ? await source.env.STORAGE_BUCKET.head(row.fileKey).catch(() => null)
    : null;
  if (!stored) {
    throw new BroadcastError(
      "The broadcast's file is no longer in Knowledge. Pick another one and save the broadcast again.",
      409
    );
  }
};

/** What this run sends. A rotating broadcast reads the next row. */
const resolveContent = async (
  executor: DbExecutor,
  project: ProjectInfo,
  content: BroadcastContent,
  rotationLast: unknown
): Promise<ResolvedContent> => {
  if (content.kind === 'fixed') {
    return {
      text: content.text,
      media: content.resourceId ? { resourceId: content.resourceId } : null
    };
  }
  const next = async (after: unknown) =>
    (
      await dataQuery(executor, project, {
        table: content.table,
        ...(after !== null && after !== undefined
          ? { where: { [content.orderColumn]: { gt: after } } }
          : {}),
        sort: [content.orderColumn],
        limit: 1
      })
    ).rows[0] ?? null;
  let row = await next(rotationLast);
  if (!row && rotationLast !== null && rotationLast !== undefined) {
    if (content.whenDone === 'stop') {
      return { text: '', media: null, exhausted: true };
    }
    row = await next(null);
  }
  if (!row) {
    throw new BroadcastError(`${content.table} has no rows to send.`, 409);
  }
  const text = row[content.textColumn];
  if (typeof text !== 'string' || !text.trim()) {
    throw new BroadcastError(
      `Row ${String(row.id)} of ${content.table} has no text in ${content.textColumn}.`,
      409
    );
  }
  const file = content.resourceColumn ? row[content.resourceColumn] : null;
  const uri =
    typeof file === 'string'
      ? file
      : file && typeof file === 'object'
        ? (file as { uri?: unknown }).uri
        : null;
  return {
    text: text.trim(),
    media: typeof uri === 'string' && uri ? { uri } : null,
    rowId: Number(row.id),
    orderValue: row[content.orderColumn]
  };
};

type TemplateRow = typeof db.schema.channelWhatsappTemplate.$inferSelect;

// The broadcast's template on each WhatsApp channel, when approved there.
const templatesFor = async (
  executor: DbExecutor,
  channels: { id: string; platform: string }[],
  template: BroadcastTemplate | null
): Promise<Map<string, TemplateRow>> => {
  const out = new Map<string, TemplateRow>();
  const ids = channels
    .filter(c => c.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP)
    .map(c => c.id);
  if (!template || ids.length === 0) return out;
  const t = db.schema.channelWhatsappTemplate;
  const rows = await executor
    .select()
    .from(t)
    .where(
      and(
        inArray(t.channelId, ids),
        eq(t.name, template.name),
        eq(t.language, template.language),
        eq(t.status, utils.WHATSAPP_TEMPLATE_STATUS_APPROVED)
      )
    );
  for (const row of rows) out.set(row.channelId, row);
  return out;
};

interface Plan {
  route: 'message' | 'template' | 'skipped';
  reason?: BroadcastSkipReason;
  candidate: Candidate;
  market?: string;
  usd?: number;
}

const planRecipients = (
  candidates: Candidate[],
  unknownIds: string[],
  audience: BroadcastAudience,
  templates: Map<string, TemplateRow>,
  now: Date
): Plan[] => {
  const plans: Plan[] = candidates.map(candidate => {
    const template = templates.get(candidate.channelId) ?? null;
    const insideWindow =
      !!candidate.lastUserAt &&
      now.getTime() - candidate.lastUserAt.getTime() < WHATSAPP_WINDOW_MS;
    const routed = broadcastRoute({
      platform: candidate.platform,
      insideWindow,
      optedOut: candidate.optedOut,
      hasChat: candidate.hasChat,
      audience: audience.kind,
      template: template ? { category: template.category } : null,
      externalUserId: candidate.externalUserId
    });
    const plan: Plan = {
      route: routed.route,
      ...(routed.route === 'skipped' ? { reason: routed.reason } : {}),
      candidate
    };
    if (
      candidate.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP &&
      routed.route !== 'skipped'
    ) {
      const rate = whatsappMessageRate(
        candidate.externalUserId,
        routed.route === 'template'
          ? template?.category === 'MARKETING'
            ? 'MARKETING'
            : 'UTILITY'
          : 'service'
      );
      plan.market = rate.market;
      plan.usd = rate.usd;
    }
    return plan;
  });
  for (const id of unknownIds) {
    plans.push({
      route: 'skipped',
      reason: 'not_on_channels',
      candidate: {
        participantId: null,
        channelId: '',
        platform: '',
        externalUserId: id,
        name: null,
        lastUserAt: null,
        optedOut: false,
        hasChat: false
      }
    });
  }
  return plans;
};

// Meta's tier, by phone number: unique customers reached outside the window
// in a moving 24 hours.
const TIER_LIMITS: Record<string, number | null> = {
  TIER_250: 250,
  TIER_2K: 2000,
  TIER_1K: 1000,
  TIER_10K: 10_000,
  TIER_100K: 100_000,
  TIER_UNLIMITED: null
};

const messagingLimit = async (
  source: ApiEnvSource,
  channel: typeof db.schema.channel.$inferSelect
): Promise<{ tier: string | null; limit: number | null }> => {
  try {
    const credentials = whatsappCredentials(source, channel);
    const response = await fetch(
      `${utils.constants.WHATSAPP_API_BASE}/${utils.constants.WHATSAPP_API_VERSION}/${credentials.phoneNumberId}?fields=whatsapp_business_manager_messaging_limit`,
      { headers: { Authorization: `Bearer ${credentials.accessToken}` } }
    );
    const body = (await response.json().catch(() => ({}))) as {
      whatsapp_business_manager_messaging_limit?: string;
    };
    const tier = body.whatsapp_business_manager_messaging_limit ?? null;
    return {
      tier,
      limit: tier && tier in TIER_LIMITS ? TIER_LIMITS[tier] : null
    };
  } catch {
    return { tier: null, limit: null };
  }
};

export interface BroadcastEstimate {
  total: number;
  message: number;
  template: number;
  skipped: Partial<Record<BroadcastSkipReason, number>>;
  // Per market on WhatsApp, in USD, at Meta's list rates.
  cost: { market: string; messages: number; usd: number }[];
  usd: number;
  rateCardDate: string;
  // WhatsApp channels: Meta's tier and whether the templates fit in it.
  limits: {
    channelId: string;
    tier: string | null;
    limit: number | null;
    templates: number;
    fits: boolean;
  }[];
  // WhatsApp channels where the template isn't approved.
  templateMissing: string[];
  // WhatsApp channels whose template can't carry this content: a file with a
  // template without a file header, or a file header with nothing to put in it.
  templateMismatch: string[];
  // The file is no longer in Knowledge, or its stored copy is gone.
  fileMissing: boolean;
  content: { text: string; rowId?: number; exhausted?: boolean };
}

const summarise = (
  plans: Plan[],
  content: ResolvedContent
): Omit<
  BroadcastEstimate,
  'limits' | 'templateMissing' | 'templateMismatch' | 'fileMissing'
> => {
  const skipped: BroadcastEstimate['skipped'] = {};
  const markets = new Map<string, { messages: number; usd: number }>();
  let message = 0;
  let template = 0;
  for (const plan of plans) {
    if (plan.route === 'message') message += 1;
    else if (plan.route === 'template') template += 1;
    else if (plan.reason)
      skipped[plan.reason] = (skipped[plan.reason] ?? 0) + 1;
    if (plan.market && plan.usd !== undefined) {
      const entry = markets.get(plan.market) ?? { messages: 0, usd: 0 };
      entry.messages += 1;
      entry.usd += plan.usd;
      markets.set(plan.market, entry);
    }
  }
  const cost = [...markets.entries()]
    .map(([market, v]) => ({
      market,
      messages: v.messages,
      usd: Math.round(v.usd * 10_000) / 10_000
    }))
    .sort((a, b) => b.usd - a.usd);
  return {
    total: plans.length,
    message,
    template,
    skipped,
    cost,
    usd: Math.round(cost.reduce((sum, c) => sum + c.usd, 0) * 10_000) / 10_000,
    rateCardDate: WHATSAPP_RATE_CARD_DATE,
    content: {
      text: content.text,
      ...(content.rowId !== undefined ? { rowId: content.rowId } : {}),
      ...(content.exhausted ? { exhausted: true } : {})
    }
  };
};

/**
 * Who gets it and how, what Meta will roughly charge, and whether the
 * WhatsApp numbers' limits hold it: for a draft, or a broadcast about to run.
 */
export const estimateBroadcast = async (
  source: ApiEnvSource,
  executor: DbExecutor,
  project: ProjectInfo,
  input: {
    channelIds: string[];
    audience: BroadcastAudience;
    content: BroadcastContent;
    template: BroadcastTemplate | null;
    rotationLast?: unknown;
  },
  now = new Date()
): Promise<BroadcastEstimate> => {
  const channels = await loadChannels(
    executor,
    project.artifactId,
    input.channelIds
  );
  const [audience, content, templates] = await Promise.all([
    resolveAudience(executor, project, input.channelIds, input.audience, now),
    resolveContent(
      executor,
      project,
      input.content,
      input.rotationLast ?? null
    ),
    templatesFor(executor, channels, input.template)
  ]);
  const plans = planRecipients(
    audience.candidates,
    audience.unknownIds,
    input.audience,
    templates,
    now
  );
  const whatsapp = channels.filter(
    c => c.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP
  );
  const limits = await Promise.all(
    whatsapp.map(async channel => {
      const templatesHere = plans.filter(
        p => p.route === 'template' && p.candidate.channelId === channel.id
      ).length;
      const tier = await messagingLimit(source, channel);
      return {
        channelId: channel.id,
        ...tier,
        templates: templatesHere,
        fits: tier.limit === null || templatesHere <= tier.limit
      };
    })
  );
  return {
    ...summarise(plans, content),
    limits,
    templateMissing: input.template
      ? whatsapp.filter(c => !templates.has(c.id)).map(c => c.id)
      : [],
    fileMissing: await assertFileExists(
      source,
      executor,
      project.artifactId,
      content.media
    ).then(
      () => false,
      () => true
    ),
    templateMismatch: [...templates.entries()]
      .filter(([, row]) => {
        const header = utils.whatsappTemplateMediaHeader(row.components);
        return content.media ? !header : !!header && !row.headerResourceId;
      })
      .map(([channelId]) => channelId)
  };
};

/** Paid organizations only; and how many runs and repeats a project may have. */
export const assertMaySend = async (
  executor: DbExecutor,
  organizationId: string
) => {
  const plan = await Plan.getEffectivePlan(executor, organizationId);
  if (plan.noPlan || plan.plan === utils.constants.PLAN_FREE) {
    throw new BroadcastError(
      'Broadcasts are part of the paid plans. Start Pro in Settings → Billing & plan.',
      409
    );
  }
};

// Runs that went out, or are going out, lately. Failed ones sent nothing and
// don't count. The window is a little under a day, so a daily broadcast's
// own run from yesterday (started some seconds or minutes late) never counts
// against today's.
const RUN_WINDOW_MS = 23.5 * 3_600_000;

export const runsToday = async (
  executor: DbExecutor,
  projectId: string,
  now: Date
) => {
  const [row] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(db.schema.broadcastRun)
    .innerJoin(
      db.schema.broadcast,
      eq(db.schema.broadcast.id, db.schema.broadcastRun.broadcastId)
    )
    .where(
      and(
        eq(db.schema.broadcast.projectId, projectId),
        inArray(db.schema.broadcastRun.status, ['sending', 'done', 'canceled']),
        gte(
          db.schema.broadcastRun.createdAt,
          new Date(now.getTime() - RUN_WINDOW_MS)
        )
      )
    );
  return row?.n ?? 0;
};

const failRun = async (
  source: ApiEnvSource,
  executor: DbExecutor,
  broadcast: BroadcastRow,
  runId: string,
  reason: string,
  // false: the broadcast itself is fine (the project's daily limit), so it
  // doesn't count toward turning it off.
  countsAgainst = true
) => {
  await executor
    .update(db.schema.broadcastRun)
    .set({ status: 'failed', error: reason, finishedAt: new Date() })
    .where(eq(db.schema.broadcastRun.id, runId));
  const repeating = isRepeating(broadcast.schedule as BroadcastSchedule);
  const failedRuns = broadcast.failedRuns + (countsAgainst ? 1 : 0);
  const turnedOff =
    repeating && countsAgainst && failedRuns >= BROADCAST_FAILS_TO_STOP;
  if (countsAgainst) {
    await executor
      .update(db.schema.broadcast)
      .set({
        failedRuns,
        ...(turnedOff ? { enabled: false, nextRunAt: null } : {})
      })
      .where(eq(db.schema.broadcast.id, broadcast.id));
  }
  const [project] = await executor
    .select({
      organizationId: db.schema.project.organizationId,
      name: db.schema.project.name
    })
    .from(db.schema.project)
    .where(eq(db.schema.project.id, broadcast.projectId))
    .limit(1);
  if (!project) return;
  const to = await organizationAdminEmails(executor, project.organizationId);
  const web = utils.getEnv(source, 'NEXT_PUBLIC_WEB_URL') ?? '';
  await emailEach(source, to, {
    subject: `Ganju: the broadcast ${broadcast.name} didn't go out`,
    text: [
      `The broadcast ${broadcast.name} on the project ${project.name} didn't go out: ${reason}`,
      turnedOff
        ? `It failed ${failedRuns} times in a row, so it was turned off. Fix it and turn it on again in Channels → Broadcasts${web ? ` (${web})` : ''}.`
        : `Check it in Channels → Broadcasts${web ? ` (${web})` : ''}.`
    ].join('\n\n')
  });
};

/**
 * Opens a run and hands it to the queue, which fills its recipients and
 * sends: a request or a cron tick never does that work itself. `exclusive`
 * refuses while another run of the broadcast is sending, so a second "Send
 * now" can't send it twice.
 */
export const createRun = async (
  source: ApiEnvSource,
  executor: DbExecutor,
  broadcast: BroadcastRow,
  dueAt: Date,
  exclusive = false
): Promise<string> => {
  const table = db.schema.broadcastRun;
  const runId = await executor.transaction(async tx => {
    if (exclusive) {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`broadcast-run:${broadcast.id}`}))`
      );
      const [busy] = await tx
        .select({ id: table.id })
        .from(table)
        .where(
          and(eq(table.broadcastId, broadcast.id), eq(table.status, 'sending'))
        )
        .limit(1);
      if (busy) {
        throw new BroadcastError(
          'It is already sending. Wait for it to finish, or cancel that run.',
          409
        );
      }
    }
    const [row] = await tx
      .insert(table)
      .values({
        broadcastId: broadcast.id,
        dueAt,
        startedAt: new Date(),
        status: 'sending'
      })
      .returning({ id: table.id });
    return row.id;
  });
  try {
    await source.env.BROADCAST_QUEUE.send({
      kind: 'start',
      runId
    } satisfies BroadcastJob);
  } catch (error) {
    await failRun(
      source,
      executor,
      broadcast,
      runId,
      'It could not be started. Try again.',
      false
    ).catch(() => undefined);
    throw error;
  }
  return runId;
};

// Batches of recipients, handed to the queue 100 messages a call.
const queueBatches = async (
  source: ApiEnvSource,
  runId: string,
  ids: string[]
) => {
  const messages: { body: BroadcastJob }[] = [];
  for (let i = 0; i < ids.length; i += BROADCAST_BATCH) {
    messages.push({
      body: { runId, recipientIds: ids.slice(i, i + BROADCAST_BATCH) }
    });
  }
  for (let i = 0; i < messages.length; i += 100) {
    await source.env.BROADCAST_QUEUE.sendBatch(messages.slice(i, i + 100));
  }
};

interface RunSent {
  text?: string;
  media?: { resourceId?: string; uri?: string } | null;
  rowId?: number;
  // Rotating content: where the rotation is after this run.
  orderValue?: unknown;
}

/**
 * A run's start, from the queue: fills its recipients, moves a rotation on
 * and queues the batches. Safe to repeat: a second pass over a run that was
 * already filled only queues who is still waiting. A run that can't start
 * fails, with an email.
 */
export const startRun = async (
  source: ApiEnvSource,
  runId: string
): Promise<void> => {
  const executor = db.create(source);
  const [found] = await executor
    .select({ run: db.schema.broadcastRun, broadcast: db.schema.broadcast })
    .from(db.schema.broadcastRun)
    .innerJoin(
      db.schema.broadcast,
      eq(db.schema.broadcast.id, db.schema.broadcastRun.broadcastId)
    )
    .where(eq(db.schema.broadcastRun.id, runId))
    .limit(1);
  if (!found || found.run.status !== 'sending') return;
  const { run, broadcast } = found;
  const r = db.schema.broadcastRecipient;
  const now = new Date();

  const moveRotation = (orderValue: unknown) =>
    executor
      .update(db.schema.broadcast)
      .set({
        failedRuns: 0,
        ...(orderValue !== undefined
          ? { rotationLast: orderValue as never }
          : {})
      })
      .where(eq(db.schema.broadcast.id, broadcast.id));

  if (run.sent) {
    // Filled by an earlier pass that didn't finish queueing.
    await moveRotation((run.sent as RunSent).orderValue);
    const waiting = await executor
      .select({ id: r.id })
      .from(r)
      .where(and(eq(r.runId, run.id), eq(r.status, 'queued')));
    if (waiting.length === 0) await finishRun(executor, run.id);
    else
      await queueBatches(
        source,
        run.id,
        waiting.map(row => row.id)
      );
    return;
  }

  try {
    const project = await broadcastProject(
      source,
      executor,
      broadcast.projectId
    );
    await assertMaySend(executor, project.organizationId);
    const content = await resolveContent(
      executor,
      project,
      broadcast.content as BroadcastContent,
      broadcast.rotationLast
    );
    if (content.exhausted) {
      // The rows ran out and it was set to stop: done, no run.
      await executor
        .delete(db.schema.broadcastRun)
        .where(eq(db.schema.broadcastRun.id, run.id));
      await executor
        .update(db.schema.broadcast)
        .set({ enabled: false, nextRunAt: null, status: 'done' })
        .where(eq(db.schema.broadcast.id, broadcast.id));
      return;
    }
    await assertFileExists(source, executor, project.artifactId, content.media);
    const channelIds = broadcast.channelIds as string[];
    const channels = await loadChannels(
      executor,
      project.artifactId,
      channelIds
    );
    const paused = channels.find(
      c => c.status !== utils.constants.STATUS_ACTIVE
    );
    if (paused) {
      throw new BroadcastError(
        `The ${paused.platform} channel is paused.`,
        409
      );
    }
    const audienceInput = broadcast.audience as BroadcastAudience;
    const [audience, templates] = await Promise.all([
      resolveAudience(executor, project, channelIds, audienceInput, now),
      templatesFor(
        executor,
        channels,
        (broadcast.template as BroadcastTemplate | null) ?? null
      )
    ]);
    const plans = planRecipients(
      audience.candidates,
      audience.unknownIds,
      audienceInput,
      templates,
      now
    );
    const summary = summarise(plans, content);
    const rows = plans
      .filter(p => p.candidate.participantId || p.route === 'skipped')
      .map(plan => ({
        runId: run.id,
        participantId: plan.candidate.participantId,
        channelId: plan.candidate.channelId,
        route: plan.route,
        skipReason: plan.reason ?? null,
        // An id in the table that matched no customer: shown in the report.
        error:
          plan.reason === 'not_on_channels'
            ? plan.candidate.externalUserId.slice(0, 200)
            : null,
        status: plan.route === 'skipped' ? null : 'queued',
        market: plan.market ?? null,
        estimatedUsd: plan.usd ?? null
      }));
    // What an earlier pass left before it could mark the run filled: nothing
    // of it was queued yet.
    await executor.delete(r).where(eq(r.runId, run.id));
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 500) {
      const inserted = await executor
        .insert(r)
        .values(rows.slice(i, i + 500))
        .returning({ id: r.id, status: r.status });
      ids.push(...inserted.filter(x => x.status === 'queued').map(x => x.id));
    }
    // From here the run counts as filled: a repeat only queues.
    await executor
      .update(db.schema.broadcastRun)
      .set({
        estimate: summary,
        sent: {
          text: content.text,
          media: content.media,
          ...(content.rowId !== undefined ? { rowId: content.rowId } : {}),
          ...(content.orderValue !== undefined
            ? { orderValue: content.orderValue }
            : {})
        } satisfies RunSent
      })
      .where(eq(db.schema.broadcastRun.id, run.id));
    // Moved only once the run is sending, so a failed start sends the same
    // row next time.
    await moveRotation(content.orderValue);
    if (ids.length === 0) await finishRun(executor, run.id);
    else await queueBatches(source, run.id, ids);
  } catch (error) {
    // Ours to retry, not the broadcast's fault.
    if (!(error instanceof BroadcastError) && !(error instanceof DataError)) {
      throw error;
    }
    await failRun(source, executor, broadcast, run.id, error.message);
  }
};

/** A run the queue gave up on: it fails, and what it hadn't sent with it. */
export const abandonRun = async (
  source: ApiEnvSource,
  runId: string,
  reason: string
) => {
  const executor = db.create(source);
  const [found] = await executor
    .select({ run: db.schema.broadcastRun, broadcast: db.schema.broadcast })
    .from(db.schema.broadcastRun)
    .innerJoin(
      db.schema.broadcast,
      eq(db.schema.broadcast.id, db.schema.broadcastRun.broadcastId)
    )
    .where(eq(db.schema.broadcastRun.id, runId))
    .limit(1);
  if (!found || found.run.status !== 'sending') return;
  const r = db.schema.broadcastRecipient;
  await executor
    .update(r)
    .set({ status: 'failed', error: reason })
    .where(and(eq(r.runId, runId), inArray(r.status, ['queued', 'sending'])));
  await refreshRunCounts(executor, runId);
  await failRun(source, executor, found.broadcast, runId, reason, false);
};

/** A run's counts by route and status, computed and written in one step. */
export const refreshRunCounts = async (executor: DbExecutor, runId: string) => {
  await executor.execute(sql`
    update broadcast_run set counts = (
      select coalesce(jsonb_object_agg(k, n), '{}'::jsonb)::json
      from (
        select case
            when route = 'skipped' then 'skipped:' || coalesce(skip_reason, '')
            else route || ':' || coalesce(status, '')
          end as k,
          count(*)::int as n
        from broadcast_recipient
        where run_id = ${runId}
        group by 1
      ) t
    )
    where id = ${runId}`);
};

/** The counts of a run, and its end once no recipient is waiting. */
export const finishRun = async (executor: DbExecutor, runId: string) => {
  await refreshRunCounts(executor, runId);
  // Ends only when nobody is left, checked in the same statement.
  await executor.execute(sql`
    update broadcast_run
    set status = case when status = 'sending' then 'done' else status end,
        finished_at = coalesce(finished_at, now())
    where id = ${runId}
      and not exists (
        select 1 from broadcast_recipient
        where run_id = ${runId} and status in ('queued', 'sending')
      )`);
};

// Meta stopped the number for the day or for its quality: the rest of the
// run would fail the same way.
const STOP_CODES =
  /Meta limited this number's sending|sending rate was reached/;

const INTERRUPTED =
  'The send was interrupted; this message may or may not have arrived.';

/** A batch the queue gave up on: who it hadn't reached fails. */
export const abandonBatch = async (
  source: ApiEnvSource,
  job: { runId: string; recipientIds: string[] },
  reason: string
) => {
  const executor = db.create(source);
  const r = db.schema.broadcastRecipient;
  await executor
    .update(r)
    .set({ status: 'failed', error: reason })
    .where(
      and(
        inArray(r.id, job.recipientIds),
        inArray(r.status, ['queued', 'sending'])
      )
    );
  await finishRun(executor, job.runId);
};

/**
 * One queued batch: each recipient through sendToParticipant. A recipient is
 * taken (queued → sending) right before its send, so a canceled run, or the
 * same batch delivered twice, sends nothing more.
 */
export const sendBatch = async (
  source: ApiEnvSource,
  job: { runId: string; recipientIds: string[] },
  attempt = 1
): Promise<void> => {
  const executor = db.create(source);
  const [run] = await executor
    .select({ run: db.schema.broadcastRun, broadcast: db.schema.broadcast })
    .from(db.schema.broadcastRun)
    .innerJoin(
      db.schema.broadcast,
      eq(db.schema.broadcast.id, db.schema.broadcastRun.broadcastId)
    )
    .where(eq(db.schema.broadcastRun.id, job.runId))
    .limit(1);
  if (!run) return;
  const r = db.schema.broadcastRecipient;
  // A recipient an earlier attempt took and never finished: not sent again,
  // since it may have arrived.
  if (attempt > 1) {
    await executor
      .update(r)
      .set({ status: 'failed', error: INTERRUPTED })
      .where(and(inArray(r.id, job.recipientIds), eq(r.status, 'sending')));
  }
  if (run.run.status !== 'sending') {
    await executor
      .update(r)
      .set({ status: 'failed', error: 'The run was canceled.' })
      .where(and(inArray(r.id, job.recipientIds), eq(r.status, 'queued')));
    await finishRun(executor, run.run.id);
    return;
  }
  const project = await broadcastProject(
    source,
    executor,
    run.broadcast.projectId
  );
  const sent = (run.run.sent ?? {}) as RunSent;
  const template = (run.broadcast.template as BroadcastTemplate | null) ?? null;
  const recipients = await executor
    .select({
      recipient: r,
      name: db.schema.channelParticipant.displayName,
      optedOutAt: db.schema.channelParticipant.marketingOptOutAt
    })
    .from(r)
    .leftJoin(
      db.schema.channelParticipant,
      eq(db.schema.channelParticipant.id, r.participantId)
    )
    .where(and(inArray(r.id, job.recipientIds), eq(r.status, 'queued')));
  const mediaSender = createChannelMediaSender(source.env);
  const key = utils.getCredentialEncryptionKey(source);
  // Still queued: a cancel, or another delivery of this batch, got there
  // first otherwise.
  const stillQueued = (id: string) => and(eq(r.id, id), eq(r.status, 'queued'));
  const taken = (id: string) => and(eq(r.id, id), eq(r.status, 'sending'));
  let stopped: string | null = null;
  for (const { recipient, name, optedOutAt } of recipients) {
    if (stopped || !recipient.participantId) {
      await executor
        .update(r)
        .set({ status: 'failed', error: stopped ?? 'The customer is gone.' })
        .where(stillQueued(recipient.id));
      continue;
    }
    // Asked to stop since the run started.
    if (optedOutAt) {
      await executor
        .update(r)
        .set({ route: 'skipped', skipReason: 'opted_out', status: null })
        .where(stillQueued(recipient.id));
      continue;
    }
    const [mine] = await executor
      .update(r)
      .set({ status: 'sending' })
      .where(stillQueued(recipient.id))
      .returning({ id: r.id });
    if (!mine) continue;
    try {
      const result = await db.channels.sendToParticipant(executor, {
        artifactId: project.artifactId,
        encryptionKey: key,
        participantId: recipient.participantId,
        text: sent.text ?? null,
        template: template
          ? {
              name: template.name,
              language: template.language,
              params: broadcastTemplateParams(template.params, {
                name,
                text: sent.text ?? ''
              })
            }
          : null,
        media: sent.media ?? null,
        mediaSender,
        source: {
          kind: db.channels.CHANNEL_MESSAGE_SOURCE_BROADCAST,
          name: run.broadcast.name
        }
      });
      const messageId = await executor
        .select({ external: db.schema.channelMessage.externalMessageId })
        .from(db.schema.channelMessage)
        .where(eq(db.schema.channelMessage.id, result.messageId))
        .limit(1);
      await executor
        .update(r)
        .set({
          status: 'sent',
          route: result.sent === 'template' ? 'template' : 'message',
          externalMessageId: messageId[0]?.external ?? null
        })
        .where(taken(recipient.id));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'It could not be sent.';
      await executor
        .update(r)
        .set({ status: 'failed', error: message.slice(0, 500) })
        .where(taken(recipient.id));
      if (STOP_CODES.test(message)) stopped = message;
    }
  }
  await finishRun(executor, run.run.id);
};

// Meta's receipt for a message: delivered, read or failed. Only forward.
const STATUS_ORDER = ['queued', 'sending', 'sent', 'delivered', 'read'];

/**
 * Applies Meta's receipts to the recipients they are about, and brings the
 * counts of the runs they touched up to date.
 */
export const applyBroadcastStatuses = async (
  executor: DbExecutor,
  statuses: { id: string; status: string; error?: string | null }[]
) => {
  const r = db.schema.broadcastRecipient;
  const runIds = new Set<string>();
  for (const status of statuses) {
    if (status.status === 'failed') {
      const rows = await executor
        .update(r)
        .set({
          status: 'failed',
          error: status.error ?? 'WhatsApp did not deliver it.'
        })
        .where(eq(r.externalMessageId, status.id))
        .returning({ runId: r.runId });
      rows.forEach(row => runIds.add(row.runId));
      continue;
    }
    const at = STATUS_ORDER.indexOf(status.status);
    if (at < 0) continue;
    const rows = await executor
      .update(r)
      .set({ status: status.status })
      .where(
        and(
          eq(r.externalMessageId, status.id),
          inArray(r.status, STATUS_ORDER.slice(0, at))
        )
      )
      .returning({ runId: r.runId });
    rows.forEach(row => runIds.add(row.runId));
  }
  for (const runId of runIds) await refreshRunCounts(executor, runId);
};

/**
 * Takes a due time for a broadcast, once: the next one is written in the
 * same update that checks the old one is still there, so two minutes never
 * start the same run. Returns the due time taken, or null.
 */
const claim = async (
  executor: DbExecutor,
  broadcast: BroadcastRow,
  now: Date
): Promise<Date | null> => {
  if (!broadcast.nextRunAt) return null;
  const dueAt = broadcast.nextRunAt;
  const schedule = broadcast.schedule as BroadcastSchedule;
  const next = isRepeating(schedule)
    ? broadcastNextRun(schedule, now, broadcast.timeZone)
    : null;
  const rows = await executor
    .update(db.schema.broadcast)
    .set({
      nextRunAt: next,
      lastDueAt: dueAt,
      ...(isRepeating(schedule) ? {} : { status: 'done' })
    })
    .where(
      and(
        eq(db.schema.broadcast.id, broadcast.id),
        eq(db.schema.broadcast.enabled, true),
        eq(db.schema.broadcast.nextRunAt, dueAt)
      )
    )
    .returning({ id: db.schema.broadcast.id });
  return rows.length > 0 ? dueAt : null;
};

/** Claims one broadcast's due time and opens its run, if it is due. */
export const runDueBroadcast = async (
  source: ApiEnvSource,
  executor: DbExecutor,
  broadcast: BroadcastRow,
  now = new Date()
): Promise<string | null> => {
  const dueAt = await claim(executor, broadcast, now);
  if (!dueAt) return null;
  if (
    broadcastDueStep(broadcast.schedule as BroadcastSchedule, dueAt, now) ===
    'skip'
  ) {
    return null;
  }
  if (
    (await runsToday(executor, broadcast.projectId, now)) >=
    BROADCAST_MAX_RUNS_PER_DAY
  ) {
    const [run] = await executor
      .insert(db.schema.broadcastRun)
      .values({ broadcastId: broadcast.id, dueAt, status: 'failed' })
      .returning({ id: db.schema.broadcastRun.id });
    await failRun(
      source,
      executor,
      broadcast,
      run.id,
      `The project already sent ${BROADCAST_MAX_RUNS_PER_DAY} broadcasts in the last 24 hours.`,
      false
    );
    return run.id;
  }
  return createRun(source, executor, broadcast, dueAt);
};

// A run still "sending" this long after it opened lost its queue messages:
// the largest audience sends in well under an hour.
const STUCK_RUN_MS = 3 * 3_600_000;

const sweepStuckRuns = async (source: ApiEnvSource, now: Date) => {
  const stuck = await db
    .create(source)
    .select({ id: db.schema.broadcastRun.id })
    .from(db.schema.broadcastRun)
    .where(
      and(
        eq(db.schema.broadcastRun.status, 'sending'),
        lte(
          db.schema.broadcastRun.createdAt,
          new Date(now.getTime() - STUCK_RUN_MS)
        )
      )
    )
    .limit(10);
  for (const run of stuck) {
    await abandonRun(source, run.id, INTERRUPTED).catch(error =>
      console.error('broadcast-sweep-failed', run.id, error)
    );
  }
};

/** Every minute: the broadcasts that are due. */
export const runBroadcastTick = async (source: ApiEnvSource) => {
  const executor = db.create(source);
  const now = new Date();
  const due = await executor
    .select()
    .from(db.schema.broadcast)
    .where(
      and(
        eq(db.schema.broadcast.enabled, true),
        lte(db.schema.broadcast.nextRunAt, now)
      )
    )
    .orderBy(db.schema.broadcast.nextRunAt)
    .limit(TICK_LIMIT);
  for (const broadcast of due) {
    await runDueBroadcast(source, executor, broadcast, now).catch(error =>
      console.error('broadcast-tick-failed', broadcast.id, error)
    );
  }
  await sweepStuckRuns(source, now);
};

export const recentRuns = (executor: DbExecutor, broadcastId: string) =>
  executor
    .select()
    .from(db.schema.broadcastRun)
    .where(eq(db.schema.broadcastRun.broadcastId, broadcastId))
    .orderBy(desc(db.schema.broadcastRun.createdAt))
    .limit(20);

// Saving: shared by the dashboard and the assistant.

type BroadcastValues = typeof db.schema.broadcast.$inferInsert;

const assertChannelsOf = async (
  executor: DbExecutor,
  artifactId: string,
  channelIds: string[]
) => {
  const rows = await executor
    .select({ id: db.schema.channel.id })
    .from(db.schema.channel)
    .where(
      and(
        eq(db.schema.channel.artifactId, artifactId),
        inArray(db.schema.channel.id, channelIds)
      )
    );
  if (rows.length !== channelIds.length) {
    throw new BroadcastError("A channel isn't in this project.", 400);
  }
};

const assertRepeatingRoom = async (
  executor: DbExecutor,
  projectId: string,
  exceptId?: string
) => {
  const rows = await executor
    .select({
      id: db.schema.broadcast.id,
      schedule: db.schema.broadcast.schedule
    })
    .from(db.schema.broadcast)
    .where(
      and(
        eq(db.schema.broadcast.projectId, projectId),
        eq(db.schema.broadcast.enabled, true)
      )
    );
  const repeating = rows.filter(
    row => row.id !== exceptId && isRepeating(row.schedule as BroadcastSchedule)
  );
  if (repeating.length >= BROADCAST_MAX_REPEATING) {
    throw new BroadcastError(
      `A project has at most ${BROADCAST_MAX_REPEATING} repeating broadcasts on. Turn one off first.`,
      409
    );
  }
};

export const assertRunRoom = async (
  executor: DbExecutor,
  projectId: string
) => {
  if (
    (await runsToday(executor, projectId, new Date())) >=
    BROADCAST_MAX_RUNS_PER_DAY
  ) {
    throw new BroadcastError(
      `A project sends at most ${BROADCAST_MAX_RUNS_PER_DAY} broadcasts in 24 hours.`,
      429
    );
  }
};

/**
 * Creates a broadcast, or replaces one's settings (`id`). A "now" one is due
 * at once; the caller starts it. Rotating from other content starts over.
 */
export const saveBroadcast = async (
  source: ApiEnvSource,
  executor: DbExecutor,
  input: {
    projectId: string;
    userId: string;
    broadcast: BroadcastInput;
    enabled: boolean;
    id?: string;
  }
): Promise<BroadcastRow> => {
  const { broadcast: b, enabled, projectId } = input;
  const project = await broadcastProject(source, executor, projectId);
  await assertMaySend(executor, project.organizationId);
  await assertChannelsOf(executor, project.artifactId, b.channelIds);
  if (enabled && isRepeating(b.schedule)) {
    await assertRepeatingRoom(executor, projectId, input.id);
  }
  // A saved "now" broadcast already went out: saving it again (an edit, or
  // an undo) never sends it.
  const sendsNow = b.schedule === null && !input.id;
  if (enabled && sendsNow) await assertRunRoom(executor, projectId);
  const now = new Date();
  const nextRunAt =
    enabled && (b.schedule !== null || sendsNow)
      ? broadcastNextRun(b.schedule, now, project.timeZone)
      : null;
  if (enabled && b.schedule && 'once' in b.schedule && !nextRunAt) {
    // Its time passed. Fine when that is the time it already ran at (a
    // later edit of its name, say); otherwise it would never go out.
    const [ran] = input.id
      ? await executor
          .select({ lastDueAt: db.schema.broadcast.lastDueAt })
          .from(db.schema.broadcast)
          .where(eq(db.schema.broadcast.id, input.id))
          .limit(1)
      : [];
    if (ran?.lastDueAt?.getTime() !== new Date(b.schedule.once).getTime()) {
      throw new BroadcastError('That time has already passed.', 400);
    }
  }
  const values = {
    name: b.name,
    channelIds: b.channelIds,
    audience: b.audience,
    content: b.content,
    template: b.template ?? null,
    schedule: b.schedule,
    timeZone: project.timeZone,
    enabled,
    nextRunAt,
    status: nextRunAt || !enabled ? 'scheduled' : 'done'
  } satisfies Partial<BroadcastValues>;
  if (!input.id) {
    const [row] = await executor
      .insert(db.schema.broadcast)
      .values({ projectId, createdById: input.userId, ...values })
      .returning();
    return row;
  }
  const [before] = await executor
    .select({ content: db.schema.broadcast.content })
    .from(db.schema.broadcast)
    .where(
      and(
        eq(db.schema.broadcast.id, input.id),
        eq(db.schema.broadcast.projectId, projectId)
      )
    )
    .limit(1);
  if (!before) throw new BroadcastError('Broadcast not found.', 404);
  const sameContent =
    JSON.stringify(before.content) === JSON.stringify(b.content);
  const [row] = await executor
    .update(db.schema.broadcast)
    .set({ ...values, ...(sameContent ? {} : { rotationLast: null }) })
    .where(eq(db.schema.broadcast.id, input.id))
    .returning();
  return row;
};

/** On or off; turned back on, it counts from now. */
export const setBroadcastEnabled = async (
  executor: DbExecutor,
  row: BroadcastRow,
  enabled: boolean
): Promise<BroadcastRow> => {
  const schedule = row.schedule as BroadcastSchedule;
  if (enabled && schedule === null) {
    throw new BroadcastError(
      'It was sent once; use "Send now" to send it again.',
      409
    );
  }
  if (enabled && isRepeating(schedule)) {
    await assertRepeatingRoom(executor, row.projectId, row.id);
  }
  const nextRunAt = enabled
    ? broadcastNextRun(schedule, new Date(), row.timeZone)
    : null;
  const [updated] = await executor
    .update(db.schema.broadcast)
    .set({
      enabled,
      nextRunAt,
      ...(enabled
        ? { failedRuns: 0, status: nextRunAt ? 'scheduled' : 'done' }
        : {})
    })
    .where(eq(db.schema.broadcast.id, row.id))
    .returning();
  return updated;
};

/** A broadcast's saved settings, as a BroadcastInput. */
export const broadcastInputOf = (row: BroadcastRow): BroadcastInput => ({
  name: row.name,
  channelIds: row.channelIds as string[],
  audience: row.audience as BroadcastAudience,
  content: row.content as BroadcastContent,
  template: (row.template as BroadcastTemplate | null) ?? null,
  schedule: row.schedule as BroadcastSchedule
});

/**
 * The broadcast's message as a customer would get it, sent to the owner's
 * own chats on its channels only (the ones they linked with /link). Not a
 * run: nothing is recorded with the broadcast.
 */
export const testBroadcast = async (
  source: ApiEnvSource,
  executor: DbExecutor,
  input: { projectId: string; userId: string; broadcast: BroadcastInput }
): Promise<{
  sentTo: { channelId: string; platform: string }[];
  text: string;
}> => {
  const project = await broadcastProject(source, executor, input.projectId);
  const content = await resolveContent(
    executor,
    project,
    input.broadcast.content,
    null
  );
  const own = await executor
    .select({
      id: db.schema.channelParticipant.id,
      channelId: db.schema.channelParticipant.channelId,
      platform: db.schema.channel.platform
    })
    .from(db.schema.channelParticipant)
    .innerJoin(
      db.schema.channel,
      eq(db.schema.channel.id, db.schema.channelParticipant.channelId)
    )
    .where(
      and(
        eq(db.schema.channel.artifactId, project.artifactId),
        inArray(
          db.schema.channelParticipant.channelId,
          input.broadcast.channelIds
        ),
        // A chat they linked with /link, or their own test chat.
        or(
          eq(db.schema.channelParticipant.linkedUserId, input.userId),
          and(
            eq(
              db.schema.channel.platform,
              utils.constants.CHANNEL_PLATFORM_TEST
            ),
            eq(
              db.schema.channelParticipant.externalUserId,
              `owner:${input.userId}`
            )
          )
        )
      )
    );
  if (own.length === 0) {
    throw new BroadcastError(
      "You haven't linked a chat with this project's bots on these channels: write to the bot from your own phone and send /link.",
      409
    );
  }
  const template = input.broadcast.template ?? null;
  const mediaSender = createChannelMediaSender(source.env);
  const sentTo: { channelId: string; platform: string }[] = [];
  for (const chat of own) {
    await db.channels.sendToParticipant(executor, {
      artifactId: project.artifactId,
      encryptionKey: utils.getCredentialEncryptionKey(source),
      participantId: chat.id,
      text: content.text,
      template: template
        ? {
            name: template.name,
            language: template.language,
            params: broadcastTemplateParams(template.params, {
              name: null,
              text: content.text
            })
          }
        : null,
      media: content.media,
      mediaSender,
      source: {
        kind: db.channels.CHANNEL_MESSAGE_SOURCE_TRIGGER_TEST,
        name: input.broadcast.name
      }
    });
    sentTo.push({ channelId: chat.channelId, platform: chat.platform });
  }
  return { sentTo, text: content.text };
};
