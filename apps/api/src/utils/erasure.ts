import { and, eq, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { db } from '@ganju/db';
import { utils } from '@ganju/utils';

import type { DbExecutor } from '@ganju/db';
import type { EnvSource } from '@ganju/utils';
import type { Bindings } from '../types';

type ApiEnvSource = EnvSource & { env: Bindings };
type ErasureRow = typeof db.schema.dataErasure.$inferSelect;

const { constants } = utils;

type Scope = { projectId: string } | { organizationId: string };

/**
 * Write down, inside the transaction that deletes a project or organization
 * and before its rows cascade away, every id the hourly job will need to
 * clear what lives outside Postgres. Returns the record, to run a first pass
 * right after the commit.
 */
export const recordErasure = async (
  tx: DbExecutor,
  scope: Scope,
  organizationId: string,
  requestedBy: string
): Promise<ErasureRow> => {
  const artifacts =
    'projectId' in scope
      ? await tx
          .select({ id: db.schema.artifact.id })
          .from(db.schema.artifact)
          .where(eq(db.schema.artifact.projectId, scope.projectId))
      : await tx
          .select({ id: db.schema.artifact.id })
          .from(db.schema.artifact)
          .innerJoin(
            db.schema.project,
            eq(db.schema.project.id, db.schema.artifact.projectId)
          )
          .where(eq(db.schema.project.organizationId, scope.organizationId));
  const artifactIds = artifacts.map(row => row.id);

  const channels = artifactIds.length
    ? await tx
        .select({
          id: db.schema.channel.id,
          platform: db.schema.channel.platform
        })
        .from(db.schema.channel)
        .where(inArray(db.schema.channel.artifactId, artifactIds))
    : [];

  const conversations = await tx
    .select({ id: db.schema.builderConversation.id })
    .from(db.schema.builderConversation)
    .where(
      'projectId' in scope
        ? eq(db.schema.builderConversation.projectId, scope.projectId)
        : eq(db.schema.builderConversation.organizationId, organizationId)
    );

  const [row] = await tx
    .insert(db.schema.dataErasure)
    .values({
      scope:
        'projectId' in scope
          ? constants.DATA_ERASURE_SCOPE_PROJECT
          : constants.DATA_ERASURE_SCOPE_ORGANIZATION,
      organizationId,
      projectId: 'projectId' in scope ? scope.projectId : null,
      requestedBy,
      artifactIds,
      channelIds: channels.map(channel => channel.id),
      discordChannelIds: channels
        .filter(
          channel => channel.platform === constants.CHANNEL_PLATFORM_DISCORD
        )
        .map(channel => channel.id),
      builderConversationIds: conversations.map(conversation => conversation.id)
    })
    .returning();
  return row;
};

const deletePrefix = async (
  bucket: Bindings['STORAGE_BUCKET'],
  prefix: string
) => {
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix, cursor });
    if (listed.objects.length) {
      await bucket.delete(listed.objects.map(object => object.key));
      deleted += listed.objects.length;
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return deleted;
};

/**
 * One pass over a deletion. Everything here is safe to repeat, and it is
 * repeated hourly for the first day, then when the databases' grace period
 * ends: a queue job (a Drive sync, an index) still running at delete time
 * can write a file after the first pass, and a later one removes it.
 *
 * Done means gone from everything we run. The platform can still restore an
 * emptied database from its own history for a while after, as with backups.
 */
const processErasure = async (
  source: ApiEnvSource,
  row: ErasureRow,
  now: Date
) => {
  const { env } = source;
  const dbInstance = db.create(source);

  // The assistant's drafts live in one object per chat; a turn still
  // running at delete time can write again, so each pass forgets.
  const drafts = await Promise.allSettled(
    row.builderConversationIds.map(id =>
      env.BUILDER_CONVERSATION.get(
        env.BUILDER_CONVERSATION.idFromName(id)
      ).forget()
    )
  );
  // A Discord connection keeps itself alive until told to stop.
  const gateways = await Promise.allSettled(
    row.discordChannelIds.map(id =>
      env.DISCORD_GATEWAY.get(env.DISCORD_GATEWAY.idFromName(id)).stop()
    )
  );
  // Messages waiting in a channel's burst buffer need nothing here: its
  // flush finds no channel and drops them within minutes.
  const unreached = [...drafts, ...gateways].filter(
    result => result.status === 'rejected'
  ).length;

  // Files: uploaded and synced knowledge, functions' code, data exports
  // (including the copy kept after an abandoned database), and what
  // customers sent to the channels.
  const base = row.projectId
    ? `${row.organizationId}/projects/${row.projectId}/`
    : `${row.organizationId}/`;
  const prefixes = [
    `organizations/${base}`,
    `${constants.CUSTOM_CODE_SOURCE_KEY_PREFIX}/${row.organizationId}/${row.projectId ? `${row.projectId}/` : ''}`,
    ...row.artifactIds.map(id => `data-exports/${id}/`),
    `${constants.CHANNEL_FILE_KEY_PREFIX}/${row.organizationId}/${row.projectId ? `${row.projectId}/` : ''}`
  ];
  for (const prefix of prefixes) {
    await deletePrefix(env.STORAGE_BUCKET, prefix);
  }

  // Errors keep the request that failed, which can carry what a customer
  // wrote. Channel webhooks log without a project, so by their path too.
  await dbInstance
    .delete(db.schema.errorLog)
    .where(
      row.projectId
        ? eq(db.schema.errorLog.projectId, row.projectId)
        : eq(db.schema.errorLog.organizationId, row.organizationId)
    );
  if (row.channelIds.length) {
    // Ids are UUIDs, safe inside the pattern.
    await dbInstance
      .delete(db.schema.errorLog)
      .where(
        sql`${db.schema.errorLog.path} ~ ${`/channel/(${row.channelIds.join('|')})/`}`
      );
  }

  // Not done while a step above failed: the next pass tries again.
  if (unreached) {
    throw new Error(`${unreached} draft or connection objects not reached`);
  }

  // Databases are emptied by the purge after their grace period. Until then
  // this deletion stays open; after it, their rows go too, with the change
  // history and the bookmark that could bring the data back.
  const table = db.schema.artifactDatabase;
  const databases = await dbInstance
    .select({
      id: table.id,
      status: table.status,
      deleteAfter: table.deleteAfter
    })
    .from(table)
    .where(
      or(
        row.artifactIds.length
          ? inArray(table.objectName, row.artifactIds)
          : sql`false`,
        row.projectId
          ? sql`false`
          : eq(table.organizationId, row.organizationId)
      )
    );
  const waiting = databases.filter(
    database => database.status !== constants.ARTIFACT_DATABASE_STATUS_DELETED
  );
  // Open for a first day whatever happens, cleaned hourly, so what a sync or
  // a turn still running wrote after the delete goes too.
  const settling =
    now.getTime() - row.createdAt.getTime() <
    constants.DATA_ERASURE_MIN_OPEN_MS;
  if (waiting.length || settling) {
    const retry = now.getTime() + constants.DATA_ERASURE_RETRY_MS;
    const next = settling
      ? retry
      : Math.max(
          retry,
          ...waiting.map(database => database.deleteAfter?.getTime() ?? 0)
        );
    // A database the purge should have emptied days ago: say so on the
    // record, so the deletion isn't quietly late.
    const stuck = waiting.filter(
      database =>
        !database.deleteAfter ||
        now.getTime() - database.deleteAfter.getTime() >
          constants.DATA_ERASURE_STUCK_MS
    );
    if (stuck.length) {
      console.error(
        'data-erasure-stuck',
        row.id,
        stuck.map(database => database.id)
      );
    }
    await dbInstance
      .update(db.schema.dataErasure)
      .set({
        attempts: sql`${db.schema.dataErasure.attempts} + 1`,
        lastError: stuck.length
          ? `${stuck.length} database(s) not emptied after their grace period`
          : null,
        runAfter: new Date(next)
      })
      .where(eq(db.schema.dataErasure.id, row.id));
    return false;
  }
  if (databases.length) {
    await dbInstance.delete(table).where(
      inArray(
        table.id,
        databases.map(database => database.id)
      )
    );
  }

  await dbInstance
    .update(db.schema.dataErasure)
    .set({
      status: constants.DATA_ERASURE_STATUS_DONE,
      attempts: sql`${db.schema.dataErasure.attempts} + 1`,
      lastError: null,
      completedAt: now
    })
    .where(eq(db.schema.dataErasure.id, row.id));
  return true;
};

const failed = async (
  source: ApiEnvSource,
  row: ErasureRow,
  error: unknown
) => {
  console.error('data-erasure-failed', row.id, error);
  await db
    .create(source)
    .update(db.schema.dataErasure)
    .set({
      attempts: sql`${db.schema.dataErasure.attempts} + 1`,
      lastError: (error instanceof Error ? error.message : String(error)).slice(
        0,
        300
      ),
      runAfter: new Date(Date.now() + constants.DATA_ERASURE_RETRY_MS)
    })
    .where(eq(db.schema.dataErasure.id, row.id))
    .catch(() => undefined);
};

/** The first pass, right after the delete commits, so files go at once. */
export const startErasure = async (source: ApiEnvSource, row: ErasureRow) => {
  try {
    await processErasure(source, row, new Date());
  } catch (error) {
    await failed(source, row, error);
  }
};

/** Hourly: the deletions still open whose next pass is due. */
export const runErasures = async (
  source: ApiEnvSource,
  now: Date = new Date()
) => {
  const due = await db
    .create(source)
    .select()
    .from(db.schema.dataErasure)
    .where(
      and(
        ne(db.schema.dataErasure.status, constants.DATA_ERASURE_STATUS_DONE),
        lte(db.schema.dataErasure.runAfter, now)
      )
    )
    .limit(constants.DATA_ERASURE_BATCH);
  for (const row of due) {
    try {
      await processErasure(source, row, now);
    } catch (error) {
      await failed(source, row, error);
    }
  }
};
