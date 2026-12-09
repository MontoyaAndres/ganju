import { Context } from 'hono';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@ganju/db';
import {
  DataError,
  broadcastNextRun,
  normaliseBroadcast
} from '@ganju/utils/data';

import {
  BroadcastError,
  assertMaySend,
  broadcastProject,
  estimateBroadcast,
  finishRun,
  assertRunRoom,
  recentRuns,
  runDueBroadcast,
  saveBroadcast,
  setBroadcastEnabled,
  createRun
} from '../../utils/broadcasts';

import type { AppEnv } from '../../types';

// A project's broadcasts, for its owners and admins (the project routes
// already keep everyone else out).

type BroadcastRow = typeof db.schema.broadcast.$inferSelect;

const fail = (c: Context<AppEnv>, error: unknown) => {
  if (error instanceof BroadcastError) {
    return c.json({ error: error.message }, error.status);
  }
  if (error instanceof DataError) return c.json({ error: error.message }, 400);
  throw error;
};

const projectIdOf = (c: Context<AppEnv>) => c.req.param('projectId') || '';

const view = (row: BroadcastRow) => ({
  id: row.id,
  name: row.name,
  channelIds: row.channelIds,
  audience: row.audience,
  content: row.content,
  template: row.template,
  schedule: row.schedule,
  timeZone: row.timeZone,
  enabled: row.enabled,
  status: row.status,
  nextRunAt: row.nextRunAt,
  lastDueAt: row.lastDueAt,
  failedRuns: row.failedRuns,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt
});

const load = async (c: Context<AppEnv>) => {
  const [row] = await db
    .create(c)
    .select()
    .from(db.schema.broadcast)
    .where(
      and(
        eq(db.schema.broadcast.id, c.req.param('broadcastId') || ''),
        eq(db.schema.broadcast.projectId, projectIdOf(c))
      )
    )
    .limit(1);
  if (!row) throw new BroadcastError('Broadcast not found.', 404);
  return row;
};

const list = async (c: Context<AppEnv>) => {
  const executor = db.create(c);
  const rows = await executor
    .select()
    .from(db.schema.broadcast)
    .where(eq(db.schema.broadcast.projectId, projectIdOf(c)))
    .orderBy(desc(db.schema.broadcast.createdAt));
  const lastRuns = rows.length
    ? await executor
        .selectDistinctOn([db.schema.broadcastRun.broadcastId])
        .from(db.schema.broadcastRun)
        .where(
          inArray(
            db.schema.broadcastRun.broadcastId,
            rows.map(r => r.id)
          )
        )
        .orderBy(
          db.schema.broadcastRun.broadcastId,
          desc(db.schema.broadcastRun.createdAt)
        )
    : [];
  const byId = new Map(lastRuns.map(run => [run.broadcastId, run]));
  return c.json({
    broadcasts: rows.map(row => ({
      ...view(row),
      lastRun: byId.get(row.id) ?? null
    }))
  });
};

const estimate = async (c: Context<AppEnv>) => {
  try {
    const input = normaliseBroadcast(await c.req.json().catch(() => null));
    const executor = db.create(c);
    const project = await broadcastProject(c, executor, projectIdOf(c));
    const result = await estimateBroadcast(c, executor, project, {
      channelIds: input.channelIds,
      audience: input.audience,
      content: input.content,
      template: input.template ?? null
    });
    return c.json({
      estimate: result,
      timeZone: project.timeZone,
      nextRunAt:
        input.schedule === null
          ? null
          : broadcastNextRun(input.schedule, new Date(), project.timeZone)
    });
  } catch (error) {
    return fail(c, error);
  }
};

const create = async (c: Context<AppEnv>) => {
  try {
    const body = (await c.req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const row = await saveBroadcast(c, db.create(c), {
      projectId: projectIdOf(c),
      userId: c.get('user').id,
      broadcast: normaliseBroadcast(body),
      enabled: body?.enabled !== false
    });
    // A "now" one is due at once: its run opens here, and the queue sends.
    if (row.enabled && row.schedule === null) {
      await runDueBroadcast(c, db.create(c), row);
    }
    return c.json({ broadcast: view(row) }, 201);
  } catch (error) {
    return fail(c, error);
  }
};

const get = async (c: Context<AppEnv>) => {
  try {
    const row = await load(c);
    return c.json({
      broadcast: view(row),
      runs: await recentRuns(db.create(c), row.id)
    });
  } catch (error) {
    return fail(c, error);
  }
};

const update = async (c: Context<AppEnv>) => {
  try {
    const row = await load(c);
    const body = (await c.req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const input = normaliseBroadcast(body);
    if (input.schedule === null) {
      throw new BroadcastError(
        'A saved broadcast is sent now with "Send now"; give it a schedule to save it.',
        400
      );
    }
    const updated = await saveBroadcast(c, db.create(c), {
      projectId: projectIdOf(c),
      userId: c.get('user').id,
      broadcast: input,
      enabled:
        body?.enabled === undefined ? row.enabled : body.enabled === true,
      id: row.id
    });
    return c.json({ broadcast: view(updated) });
  } catch (error) {
    return fail(c, error);
  }
};

// On or off. Turned back on, it counts from now: past due times are skipped.
const setEnabled = async (c: Context<AppEnv>) => {
  try {
    const row = await load(c);
    const body = (await c.req.json().catch(() => ({}))) as {
      enabled?: unknown;
    };
    if (typeof body.enabled !== 'boolean') {
      throw new BroadcastError('"enabled" is true or false.', 400);
    }
    const updated = await setBroadcastEnabled(db.create(c), row, body.enabled);
    return c.json({ broadcast: view(updated) });
  } catch (error) {
    return fail(c, error);
  }
};

// A run right now, whatever its schedule; the schedule goes on as before.
const sendNow = async (c: Context<AppEnv>) => {
  try {
    const row = await load(c);
    const executor = db.create(c);
    const project = await broadcastProject(c, executor, projectIdOf(c));
    await assertMaySend(executor, project.organizationId);
    await assertRunRoom(executor, projectIdOf(c));
    // Refused while a run of it is still sending, so a second press doesn't
    // send it twice.
    const runId = await createRun(c, executor, row, new Date(), true);
    return c.json({ ok: true, runId }, 202);
  } catch (error) {
    return fail(c, error);
  }
};

const cancelRun = async (c: Context<AppEnv>) => {
  try {
    const row = await load(c);
    const executor = db.create(c);
    const [run] = await executor
      .update(db.schema.broadcastRun)
      .set({ status: 'canceled', finishedAt: new Date() })
      .where(
        and(
          eq(db.schema.broadcastRun.id, c.req.param('runId') || ''),
          eq(db.schema.broadcastRun.broadcastId, row.id),
          eq(db.schema.broadcastRun.status, 'sending')
        )
      )
      .returning({ id: db.schema.broadcastRun.id });
    if (!run) throw new BroadcastError('That run is not sending.', 409);
    // Batches still in the queue see the run canceled and send nothing.
    await executor
      .update(db.schema.broadcastRecipient)
      .set({ status: 'failed', error: 'The run was canceled.' })
      .where(
        and(
          eq(db.schema.broadcastRecipient.runId, run.id),
          eq(db.schema.broadcastRecipient.status, 'queued')
        )
      );
    await finishRun(executor, run.id);
    return c.json({ id: run.id, status: 'canceled' });
  } catch (error) {
    return fail(c, error);
  }
};

const recipients = async (c: Context<AppEnv>) => {
  try {
    const row = await load(c);
    const r = db.schema.broadcastRecipient;
    const p = db.schema.channelParticipant;
    const rows = await db
      .create(c)
      .select({
        id: r.id,
        participantId: r.participantId,
        channelId: r.channelId,
        name: p.displayName,
        externalUserId: p.externalUserId,
        route: r.route,
        skipReason: r.skipReason,
        status: r.status,
        error: r.error,
        market: r.market,
        estimatedUsd: r.estimatedUsd,
        updatedAt: r.updatedAt
      })
      .from(r)
      .innerJoin(db.schema.broadcastRun, eq(db.schema.broadcastRun.id, r.runId))
      .leftJoin(p, eq(p.id, r.participantId))
      .where(
        and(
          eq(r.runId, c.req.param('runId') || ''),
          eq(db.schema.broadcastRun.broadcastId, row.id)
        )
      )
      .orderBy(sql`${r.status} nulls last`, r.createdAt)
      .limit(1000);
    return c.json({ recipients: rows });
  } catch (error) {
    return fail(c, error);
  }
};

const remove = async (c: Context<AppEnv>) => {
  try {
    const row = await load(c);
    await db
      .create(c)
      .delete(db.schema.broadcast)
      .where(eq(db.schema.broadcast.id, row.id));
    return c.json({ id: row.id });
  } catch (error) {
    return fail(c, error);
  }
};

export const BroadcastController = {
  list,
  estimate,
  create,
  get,
  update,
  setEnabled,
  sendNow,
  cancelRun,
  recipients,
  remove
};
