import { and, desc, eq } from 'drizzle-orm';
import { db } from '@ganju/db';
import { normaliseBroadcast } from '@ganju/utils/data';

import {
  broadcastInputOf,
  broadcastProject,
  estimateBroadcast,
  saveBroadcast,
  setBroadcastEnabled,
  testBroadcast
} from '../../utils/broadcasts';

import type { BroadcastInput } from '@ganju/utils/data';
import type { ItemHandler, StagedItem } from './items';
import type { BuilderToolContext } from './tools';

// Broadcasts the assistant reads, tests and stages. A broadcast the owner
// applies is saved with a schedule; "now" is left to the owner, since what a
// customer got can't be undone.

type Input = Record<string, unknown>;
type Row = typeof db.schema.broadcast.$inferSelect;

const source = (ctx: { env: BuilderToolContext['env'] }) => ({ env: ctx.env });

const rowOf = async (
  database: BuilderToolContext['db'],
  projectId: string,
  id: string
): Promise<Row | null> => {
  const [row] = await database
    .select()
    .from(db.schema.broadcast)
    .where(
      and(
        eq(db.schema.broadcast.id, id),
        eq(db.schema.broadcast.projectId, projectId)
      )
    )
    .limit(1);
  return row ?? null;
};

const inputOf = (value: unknown): BroadcastInput => {
  const input = normaliseBroadcast(value);
  if (input.schedule === null) {
    throw new Error(
      'A broadcast you stage needs a schedule ({ once } or { every, at }): sending one now to customers is the owner\'s button, "Send now" in Channels → Broadcasts.'
    );
  }
  return input;
};

/** list, estimate and test now; create, edit, turn and remove staged. */
export const broadcastsTool = async (
  ctx: BuilderToolContext,
  action: string,
  input: Input
): Promise<unknown> => {
  if (action === 'list') {
    const rows = await ctx.db
      .select()
      .from(db.schema.broadcast)
      .where(eq(db.schema.broadcast.projectId, ctx.projectId))
      .orderBy(desc(db.schema.broadcast.createdAt));
    return rows.map(row => ({
      id: row.id,
      ...broadcastInputOf(row),
      enabled: row.enabled,
      nextRunAt: row.nextRunAt,
      timeZone: row.timeZone
    }));
  }
  if (action === 'estimate') {
    const broadcast = normaliseBroadcast(input.broadcast);
    const project = await broadcastProject(source(ctx), ctx.db, ctx.projectId);
    return estimateBroadcast(source(ctx), ctx.db, project, {
      channelIds: broadcast.channelIds,
      audience: broadcast.audience,
      content: broadcast.content,
      template: broadcast.template ?? null
    });
  }
  if (action === 'test') {
    return testBroadcast(source(ctx), ctx.db, {
      projectId: ctx.projectId,
      userId: ctx.userId,
      broadcast: normaliseBroadcast(input.broadcast)
    });
  }

  const label = typeof input.label === 'string' ? input.label.trim() : '';
  if (!label) {
    throw new Error(
      `${action} needs label: the line the owner reads on the card`
    );
  }
  const push = (item: Omit<StagedItem, 'area' | 'label'>, note = '') => {
    ctx.staged.push({ area: 'broadcasts', label, ...item });
    return [`Staged #${ctx.staged.length}: ${label}.`, note]
      .filter(Boolean)
      .join(' ');
  };
  switch (action) {
    case 'create':
      return push(
        {
          op: 'create',
          payload: {
            broadcast: inputOf(input.broadcast),
            enabled: input.enabled !== false
          },
          undo: 'reverse'
        },
        'Undo removes it; messages it already sent stay sent.'
      );
    case 'edit': {
      const row = await rowOf(ctx.db, ctx.projectId, String(input.id ?? ''));
      if (!row) throw new Error('edit takes the id of a broadcast (list).');
      return push({
        op: 'edit',
        payload: { id: row.id, broadcast: inputOf(input.broadcast) },
        undo: 'reverse'
      });
    }
    case 'turn': {
      const row = await rowOf(ctx.db, ctx.projectId, String(input.id ?? ''));
      if (!row) throw new Error('turn takes the id of a broadcast (list).');
      if (typeof input.enabled !== 'boolean') {
        throw new Error('turn takes enabled: true or false.');
      }
      return push({
        op: 'turn',
        payload: { id: row.id, enabled: input.enabled },
        undo: 'reverse'
      });
    }
    case 'remove': {
      const row = await rowOf(ctx.db, ctx.projectId, String(input.id ?? ''));
      if (!row) throw new Error('remove takes the id of a broadcast (list).');
      return push(
        {
          op: 'remove',
          payload: { id: row.id },
          deletes: row.name,
          undo: 'reverse'
        },
        `It deletes: the owner must type "${row.name}" to apply. Undo brings the broadcast back, not its reports.`
      );
    }
  }
  throw new Error(`Unknown broadcasts action ${action}`);
};

type Before = { id: string; values?: BroadcastInput; enabled?: boolean };

const handlers: Record<string, ItemHandler> = {
  create: {
    apply: async (caller, scope, item) => {
      const row = await saveBroadcast(source(caller), caller.db, {
        projectId: scope.projectId,
        userId: scope.userId,
        broadcast: item.payload.broadcast as BroadcastInput,
        enabled: item.payload.enabled !== false
      });
      return { id: row.id };
    },
    undo: async (caller, scope, _item, before) => {
      await caller.db
        .delete(db.schema.broadcast)
        .where(
          and(
            eq(db.schema.broadcast.id, (before as Before).id),
            eq(db.schema.broadcast.projectId, scope.projectId)
          )
        );
    }
  },
  edit: {
    apply: async (caller, scope, item) => {
      const id = String(item.payload.id);
      const row = await rowOf(caller.db, scope.projectId, id);
      if (!row) throw new Error('That broadcast is gone.');
      await saveBroadcast(source(caller), caller.db, {
        projectId: scope.projectId,
        userId: scope.userId,
        broadcast: item.payload.broadcast as BroadcastInput,
        enabled: row.enabled,
        id
      });
      return { id, values: broadcastInputOf(row), enabled: row.enabled };
    },
    check: async (caller, scope, _item, before) => {
      if (!(await rowOf(caller.db, scope.projectId, (before as Before).id))) {
        throw new Error(
          'That broadcast was removed since, so there is nothing to put back.'
        );
      }
    },
    undo: async (caller, scope, _item, before) => {
      const b = before as Before;
      await saveBroadcast(source(caller), caller.db, {
        projectId: scope.projectId,
        userId: scope.userId,
        broadcast: b.values!,
        enabled: b.enabled ?? false,
        id: b.id
      });
    }
  },
  turn: {
    apply: async (caller, scope, item) => {
      const row = await rowOf(
        caller.db,
        scope.projectId,
        String(item.payload.id)
      );
      if (!row) throw new Error('That broadcast is gone.');
      await setBroadcastEnabled(caller.db, row, item.payload.enabled === true);
      return { id: row.id, enabled: row.enabled };
    },
    undo: async (caller, scope, _item, before) => {
      const b = before as Before;
      const row = await rowOf(caller.db, scope.projectId, b.id);
      if (row) await setBroadcastEnabled(caller.db, row, b.enabled === true);
    }
  },
  remove: {
    apply: async (caller, scope, item) => {
      const row = await rowOf(
        caller.db,
        scope.projectId,
        String(item.payload.id)
      );
      if (!row) throw new Error('That broadcast is already gone.');
      await caller.db
        .delete(db.schema.broadcast)
        .where(eq(db.schema.broadcast.id, row.id));
      return {
        id: row.id,
        values: broadcastInputOf(row),
        enabled: row.enabled
      };
    },
    undo: async (caller, scope, _item, before) => {
      const b = before as Before;
      // Brought back off: it was removed, so nothing should fire before the
      // owner looks at it again.
      await saveBroadcast(source(caller), caller.db, {
        projectId: scope.projectId,
        userId: scope.userId,
        broadcast: b.values!,
        enabled: false
      });
    }
  }
};

export const broadcastHandler = (op: string): ItemHandler => {
  const handler = handlers[op];
  if (!handler) throw new Error(`Unknown change broadcasts ${op}`);
  return handler;
};
