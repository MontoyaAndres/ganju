import { Context } from 'hono';
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { utils } from '@ganju/utils';
import { db } from '@ganju/db';
import { v7 as uuid } from 'uuid';

import {
  Plan,
  artifactIdsOf,
  markDatabasesDeleting,
  recordErasure,
  startErasure,
  notifyDatabasesDeleted
} from '../../utils';
import { setBotInstructions } from './botInstructions';

// types
import { AppEnv } from '../../types';

const create = async (c: Context<AppEnv>) => {
  const body = await c.req.json();
  const currentValues = await utils.Schema.PROJECT_CREATE.parseAsync({
    ...body,
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });

  const dbInstance = db.create(c);

  const result = await dbInstance.transaction(async tx => {
    // Free plan = one project per org (throws PlanLimitError → 402 otherwise).
    await Plan.assertProjectQuota(tx, currentValues.organizationId);

    const [project] = await tx
      .insert(db.schema.project)
      .values({
        name: currentValues.name,
        description: currentValues.description || null,
        createdById: currentValues.userId,
        projectUserCount: 1,
        organizationId: currentValues.organizationId
      })
      .returning();

    await tx
      .insert(db.schema.projectUser)
      .values({ userId: currentValues.userId, projectId: project.id });

    await tx
      .update(db.schema.organization)
      .set({
        projectCount: sql`(${db.schema.organization.projectCount}::int + 1)::int`
      })
      .where(eq(db.schema.organization.id, currentValues.organizationId));

    const artifactId = uuid();

    await tx.insert(db.schema.artifact).values({
      id: artifactId,
      slug: utils.generateRandomSlug(),
      artifactPromptCount: 0,
      artifactResourceCount: 0,
      projectId: project.id
    });

    const defaultTools = utils.constants.RESOURCE_TOOL_KEYS;

    await tx.insert(db.schema.artifactTool).values(
      defaultTools.map(toolKey => ({
        toolKey,
        artifactId
      }))
    );
    await tx
      .update(db.schema.artifact)
      .set({
        artifactToolCount: sql`(${db.schema.artifact.artifactToolCount}::int + ${defaultTools.length})::int`
      })
      .where(eq(db.schema.artifact.id, artifactId));

    return project;
  });

  return c.json(result);
};

const update = async (c: Context<AppEnv>) => {
  const body = await c.req.json();
  const currentValues = await utils.Schema.PROJECT_UPDATE.parseAsync({
    ...body,
    id: c.req.param('projectId'),
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });

  const dbInstance = db.create(c);

  const result = await dbInstance
    .update(db.schema.project)
    .set({
      name: currentValues.name,
      // Left out keeps the description, so a rename alone doesn't clear it.
      ...(currentValues.description !== undefined
        ? { description: currentValues.description || null }
        : {})
    })
    .where(
      and(
        eq(db.schema.project.id, currentValues.id),
        eq(db.schema.project.organizationId, currentValues.organizationId)
      )
    )
    .returning();

  return c.json(result);
};

const updateBotInstructions = async (c: Context<AppEnv>) => {
  const body = await c.req.json();
  const currentValues = await utils.Schema.PROJECT_BOT_INSTRUCTIONS.parseAsync({
    ...body,
    id: c.req.param('projectId'),
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });
  await setBotInstructions(
    db.create(c),
    {
      projectId: currentValues.id,
      organizationId: currentValues.organizationId
    },
    currentValues.botInstructions
  );
  return c.json({ botInstructions: currentValues.botInstructions || null });
};

const get = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.PROJECT_GET.parseAsync({
    id: c.req.param('projectId'),
    organizationId: c.req.param('organizationId'),
    userId: c.get('user').id
  });

  const dbInstance = db.create(c);

  const result = await dbInstance
    .select()
    .from(db.schema.project)
    .where(
      and(
        eq(db.schema.project.id, currentValues.id),
        eq(db.schema.project.organizationId, currentValues.organizationId)
      )
    );

  return c.json(result);
};

const getOverview = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.PROJECT_GET.parseAsync({
    id: c.req.param('projectId'),
    organizationId: c.req.param('organizationId'),
    userId: c.get('user').id
  });

  const dbInstance = db.create(c);

  // Project + its artifact in one shot. Counts and usage are denormalized on the
  // artifact row so the home cards read straight from here; raw storage is the
  // one exception — it's summed live from the resource rows (see below).
  const [base] = await dbInstance
    .select({
      projectId: db.schema.project.id,
      projectName: db.schema.project.name,
      projectDescription: db.schema.project.description,
      artifactId: db.schema.artifact.id,
      slug: db.schema.artifact.slug,
      resourceCount: db.schema.artifact.artifactResourceCount,
      // Summed live from the resource rows — the denormalized
      // artifactResourceTotalSize column is never maintained (always 0).
      resourceTotalSize: sql<number>`coalesce((select sum(${db.schema.artifactResource.size}) from ${db.schema.artifactResource} where ${db.schema.artifactResource.artifactId} = ${db.schema.artifact.id}), 0)::bigint`,
      resourceUsageCount: db.schema.artifact.artifactResourceUsageCount,
      toolCount: db.schema.artifact.artifactToolCount,
      toolUsageCount: db.schema.artifact.artifactToolUsageCount,
      promptCount: db.schema.artifact.artifactPromptCount,
      promptUsageCount: db.schema.artifact.artifactPromptUsageCount,
      channelCount: db.schema.artifact.channelCount
    })
    .from(db.schema.project)
    .innerJoin(
      db.schema.artifact,
      eq(db.schema.artifact.projectId, db.schema.project.id)
    )
    .where(
      and(
        eq(db.schema.project.id, currentValues.id),
        eq(db.schema.project.organizationId, currentValues.organizationId)
      )
    )
    .limit(1);

  if (!base) {
    throw new Error('Project not found');
  }

  // Activity is a genuine time-series (interactions per day), so unlike the
  // cards it has nothing to denormalize — it must aggregate over the raw rows.
  // Window is selectable (7/30/90 days), bucketed per day in the DB's timezone.
  const requestedDays = Number(c.req.query('days'));
  const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 7;
  const since = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000);
  since.setHours(0, 0, 0, 0);

  const channelDay = sql<string>`to_char(date_trunc('day', ${db.schema.channelMessage.createdAt}), 'YYYY-MM-DD')`;
  const mcpDay = sql<string>`to_char(date_trunc('day', ${db.schema.mcpRequest.createdAt}), 'YYYY-MM-DD')`;

  const monthAgo = new Date(
    Date.now() - 30 * 24 * 60 * 60 * 1000
  ).toISOString();
  const [channels, channelActivity, mcpActivity, recentActivity, [data]] =
    await Promise.all([
      dbInstance
        .select({
          id: db.schema.channel.id,
          platform: db.schema.channel.platform,
          status: db.schema.channel.status
        })
        .from(db.schema.channel)
        .where(
          and(
            eq(db.schema.channel.artifactId, base.artifactId),
            ne(
              db.schema.channel.platform,
              utils.constants.CHANNEL_PLATFORM_TEST
            )
          )
        ),

      // One line per channel platform: count the messages exchanged per day —
      // both the user's turns and the assistant's replies (tool/system rows are
      // internal plumbing and excluded).
      dbInstance
        .select({
          platform: db.schema.channel.platform,
          date: channelDay,
          total: sql<number>`count(*)::int`
        })
        .from(db.schema.channelMessage)
        .innerJoin(
          db.schema.channelConversation,
          eq(
            db.schema.channelConversation.id,
            db.schema.channelMessage.conversationId
          )
        )
        .innerJoin(
          db.schema.channel,
          eq(db.schema.channel.id, db.schema.channelConversation.channelId)
        )
        .where(
          and(
            eq(db.schema.channel.artifactId, base.artifactId),
            ne(
              db.schema.channel.platform,
              utils.constants.CHANNEL_PLATFORM_TEST
            ),
            inArray(db.schema.channelMessage.role, [
              utils.constants.ROLE_MESSAGE_USER,
              utils.constants.ROLE_MESSAGE_ASSISTANT
            ]),
            gte(db.schema.channelMessage.createdAt, since)
          )
        )
        .groupBy(db.schema.channel.platform, channelDay),

      // One line per MCP client: count the meaningful calls (tool/prompt/resource)
      // per client per day, ignoring protocol noise like initialize/ping/list.
      dbInstance
        .select({
          client: db.schema.mcpSession.clientName,
          date: mcpDay,
          total: sql<number>`count(*)::int`
        })
        .from(db.schema.mcpRequest)
        .innerJoin(
          db.schema.mcpSession,
          eq(db.schema.mcpSession.id, db.schema.mcpRequest.sessionId)
        )
        .where(
          and(
            eq(db.schema.mcpSession.artifactId, base.artifactId),
            gte(db.schema.mcpRequest.createdAt, since),
            inArray(db.schema.mcpRequest.method, [
              utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
              utils.constants.MCP_REQUEST_METHOD_PROMPTS_GET,
              utils.constants.MCP_REQUEST_METHOD_RESOURCES_READ
            ])
          )
        )
        .groupBy(db.schema.mcpSession.clientName, mcpDay),

      // The "who ran what, when" feed — the most recent executions across MCP
      // clients and channel bots, with the registered user's name when known.
      dbInstance
        .select({
          id: db.schema.artifactExecution.id,
          kind: db.schema.artifactExecution.kind,
          name: db.schema.artifactExecution.name,
          source: db.schema.artifactExecution.source,
          userName: db.schema.user.name,
          externalActorName: db.schema.artifactExecution.externalActorName,
          createdAt: db.schema.artifactExecution.createdAt
        })
        .from(db.schema.artifactExecution)
        .leftJoin(
          db.schema.user,
          eq(db.schema.user.id, db.schema.artifactExecution.userId)
        )
        .where(eq(db.schema.artifactExecution.artifactId, base.artifactId))
        .orderBy(desc(db.schema.artifactExecution.createdAt))
        .limit(8),

      // The size last measured and the 30 days of queries the database
      // reported: the card never wakes or bills the database.
      dbInstance
        .select({
          status: db.schema.artifactDatabase.status,
          sizeBytes: db.schema.artifactDatabase.sizeBytes,
          queries: sql<number>`coalesce((select sum(${db.schema.artifactDatabaseQueryStat.queries} + ${db.schema.artifactDatabaseQueryStat.writes}) from ${db.schema.artifactDatabaseQueryStat} where ${db.schema.artifactDatabaseQueryStat.databaseId} = "artifact_database"."id" and ${db.schema.artifactDatabaseQueryStat.columnName} = '' and ${db.schema.artifactDatabaseQueryStat.day} >= ${monthAgo}::timestamp), 0)::int`
        })
        .from(db.schema.artifactDatabase)
        .where(eq(db.schema.artifactDatabase.artifactId, base.artifactId))
        .limit(1)
    ]);

  return c.json({
    project: {
      id: base.projectId,
      name: base.projectName,
      description: base.projectDescription
    },
    artifact: { id: base.artifactId, slug: base.slug },
    stats: {
      resources: {
        count: base.resourceCount,
        totalSize: base.resourceTotalSize,
        usage: base.resourceUsageCount
      },
      tools: { count: base.toolCount, usage: base.toolUsageCount },
      prompts: { count: base.promptCount, usage: base.promptUsageCount },
      data: {
        exists:
          !!data &&
          data.status === utils.constants.ARTIFACT_DATABASE_STATUS_READY,
        sizeBytes: data?.sizeBytes ?? 0,
        queries: data?.queries ?? 0
      },
      channels: { count: base.channelCount }
    },
    channels,
    activity: {
      since: since.toISOString(),
      days,
      channel: channelActivity,
      mcp: mcpActivity
    },
    recentActivity
  });
};

const remove = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.PROJECT_GET.parseAsync({
    id: c.req.param('projectId'),
    organizationId: c.req.param('organizationId'),
    userId: c.get('user').id
  });

  const dbInstance = db.create(c);
  const actor = `user:${currentValues.userId}`;

  const { marked: deleting, erasure } = await dbInstance.transaction(
    async tx => {
      // Before the project's rows go: its databases' objects live outside
      // Postgres and must be emptied by the hourly purge, not forgotten.
      const marked = await markDatabasesDeleting(
        tx,
        await artifactIdsOf(tx, { projectId: currentValues.id }),
        actor
      );
      // And everything else outside Postgres: files, the assistant's drafts,
      // error logs. Recorded now, while the ids can still be read.
      const erasure = await recordErasure(
        tx,
        { projectId: currentValues.id },
        currentValues.organizationId,
        actor
      );

      const removed = await tx
        .delete(db.schema.project)
        .where(
          and(
            eq(db.schema.project.id, currentValues.id),
            eq(db.schema.project.organizationId, currentValues.organizationId)
          )
        )
        .returning({ id: db.schema.project.id });
      if (!removed.length) throw new Error('Project not found');

      await tx
        .update(db.schema.organization)
        .set({
          projectCount: sql`(${db.schema.organization.projectCount}::int - 1)::int`
        })
        .where(eq(db.schema.organization.id, currentValues.organizationId));

      return { marked, erasure };
    }
  );

  if (deleting.length) {
    c.executionCtx.waitUntil(notifyDatabasesDeleted(c, deleting, actor));
  }
  c.executionCtx.waitUntil(startErasure(c, erasure));

  return c.json(currentValues);
};

export const ProjectController = {
  create,
  update,
  updateBotInstructions,
  get,
  getOverview,
  remove
};
