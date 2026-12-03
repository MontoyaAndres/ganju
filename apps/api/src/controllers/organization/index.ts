import { Context } from 'hono';
import { eq, and, desc, inArray, sql } from 'drizzle-orm';
import { utils } from '@ganju/utils';
import { db } from '@ganju/db';
import { v7 as uuid } from 'uuid';

import {
  Plan,
  createPolar,
  artifactIdsOf,
  markDatabasesDeleting,
  recordErasure,
  startErasure,
  notifyDatabasesDeleted
} from '../../utils';
import { refreshMcpProxyAnnotations } from '../artifact';

// types
import { AppEnv } from '../../types';

const create = async (c: Context<AppEnv>) => {
  const body = await c.req.json();
  const currentValues = await utils.Schema.ORGANIZATION_CREATE.parseAsync({
    ...body,
    userId: c.get('user').id
  });

  const dbInstance = db.create(c);

  const result = await dbInstance.transaction(async tx => {
    // Free plan = one organization per user; additional orgs require an
    // existing paid org (throws PlanLimitError → 402 otherwise).
    await Plan.assertOrganizationCreation(tx, currentValues.userId);

    const [org] = await tx
      .insert(db.schema.organization)
      .values({
        name: currentValues.name,
        ownerId: currentValues.userId,
        organizationUserCount: 1,
        projectCount: 1
      })
      .returning();

    // The row backs all later quota checks and the checkout.
    await Plan.ensureSubscription(tx, org.id, { billing: !!createPolar(c) });

    await tx
      .insert(db.schema.organizationUser)
      .values({ userId: currentValues.userId, organizationId: org.id });

    const [project] = await tx
      .insert(db.schema.project)
      .values({
        name: currentValues.projectName,
        description: currentValues.projectDescription || null,
        createdById: currentValues.userId,
        projectUserCount: 1,
        organizationId: org.id
      })
      .returning();

    await tx
      .insert(db.schema.projectUser)
      .values({ userId: currentValues.userId, projectId: project.id });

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

    return { organization: org, project };
  });

  // Once Free is retired, the app offers checkout right after creating an
  // organization; `available` says whether it would start with a trial.
  const [creator] = await dbInstance
    .select({ trialStartedAt: db.schema.user.trialStartedAt })
    .from(db.schema.user)
    .where(eq(db.schema.user.id, currentValues.userId))
    .limit(1);
  const offer = !!createPolar(c) && utils.constants.FREE_PLAN_LOCK_DATE != null;

  return c.json({
    ...result,
    trial: {
      offer,
      available: !creator?.trialStartedAt,
      days: utils.constants.TRIAL_DAYS
    }
  });
};

const update = async (c: Context<AppEnv>) => {
  const body = await c.req.json();
  const currentValues = await utils.Schema.ORGANIZATION_UPDATE.parseAsync({
    ...body,
    id: c.req.param('organizationId'),
    userId: c.get('user').id
  });

  const dbInstance = db.create(c);

  // Any admin member may rename the organization or change its settings —
  // membership is already verified by UserMiddleware. Deleting it stays
  // owner-only (see `remove`).
  const [org] = await dbInstance
    .update(db.schema.organization)
    .set({
      ...(currentValues.name !== undefined ? { name: currentValues.name } : {}),
      ...(currentValues.requireToolConfirmation !== undefined
        ? { requireToolConfirmation: currentValues.requireToolConfirmation }
        : {})
    })
    .where(eq(db.schema.organization.id, currentValues.id))
    .returning();

  // Proxied tools discovered before annotations were recorded would all be
  // confirmed; turning confirmation on is when their real hints start to
  // matter, so fetch them now rather than wait for each server's next edit.
  if (currentValues.requireToolConfirmation === true) {
    c.executionCtx.waitUntil(
      refreshMcpProxyAnnotations(c, currentValues.id).catch(() => undefined)
    );
  }

  return c.json(org);
};

const get = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.ORGANIZATION_GET.parseAsync({
    id: c.req.param('organizationId'),
    userId: c.get('user').id
  });

  const dbInstance = db.create(c);

  // Membership was already verified by UserMiddleware — return the org to any
  // member, not only the owner.
  const organization = await dbInstance.query.organization.findFirst({
    where: eq(db.schema.organization.id, currentValues.id),
    with: {
      projects: {
        columns: {
          id: true,
          name: true
        }
      }
    }
  });

  return c.json(organization);
};

const list = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.AUTH_USER_GET.parseAsync({
    userId: c.get('user').id
  });

  const dbInstance = db.create(c);

  // Organizations the caller is a full member of.
  const orgMemberships = await dbInstance
    .select({ organizationId: db.schema.organizationUser.organizationId })
    .from(db.schema.organizationUser)
    .where(eq(db.schema.organizationUser.userId, currentValues.userId));
  const fullOrgIds = new Set(orgMemberships.map(m => m.organizationId));

  // Projects the caller belongs to. These can sit in organizations the caller
  // is NOT a member of — org and project memberships are independent.
  const projectMemberships = await dbInstance
    .select({
      projectId: db.schema.projectUser.projectId,
      role: db.schema.projectUser.role
    })
    .from(db.schema.projectUser)
    .where(eq(db.schema.projectUser.userId, currentValues.userId));
  const memberProjectIds = new Set(projectMemberships.map(m => m.projectId));
  const projectRoles = new Map(
    projectMemberships.map(m => [m.projectId, m.role])
  );

  const memberProjects =
    memberProjectIds.size > 0
      ? await dbInstance
          .select({
            id: db.schema.project.id,
            organizationId: db.schema.project.organizationId
          })
          .from(db.schema.project)
          .where(inArray(db.schema.project.id, Array.from(memberProjectIds)))
      : [];
  const projectOnlyOrgIds = new Set(memberProjects.map(p => p.organizationId));

  const visibleOrgIds = Array.from(
    new Set([...fullOrgIds, ...projectOnlyOrgIds])
  );

  if (visibleOrgIds.length === 0) {
    return c.json([]);
  }

  const organizations = await dbInstance.query.organization.findMany({
    where: inArray(db.schema.organization.id, visibleOrgIds),
    orderBy: desc(db.schema.organization.id),
    with: {
      projects: {
        columns: {
          id: true,
          name: true
        }
      },
      organizationUsers: {
        with: {
          user: {
            columns: { id: true, name: true, email: true, image: true }
          }
        }
      },
      subscription: {
        columns: {
          plan: true,
          status: true,
          createdAt: true,
          trialEndsAt: true,
          currentPeriodStart: true
        }
      }
    }
  });

  // Full members see every project and the member list. Project-only members
  // see basic org info plus just the projects they can actually reach.
  const result = organizations.map(organization => {
    const isMember = fullOrgIds.has(organization.id);

    // The plan only counts while the subscription is in an entitled status;
    // otherwise (canceled, unpaid, …) the org falls back to Free.
    const sub = organization.subscription;
    const plan =
      sub &&
      (
        utils.constants.SUBSCRIPTION_ENTITLED_STATUSES as readonly string[]
      ).includes(sub.status)
        ? sub.plan
        : utils.constants.PLAN_FREE;

    const projects = organization.projects
      .filter(project => isMember || memberProjectIds.has(project.id))
      .map(project => ({
        id: project.id,
        name: project.name,
        isMember: memberProjectIds.has(project.id),
        // The caller's role there; a support member only answers its chats.
        role: projectRoles.get(project.id) ?? null
      }));

    return {
      id: organization.id,
      name: organization.name,
      ownerId: organization.ownerId,
      projectCount: organization.projectCount,
      organizationUserCount: organization.organizationUserCount,
      createdAt: organization.createdAt,
      updatedAt: organization.updatedAt,
      isMember,
      plan,
      trialing: db.plan.isTrialing(
        (sub ?? null) as typeof db.schema.subscription.$inferSelect | null
      ),
      noPlan: db.plan.hasNoPlan(
        (sub ?? null) as typeof db.schema.subscription.$inferSelect | null
      ),
      projects,
      members: isMember
        ? organization.organizationUsers.map(organizationUser => ({
            userId: organizationUser.userId,
            role: organizationUser.role,
            user: organizationUser.user
          }))
        : []
    };
  });

  return c.json(result);
};

const remove = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.ORGANIZATION_GET.parseAsync({
    id: c.req.param('organizationId'),
    userId: c.get('user').id
  });

  const dbInstance = db.create(c);

  const [organization] = await dbInstance
    .select({ ownerId: db.schema.organization.ownerId })
    .from(db.schema.organization)
    .where(eq(db.schema.organization.id, currentValues.id))
    .limit(1);

  if (!organization) {
    throw new Error('Organization not found');
  }

  if (organization.ownerId !== currentValues.userId) {
    throw new Error('Only the organization owner can remove it');
  }

  const [sub] = await dbInstance
    .select({
      billingSubscriptionId: db.schema.subscription.billingSubscriptionId
    })
    .from(db.schema.subscription)
    .where(eq(db.schema.subscription.organizationId, currentValues.id))
    .limit(1);

  if (sub?.billingSubscriptionId) {
    const polar = createPolar(c);
    if (polar) {
      try {
        await polar.revokeSubscription(sub.billingSubscriptionId);
      } catch (err) {
        console.error(
          `Failed to revoke subscription ${sub.billingSubscriptionId} for org ${currentValues.id}:`,
          err
        );
      }
    }
  }

  const actor = `user:${currentValues.userId}`;
  const { marked: deleting, erasure } = await dbInstance.transaction(
    async tx => {
      // Every project's database first, the same way a project's own delete
      // does: the cascade removes the artifacts but never the objects.
      const marked = await markDatabasesDeleting(
        tx,
        await artifactIdsOf(tx, { organizationId: currentValues.id }),
        actor
      );
      const erasure = await recordErasure(
        tx,
        { organizationId: currentValues.id },
        currentValues.id,
        actor
      );

      // Nothing deleted (the owner changed meanwhile): undo the marks
      // above, or a living organization's files would be cleared.
      const removed = await tx
        .delete(db.schema.organization)
        .where(
          and(
            eq(db.schema.organization.id, currentValues.id),
            eq(db.schema.organization.ownerId, currentValues.userId)
          )
        )
        .returning({ id: db.schema.organization.id });
      if (!removed.length) throw new Error('Organization not found');

      return { marked, erasure };
    }
  );

  if (deleting.length) {
    c.executionCtx.waitUntil(notifyDatabasesDeleted(c, deleting, actor));
  }
  c.executionCtx.waitUntil(startErasure(c, erasure));

  return c.json({ id: currentValues.id });
};

export const OrganizationController = {
  create,
  update,
  get,
  list,
  remove
};
