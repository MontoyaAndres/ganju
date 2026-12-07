import { and, eq, sql } from 'drizzle-orm';
import { db } from '@ganju/db';
import type { DbExecutor, EffectivePlan } from '@ganju/db';
import { utils } from '@ganju/utils';

const { constants, PlanLimitError } = utils;

// The plan resolver and the storage quotas live in @ganju/db, because
// apps/tool-broker enforces the same storage rules and cannot import from here.
// They are re-exported through this module's `Plan` object unchanged, so every
// call site in apps/api still reads the same.
const {
  limitsForSubscription,
  isTrialing,
  trialCapsApply,
  hasNoPlan,
  isEntitled,
  planFromSubscription,
  getEffectivePlan,
  sumRawStorage,
  sumEmbeddedStorage,
  assertRawStorageQuota,
  assertEmbeddedStorageQuota,
  rollUsagePeriodIfDue,
  checkToolCallBudget,
  incrementToolCallUsage
} = db.plan;

export type { EffectivePlan };
export {
  getEffectivePlan,
  sumEmbeddedStorage,
  assertRawStorageQuota,
  assertEmbeddedStorageQuota,
  checkToolCallBudget,
  incrementToolCallUsage
};

// Create the subscription row that backs a new organization: no plan until a
// checkout, or Pro when the instance has no billing (self-hosted: there is
// nobody to pay). Idempotent so it's safe to call from the org-create
// transaction (and again on backfill).
//
// The period is stamped here rather than left null. An unstamped row reads as
// "this belongs to a period that has ended" on the first check, which rolls it —
// and a rollover ZEROES the counters, so usage recorded before that first check
// would be discarded. Nothing today can hit that (every counted call is behind a
// check that runs first, in the same request), but the ordering is not something
// a future caller should have to know.
export const ensureSubscription = async (
  executor: DbExecutor,
  organizationId: string,
  { billing = true }: { billing?: boolean } = {}
): Promise<void> => {
  await executor
    .insert(db.schema.subscription)
    .values({
      organizationId,
      plan: billing ? constants.PLAN_FREE : constants.PLAN_PRO,
      status: constants.SUBSCRIPTION_STATUS_ACTIVE,
      messagePeriodStart: db.plan.usagePeriodStart(null)
    })
    .onConflictDoNothing({ target: db.schema.subscription.organizationId });
};

// per-resource count quotas

const assertCountQuota = (
  limit: number | null,
  currentCount: number,
  feature: string,
  plan: string,
  noun: string
): void => {
  if (limit == null) return;
  if (currentCount >= limit) {
    throw new PlanLimitError(
      `Without Pro, an organization can have up to ${limit} ${noun}. Start Pro for unlimited ${noun}.`,
      { feature, plan, limit, used: currentCount }
    );
  }
};

// `adding` is how many tools the write turns on: one for most installs, every
// allowed remote tool for an mcp-proxy one, every kept function for a script.
// `currentCount` comes from countArtifactTools, never from `artifactToolCount`,
// which counts rows.
//
// The ceiling is the plan's limit or CHANNEL_MAX_TOOLS, whichever is lower: past
// 40 a channel drops tools and clients pick worse, on every plan. A project
// already over it (installed before it was enforced) can still turn tools off
// or allow fewer; only growth is refused.
export const assertToolQuota = (
  { plan, limits }: Pick<EffectivePlan, 'plan' | 'limits'>,
  currentCount: number,
  adding = 1
): void => {
  const planLimit = limits.maxToolsPerArtifact;
  const byPlan = planLimit != null && planLimit <= constants.CHANNEL_MAX_TOOLS;
  const limit = byPlan ? planLimit : constants.CHANNEL_MAX_TOOLS;
  if (currentCount + adding <= limit) return;

  const already =
    adding === 1
      ? ''
      : ` This turns on ${adding} tools and ${currentCount} are already on.`;
  throw new PlanLimitError(
    byPlan
      ? `Without Pro, a project can have up to ${limit} tools.${already} Turn some off or start Pro for more.`
      : `A project can have up to ${limit} tools turned on, each tool from an MCP server or a script counting as one.${already} Turn some off first.`,
    {
      feature: constants.PLAN_FEATURE_TOOL,
      plan,
      limit,
      used: currentCount
    }
  );
};

// The ceiling assertToolQuota applies, for callers that show it.
export const toolLimitFor = ({
  limits
}: Pick<EffectivePlan, 'limits'>): number =>
  Math.min(
    limits.maxToolsPerArtifact ?? constants.CHANNEL_MAX_TOOLS,
    constants.CHANNEL_MAX_TOOLS
  );

// The function names of a custom-code row's published version the assistant
// sees, or [] when nothing is published. A function with `expose: false` only
// runs from triggers, so it doesn't count toward the tools.
export const customCodeFunctions = async (
  executor: DbExecutor,
  config: unknown
): Promise<string[]> => {
  const versionId = (config as { activeVersionId?: unknown } | null)
    ?.activeVersionId;
  if (typeof versionId !== 'string') return [];
  const [version] = await executor
    .select({ tools: db.schema.artifactToolVersion.tools })
    .from(db.schema.artifactToolVersion)
    .where(eq(db.schema.artifactToolVersion.id, versionId))
    .limit(1);
  return Array.isArray(version?.tools)
    ? (version.tools as Array<{ name?: unknown; expose?: unknown }>)
        .filter(tool => tool?.expose !== false)
        .map(tool => tool?.name)
        .filter((name): name is string => typeof name === 'string')
    : [];
};

// How many tools one install puts in front of a model, reading a script's
// published functions where it has them.
export const countInstallToolsIn = async (
  executor: DbExecutor,
  install: { toolKey: string; config: unknown; metadata: unknown }
): Promise<number> =>
  utils.countInstallTools(
    install,
    install.toolKey === constants.TOOL_DEFINITION_KEY_CUSTOM_CODE
      ? await customCodeFunctions(executor, install.config)
      : undefined
  );

// How many tools the artifact's enabled installs put in front of a model,
// leaving out `excludeToolId` (the row a write is about to replace).
export const countArtifactTools = async (
  executor: DbExecutor,
  artifactId: string,
  excludeToolId?: string
): Promise<number> => {
  const rows = await executor
    .select({
      id: db.schema.artifactTool.id,
      toolKey: db.schema.artifactTool.toolKey,
      config: db.schema.artifactTool.config,
      metadata: db.schema.artifactTool.metadata
    })
    .from(db.schema.artifactTool)
    .where(
      and(
        eq(db.schema.artifactTool.artifactId, artifactId),
        eq(db.schema.artifactTool.enabled, true)
      )
    );
  let total = 0;
  for (const row of rows) {
    if (row.id === excludeToolId) continue;
    total += await countInstallToolsIn(executor, row);
  }
  // A project with a database also puts the data tools in front of a channel
  // bot: data-describe, data-query and data-write. They register first, so
  // past the limit an install would be the one dropped.
  const database = await db.data.findArtifactDatabase(executor, artifactId);
  if (database?.status === constants.ARTIFACT_DATABASE_STATUS_READY) {
    total += DATA_CHANNEL_TOOLS;
  }
  return total;
};

const DATA_CHANNEL_TOOLS = 3;

export const assertPromptQuota = (
  { plan, limits }: Pick<EffectivePlan, 'plan' | 'limits'>,
  currentCount: number
): void =>
  assertCountQuota(
    limits.maxPromptsPerArtifact,
    currentCount,
    constants.PLAN_FEATURE_PROMPT,
    plan,
    'prompts'
  );

export const assertChannelQuota = (
  { plan, limits }: Pick<EffectivePlan, 'plan' | 'limits'>,
  currentCount: number
): void =>
  assertCountQuota(
    limits.maxChannelsPerArtifact,
    currentCount,
    constants.PLAN_FEATURE_CHANNEL,
    plan,
    'channels'
  );

export const assertInviteAllowed = ({
  plan,
  limits
}: Pick<EffectivePlan, 'plan' | 'limits'>): void => {
  if (!limits.canInvite) {
    throw new PlanLimitError(
      'Inviting teammates is part of Pro. Start Pro for this organization to invite people.',
      { feature: constants.PLAN_FEATURE_INVITE, plan }
    );
  }
};

// Configuring an org's own LLM (bring-your-own-key) is a paid feature: Free orgs
// run on the shared platform model only. Throws on Free; no-op on paid plans.
export const assertCustomLlmAllowed = ({
  plan,
  limits
}: Pick<EffectivePlan, 'plan' | 'limits'>): void => {
  if (!limits.canUseCustomLlm) {
    throw new PlanLimitError(
      'Connecting your own AI model is part of Pro. Start Pro for this organization to add one.',
      { feature: constants.PLAN_FEATURE_LLM, plan }
    );
  }
};

// Writing tools as code is a paid feature, and the only one on this list where
// the reason is cost rather than packaging: a custom tool runs the customer's
// own code on infrastructure we pay for. Free's escape hatch is `http-endpoint`,
// which gives a custom name, description and input schema against the user's own
// backend and costs us one screened request.
//
// Enforced on every write path that can produce a running script — not only in
// the dashboard, which is one client of several and the easiest to bypass.
export const assertCustomCodeAllowed = ({
  plan,
  limits
}: Pick<EffectivePlan, 'plan' | 'limits'>): void => {
  if (!limits.canUseCustomCode) {
    throw new PlanLimitError(
      'Writing your own tools in code is part of Pro. Start Pro for this organization to deploy them.',
      { feature: constants.PLAN_FEATURE_CUSTOM_CODE, plan }
    );
  }
};

// Automatic sync on an interval. Syncing by hand is open to every plan; what a
// plan buys is the hourly job doing it on its own, which costs crawls, Drive
// calls and re-embedding on our side for as long as the source exists.
export const assertAutoSyncAllowed = (
  { plan, limits }: Pick<EffectivePlan, 'plan' | 'limits'>,
  interval: string
): void => {
  if (interval === constants.RESOURCE_SYNC_INTERVAL_OFF) return;
  if (!(limits.autoSyncIntervals as readonly string[]).includes(interval)) {
    throw new PlanLimitError(
      limits.autoSyncIntervals.length === 0
        ? 'Automatic sync is part of Pro. Start Pro for this organization to keep sources up to date on their own, or sync them by hand.'
        : `The ${plan} plan doesn't sync ${interval}.`,
      { feature: constants.PLAN_FEATURE_RESOURCE_SYNC, plan }
    );
  }
};

// How many http-endpoint tools one artifact may hold. Free is capped rather than
// blocked: this IS its custom tool, and the cap is what keeps the tool list —
// and therefore the per-turn token cost on our own model key — bounded.
export const assertHttpEndpointQuota = (
  { plan, limits }: Pick<EffectivePlan, 'plan' | 'limits'>,
  currentCount: number
): void => {
  const max = limits.maxHttpEndpointsPerArtifact;
  if (max !== null && currentCount >= max) {
    throw new PlanLimitError(
      `Without Pro, a server can have ${max} HTTP endpoint${max === 1 ? '' : 's'}. Start Pro to add more.`,
      { feature: constants.PLAN_FEATURE_HTTP_ENDPOINT, plan, limit: max }
    );
  }
};

// org & project quotas (need a count query)

export const assertProjectQuota = async (
  executor: DbExecutor,
  organizationId: string
): Promise<void> => {
  const { plan, limits } = await getEffectivePlan(executor, organizationId);
  if (limits.maxProjects == null) return;

  const [{ total }] = await executor
    .select({ total: sql<number>`count(*)::int` })
    .from(db.schema.project)
    .where(eq(db.schema.project.organizationId, organizationId));

  assertCountQuota(
    limits.maxProjects,
    Number(total),
    constants.PLAN_FEATURE_PROJECT,
    plan,
    'projects'
  );
};

// Free plan = exactly one organization per user. Additional orgs require the
// user to already own at least one entitled paid org. The very first org is
// always allowed (so brand-new users can sign up).
export const assertOrganizationCreation = async (
  executor: DbExecutor,
  ownerId: string
): Promise<void> => {
  const owned = await executor
    .select({
      plan: db.schema.subscription.plan,
      status: db.schema.subscription.status
    })
    .from(db.schema.organization)
    .leftJoin(
      db.schema.subscription,
      eq(db.schema.subscription.organizationId, db.schema.organization.id)
    )
    .where(eq(db.schema.organization.ownerId, ownerId));

  if (owned.length === 0) return;

  const hasPaid = owned.some(
    o =>
      o.plan != null &&
      o.plan !== constants.PLAN_FREE &&
      o.status != null &&
      isEntitled(o.status)
  );

  if (!hasPaid) {
    throw new PlanLimitError(
      'Without Pro you can have one organization. Start Pro on it to create more.',
      {
        feature: constants.PLAN_FEATURE_ORGANIZATION,
        plan: constants.PLAN_FREE,
        limit: 1,
        used: owned.length
      }
    );
  }
};

// monthly message cap (channel assistant turns)

const loadOrCreateSubscription = async (
  executor: DbExecutor,
  organizationId: string
): Promise<typeof db.schema.subscription.$inferSelect> => {
  const [existing] = await executor
    .select()
    .from(db.schema.subscription)
    .where(eq(db.schema.subscription.organizationId, organizationId))
    .limit(1);
  if (existing) return existing;

  await ensureSubscription(executor, organizationId);
  const [created] = await executor
    .select()
    .from(db.schema.subscription)
    .where(eq(db.schema.subscription.organizationId, organizationId))
    .limit(1);
  return created;
};

export type MessageCapResult = {
  allowed: boolean;
  plan: string;
  // No plan: the bot stays silent and the owner is told by email.
  noPlan: boolean;
  used: number;
  cap: number | null;
  // Assistant turns this period that ran on the SHARED platform model. Only
  // these count against the two shared thresholds below — own-key turns cost us
  // no inference, so they must not draw down an allowance that bounds our bill.
  sharedUsed: number;
  // Shared turns included in the plan. Crossing it doesn't stop anything on a
  // paid plan — it just moves those turns onto the shared overage rate. Free has
  // no overage path, so its hard total cap is the same number and trips first.
  includedSharedMessages: number;
  // The abuse backstop. Unlike the line above, this one does stop the channel.
  sharedKeyHardCap: number | null;
};

// Resolve the org's message budget for the current period, lazily resetting the
// counter when the period has rolled over. Returns whether another assistant
// turn is allowed. Paid plans (cap === null) are always allowed.
export const checkMessageCap = async (
  executor: DbExecutor,
  organizationId: string,
  now: Date = new Date()
): Promise<MessageCapResult> => {
  const sub = await loadOrCreateSubscription(executor, organizationId);
  const plan = planFromSubscription(sub);
  const limits = limitsForSubscription(sub, now);
  const cap = limits.monthlyMessageCap;

  // The period, its boundary and what a rollover zeroes are shared with
  // apps/mcp's tool-call budget — every counter on this row belongs to the same
  // period, and two definitions of when it ends would bill one month twice.
  const { messageCount: used, sharedMessageCount: sharedUsed } =
    await rollUsagePeriodIfDue(executor, sub, now);

  return {
    allowed: cap == null || used < cap,
    plan,
    noPlan: hasNoPlan(sub, now),
    used,
    cap,
    sharedUsed,
    includedSharedMessages: limits.includedSharedMessages,
    sharedKeyHardCap: limits.sharedKeyHardCap
  };
};

// Count one assistant turn against the org's monthly budget. `onSharedKey` marks
// a turn that ran on OUR model — it bumps the shared sub-counter as well as the
// total, in one statement so the two can never diverge. Best-effort: a failure
// here must never break message delivery.
export const incrementMessageUsage = async (
  executor: DbExecutor,
  organizationId: string,
  onSharedKey = false
): Promise<void> => {
  await executor
    .update(db.schema.subscription)
    .set({
      messageCount: sql`(${db.schema.subscription.messageCount}::int + 1)::int`,
      ...(onSharedKey
        ? {
            sharedMessageCount: sql`(${db.schema.subscription.sharedMessageCount}::int + 1)::int`
          }
        : {})
    })
    .where(eq(db.schema.subscription.organizationId, organizationId));
};

export type BuilderCredits = {
  plan: string;
  trialing: boolean;
  // Credits on our key this period, and what the plan includes.
  used: number;
  included: number;
  // Extra credits the organization allows past the included ones.
  cap: number;
  allowed: boolean;
  llmId: string | null;
  alerts: boolean;
};

const creditsOfMicros = (micros: number) =>
  micros / constants.BUILDER_MICROS_PER_CREDIT;

/**
 * Where the organization stands on assistant credits this period. Turns on
 * its own key are always allowed; ours stop once the included credits and the
 * cap are used.
 */
export const checkBuilderCredits = async (
  executor: DbExecutor,
  organizationId: string,
  now: Date = new Date()
): Promise<BuilderCredits> => {
  const sub = await loadOrCreateSubscription(executor, organizationId);
  const { builderCostMicros } = await rollUsagePeriodIfDue(executor, sub, now);
  const plan = planFromSubscription(sub);
  const included = limitsForSubscription(sub, now).includedBuilderCredits;
  const trialing = isTrialing(sub);
  // A trial has no extra credits: Polar bills no usage during it.
  const cap = trialCapsApply(sub)
    ? 0
    : (sub.builderCreditCap ?? constants.BUILDER_DEFAULT_CREDIT_CAP);
  const used = creditsOfMicros(builderCostMicros);
  return {
    plan,
    trialing,
    used,
    included,
    cap,
    allowed: used < included + cap,
    llmId: sub.builderLlmId,
    alerts: sub.builderAlerts
  };
};

// Add one model call's cost to the period. Best-effort, like the other
// counters: a failure here never breaks the assistant's answer.
export const incrementBuilderUsage = async (
  executor: DbExecutor,
  organizationId: string,
  costMicros: number,
  ownKey: boolean
): Promise<void> => {
  if (costMicros <= 0) return;
  const column = ownKey
    ? db.schema.subscription.builderOwnKeyCostMicros
    : db.schema.subscription.builderCostMicros;
  await executor
    .update(db.schema.subscription)
    .set({
      [ownKey ? 'builderOwnKeyCostMicros' : 'builderCostMicros']:
        sql`(${column}::bigint + ${Math.round(costMicros)})::bigint`
    })
    .where(eq(db.schema.subscription.organizationId, organizationId));
};

/**
 * Count the voice notes a turn transcribed (a model was called for them),
 * their seconds of audio where known, and those on our key. Tracking only:
 * nothing is billed by these. Best-effort, like the other counters' callers.
 */
export const incrementVoiceNoteUsage = async (
  executor: DbExecutor,
  organizationId: string,
  messages: Array<{ metadata?: Record<string, unknown> | null }>
): Promise<void> => {
  let count = 0;
  let seconds = 0;
  let platform = 0;
  for (const message of messages) {
    const note = message.metadata?.[utils.VOICE_NOTE_METADATA_KEY] as
      | { model?: unknown; durationSeconds?: unknown; paidBy?: unknown }
      | undefined;
    if (!note || typeof note.model !== 'string') continue;
    count++;
    if (typeof note.durationSeconds === 'number') {
      seconds += note.durationSeconds;
    }
    if (note.paidBy === 'platform') platform++;
  }
  if (count === 0) return;
  await executor
    .update(db.schema.subscription)
    .set({
      voiceNoteCount: sql`(${db.schema.subscription.voiceNoteCount}::int + ${count})::int`,
      voiceNoteSeconds: sql`(${db.schema.subscription.voiceNoteSeconds}::int + ${Math.round(seconds)})::int`,
      voiceNotePlatformCount: sql`(${db.schema.subscription.voiceNotePlatformCount}::int + ${platform})::int`
    })
    .where(eq(db.schema.subscription.organizationId, organizationId));
};

/**
 * Count the files customers sent that a turn read with a model, and those on
 * our key. Tracking only, like voice notes: the turn a file feeds is billed.
 * Plain-text files, read without a model, aren't counted.
 */
export const incrementChannelFileUsage = async (
  executor: DbExecutor,
  organizationId: string,
  messages: Array<{ metadata?: Record<string, unknown> | null }>
): Promise<void> => {
  let count = 0;
  let platform = 0;
  for (const message of messages) {
    const file = utils.readChannelFileRecord(message.metadata);
    if (!file || typeof file.model !== 'string') continue;
    count++;
    if (file.paidBy === 'platform') platform++;
  }
  if (count === 0) return;
  await executor
    .update(db.schema.subscription)
    .set({
      fileCount: sql`(${db.schema.subscription.fileCount}::int + ${count})::int`,
      filePlatformCount: sql`(${db.schema.subscription.filePlatformCount}::int + ${platform})::int`
    })
    .where(eq(db.schema.subscription.organizationId, organizationId));
};

/**
 * Refuse a custom-tool run once the organization is at its monthly ceiling.
 *
 * The MCP worker answers this case with a tool error, because a client that
 * asked for a tool deserves a result rather than a protocol failure. This is the
 * dashboard's and the CLI's version of the same gate, where a 402 with the
 * feature on it is what the caller can act on.
 */
export const assertToolCallBudget = async (
  executor: DbExecutor,
  organizationId: string
): Promise<void> => {
  const budget = await checkToolCallBudget(executor, organizationId);
  if (budget.allowed) return;

  throw new PlanLimitError(
    budget.hardCap === 0
      ? "This organization has no plan, so its tools don't run. Start Pro in Settings → Billing & plan."
      : `This organization has reached its monthly limit of ${budget.hardCap?.toLocaleString('en-US')} custom tool calls, so a test run is not allowed right now.`,
    {
      feature: constants.PLAN_FEATURE_TOOL_CALL,
      plan: budget.plan,
      limit: budget.hardCap ?? undefined,
      used: budget.used
    }
  );
};

// usage summary (for the billing/status endpoint + dashboard)

export type OrganizationUsage = {
  projectCount: number;
  rawBytes: number;
  embeddedBytes: number;
  messagesUsed: number;
  messageCap: number | null;
  // Shared-model consumption, surfaced so the billing dashboard can tell the
  // owner they're into the shared overage rate and offer the cheaper path
  // (connect your own key) — the runner can't, since its reply is read by
  // whoever is chatting with the bot rather than by the owner.
  sharedMessagesUsed: number;
  includedSharedMessages: number;
  // Custom-tool invocations this period, and what the plan includes. The only
  // usage row on the dashboard that measures compute rather than storage or
  // inference, and the only one a customer can grow by writing a loop.
  toolCallsUsed: number;
  includedToolCalls: number;
  // Voice notes transcribed this period: tracked, not billed.
  voiceNotes: { count: number; seconds: number; onPlatformKey: number };
  // Files customers sent that a model read this period: tracked, not billed.
  files: { count: number; onPlatformKey: number };
  builder: BuilderCredits;
  // Project databases this period: tracked, not billed yet. Storage is their
  // size as last read; trigger runs count every run of every kind.
  data: {
    storageBytes: number;
    rowsRead: number;
    rowsWritten: number;
    requests: number;
    peakMb: number;
    triggerRuns: number;
  };
};

export const getOrganizationUsage = async (
  executor: DbExecutor,
  organizationId: string
): Promise<OrganizationUsage> => {
  const [
    [{ projectCount }],
    rawBytes,
    embeddedBytes,
    cap,
    toolCalls,
    [voice],
    [dataStorage]
  ] = await Promise.all([
    executor
      .select({ projectCount: sql<number>`count(*)::int` })
      .from(db.schema.project)
      .where(eq(db.schema.project.organizationId, organizationId)),
    sumRawStorage(executor, organizationId),
    sumEmbeddedStorage(executor, organizationId),
    checkMessageCap(executor, organizationId),
    checkToolCallBudget(executor, organizationId),
    executor
      .select({
        count: db.schema.subscription.voiceNoteCount,
        seconds: db.schema.subscription.voiceNoteSeconds,
        onPlatformKey: db.schema.subscription.voiceNotePlatformCount,
        fileCount: db.schema.subscription.fileCount,
        filePlatformCount: db.schema.subscription.filePlatformCount,
        dataRowsRead: db.schema.subscription.dataRowsReadCount,
        dataRowsWritten: db.schema.subscription.dataRowsWrittenCount,
        dataRequests: db.schema.subscription.dataRequestCount,
        dataPeakMb: db.schema.subscription.peakDataMb,
        dataTriggerRuns: db.schema.subscription.dataTriggerRunCount
      })
      .from(db.schema.subscription)
      .where(eq(db.schema.subscription.organizationId, organizationId))
      .limit(1),
    executor
      .select({
        bytes: sql<number>`coalesce(sum(${db.schema.artifactDatabase.sizeBytes}), 0)::bigint`
      })
      .from(db.schema.artifactDatabase)
      .where(
        and(
          eq(db.schema.artifactDatabase.organizationId, organizationId),
          eq(
            db.schema.artifactDatabase.status,
            constants.ARTIFACT_DATABASE_STATUS_READY
          )
        )
      )
  ]);
  // After the checks above, which roll the period if it is due.
  const builder = await checkBuilderCredits(executor, organizationId);

  return {
    projectCount: Number(projectCount) || 0,
    rawBytes,
    embeddedBytes,
    messagesUsed: cap.used,
    messageCap: cap.cap,
    sharedMessagesUsed: cap.sharedUsed,
    includedSharedMessages: cap.includedSharedMessages,
    toolCallsUsed: toolCalls.used,
    includedToolCalls: toolCalls.included,
    voiceNotes: {
      count: voice?.count ?? 0,
      seconds: voice?.seconds ?? 0,
      onPlatformKey: voice?.onPlatformKey ?? 0
    },
    files: {
      count: voice?.fileCount ?? 0,
      onPlatformKey: voice?.filePlatformCount ?? 0
    },
    builder,
    data: {
      storageBytes: Number(dataStorage?.bytes ?? 0),
      rowsRead: Number(voice?.dataRowsRead ?? 0),
      rowsWritten: Number(voice?.dataRowsWritten ?? 0),
      requests: Number(voice?.dataRequests ?? 0),
      peakMb: Number(voice?.dataPeakMb ?? 0),
      triggerRuns: Number(voice?.dataTriggerRuns ?? 0)
    }
  };
};

export const Plan = {
  getEffectivePlan,
  ensureSubscription,
  assertToolQuota,
  toolLimitFor,
  countInstallToolsIn,
  countArtifactTools,
  assertPromptQuota,
  assertChannelQuota,
  assertInviteAllowed,
  assertCustomLlmAllowed,
  assertCustomCodeAllowed,
  assertAutoSyncAllowed,
  assertHttpEndpointQuota,
  assertProjectQuota,
  assertOrganizationCreation,
  assertRawStorageQuota,
  assertEmbeddedStorageQuota,
  checkMessageCap,
  incrementMessageUsage,
  incrementVoiceNoteUsage,
  incrementChannelFileUsage,
  checkBuilderCredits,
  incrementBuilderUsage,
  checkToolCallBudget,
  assertToolCallBudget,
  incrementToolCallUsage,
  getOrganizationUsage
};
