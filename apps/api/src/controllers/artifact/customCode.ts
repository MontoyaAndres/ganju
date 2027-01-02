import { and, eq, sql } from 'drizzle-orm';
import { db } from '@ganju/db';
import type { DbExecutor } from '@ganju/db';
import { utils } from '@ganju/utils';
import type {
  CustomCodeManifest,
  CustomCodeToolConfig,
  JsonSchema,
  LintableTool,
  PlanLimits,
  ToolLintFinding
} from '@ganju/utils';

import { Plan } from '../../utils';

export type CustomCodeToolRow = typeof db.schema.artifactTool.$inferSelect;
export type CustomCodeVersionRow =
  typeof db.schema.artifactToolVersion.$inferSelect;

// Read an artifact_tool.config as a custom-code config. Rows are written through
// Schema.CUSTOM_CODE_CONFIG so the shape is trustworthy; the cast is only here
// because the column is a generic json.
export const readCustomCodeConfig = (
  tool: Pick<CustomCodeToolRow, 'config'>
): CustomCodeToolConfig => (tool.config ?? {}) as CustomCodeToolConfig;

// The settings a version runs with. The live version's are the tool's, which
// is where the dashboard saves them; any other version runs with the ones
// kept on it, when it has them.
export const versionConfig = (
  tool: Pick<CustomCodeToolRow, 'config'>,
  version: Pick<CustomCodeVersionRow, 'id' | 'config'>
): CustomCodeToolConfig => {
  const current = readCustomCodeConfig(tool);
  if (!version.config || version.id === current.activeVersionId) {
    return current;
  }
  return {
    ...(version.config as CustomCodeToolConfig),
    activeVersionId: current.activeVersionId
  };
};

const toolNames = (version: Pick<CustomCodeVersionRow, 'tools'>): string[] =>
  (version.tools as Array<{ name: string }>).map(entry => entry.name);

// The tool's settings once `version` is live: the ones kept on it, when it has
// them. Which functions are on is the owner's choice, not the version's, so
// every function keeps its own switch.
const configOnceLive = async (
  executor: DbExecutor,
  tool: Pick<CustomCodeToolRow, 'id' | 'config'>,
  version: Pick<CustomCodeVersionRow, 'id' | 'tools' | 'config' | 'publishedAt'>
): Promise<CustomCodeToolConfig> => {
  const current = readCustomCodeConfig(tool);
  if (version.id === current.activeVersionId) return current;
  const own = version.config as CustomCodeToolConfig | null;
  const live = current.activeVersionId
    ? await loadVersionForTool(executor, tool.id, current.activeVersionId)
    : null;
  return {
    ...(own ?? current),
    allowedTools: utils.allowedToolsOnceLive({
      names: toolNames(version),
      live: {
        names: live ? toolNames(live) : [],
        allowed: current.allowedTools
      },
      // A draft's copy of the list is from when it was written.
      ...(version.publishedAt ? { before: { allowed: own?.allowedTools } } : {})
    })
  };
};

// Resolve project → artifact, scoped to the org. Every custom-code endpoint
// starts here, so an artifact from another organization can never be addressed
// by passing its project id.
const resolveArtifact = async (
  executor: DbExecutor,
  organizationId: string,
  projectId: string
) => {
  const [project] = await executor
    .select({ id: db.schema.project.id })
    .from(db.schema.project)
    .where(
      and(
        eq(db.schema.project.id, projectId),
        eq(db.schema.project.organizationId, organizationId)
      )
    )
    .limit(1);

  if (!project) {
    throw new Error('Project not found');
  }

  const [artifactRow] = await executor
    .select()
    .from(db.schema.artifact)
    .where(eq(db.schema.artifact.projectId, projectId))
    .limit(1);

  if (!artifactRow) {
    throw new Error('Artifact not found for the project');
  }

  return artifactRow;
};

// Hold the artifact row until the transaction ends.
const lockArtifact = async (tx: DbExecutor, artifactId: string) => {
  await tx
    .select({ id: db.schema.artifact.id })
    .from(db.schema.artifact)
    .where(eq(db.schema.artifact.id, artifactId))
    .for('update');
};

// Find the artifact's `custom-code` artifact_tool row without creating one.
// Used by the read path, where "this artifact has no custom code" is a valid
// answer rather than an error.
export const findCustomCodeTool = async (
  executor: DbExecutor,
  artifactId: string
): Promise<CustomCodeToolRow | null> => {
  const [row] = await executor
    .select({ artifact_tool: db.schema.artifactTool })
    .from(db.schema.artifactTool)
    .where(
      and(
        eq(db.schema.artifactTool.artifactId, artifactId),
        eq(
          db.schema.artifactTool.toolKey,
          utils.constants.TOOL_DEFINITION_KEY_CUSTOM_CODE
        )
      )
    )
    .limit(1);

  return row?.artifact_tool ?? null;
};

// Resolve the artifact and its single `custom-code` tool row, creating that row
// on first use.
//
// Auto-creating matters because the CLI (`ganju deploy`) is a thin client of
// these endpoints and has to work against a fresh artifact, before any dashboard
// card has installed the row. The quota check and the counter bump mirror
// createTool exactly, so an install still costs a tool slot however it was
// created.
//
// Takes a transaction rather than the db instance: the read-then-insert must not
// interleave with a concurrent upload, or an artifact ends up with two
// custom-code rows and the boot loop has no single answer for which one is live.
export const resolveCustomCodeTool = async (
  tx: DbExecutor,
  organizationId: string,
  projectId: string
): Promise<{
  artifact: typeof db.schema.artifact.$inferSelect;
  tool: CustomCodeToolRow;
}> => {
  const artifactRow = await resolveArtifact(tx, organizationId, projectId);
  const plan = await Plan.getEffectivePlan(tx, organizationId);

  // Checked before the existing-row shortcut, not after. An org that installed
  // custom code on a paid plan and then downgraded still holds the row, and the
  // question every write here asks is "may this org deploy code now" — not "did
  // it once".
  Plan.assertCustomCodeAllowed(plan);

  const existing = await findCustomCodeTool(tx, artifactRow.id);
  if (existing) {
    return { artifact: artifactRow, tool: existing };
  }

  // Only a write that is about to add the row takes the artifact's lock: the
  // tool count is read and then grown, and two writes racing past the same
  // count would both fit under the limit. Looked for again under the lock, in
  // case a concurrent upload created the row while this one waited.
  await lockArtifact(tx, artifactRow.id);
  const createdMeanwhile = await findCustomCodeTool(tx, artifactRow.id);
  if (createdMeanwhile) {
    return { artifact: artifactRow, tool: createdMeanwhile };
  }

  Plan.assertToolQuota(plan, await Plan.countArtifactTools(tx, artifactRow.id));

  const [created] = await tx
    .insert(db.schema.artifactTool)
    .values({
      toolKey: utils.constants.TOOL_DEFINITION_KEY_CUSTOM_CODE,
      config: utils.Schema.CUSTOM_CODE_CONFIG.parse({}),
      metadata: null,
      artifactId: artifactRow.id
    })
    .returning();

  await tx
    .update(db.schema.artifact)
    .set({
      artifactToolCount: sql`(${db.schema.artifact.artifactToolCount}::int + 1)::int`
    })
    .where(eq(db.schema.artifact.id, artifactRow.id));

  return { artifact: artifactRow, tool: created };
};

// Read-only counterpart of the above: resolves the artifact and its custom-code
// row if one exists, and never writes.
export const resolveCustomCodeToolReadOnly = async (
  executor: DbExecutor,
  organizationId: string,
  projectId: string
): Promise<{
  artifact: typeof db.schema.artifact.$inferSelect;
  tool: CustomCodeToolRow | null;
}> => {
  const artifactRow = await resolveArtifact(
    executor,
    organizationId,
    projectId
  );
  return {
    artifact: artifactRow,
    tool: await findCustomCodeTool(executor, artifactRow.id)
  };
};

// Validate an artifact_tool.config of definition `custom-code` on the generic
// create/update tool routes.
//
// `activeVersionId` is deliberately NOT taken from the request: which version is
// live is decided by publish/rollback, which check that the version belongs to
// this tool and has a bundle. Accepting it here would let a config edit point an
// artifact at any version id and skip both checks, so the caller passes the
// value already stored on the row (null on create) and anything the client sent
// is discarded.
export const validateCustomCodeConfig = (
  config: unknown,
  currentActiveVersionId: string | null
): Record<string, unknown> => {
  const parsed = utils.Schema.CUSTOM_CODE_CONFIG_WRITE.safeParse(config ?? {});
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message || 'Invalid custom code configuration'
    );
  }
  return {
    ...parsed.data,
    activeVersionId: currentActiveVersionId
  } as Record<string, unknown>;
};

// Validate an uploaded manifest beyond what zod can express. Two extra checks:
//
//  1. Every declared schema must COMPILE. jsonSchemaToZodShape is what apps/mcp
//     runs at boot, and it throws on input zod's structural check accepts — an
//     invalid `pattern` regex being the obvious one. Catching it here turns a
//     boot-time skip-and-log (the tool silently missing from the customer's
//     agent, with no error anywhere they look) into an upload-time rejection the
//     author actually sees.
//  2. The per-plan tool cap. maxToolsPerArtifact bounds artifact_tool ROWS, but
//     one custom-code row declares many MCP tools, so an artifact capped at 7
//     rows must not be handed 50 tools through one of them.
export const validateCustomCodeManifest = (
  manifest: CustomCodeManifest,
  limits: Pick<PlanLimits, 'maxToolsPerArtifact'>
): void => {
  const cap = Math.min(
    utils.constants.CUSTOM_CODE_MAX_TOOLS,
    limits.maxToolsPerArtifact ?? Number.POSITIVE_INFINITY
  );

  if (manifest.tools.length > cap) {
    throw new Error(
      `This version declares ${manifest.tools.length} tools, which exceeds the ${cap} your plan allows per artifact.`
    );
  }

  for (const tool of manifest.tools) {
    const schemas = [
      ['input', tool.inputSchema],
      ['output', tool.outputSchema]
    ] as const;

    for (const [label, schema] of schemas) {
      if (!schema) continue;
      try {
        utils.jsonSchemaToZodShape(schema as JsonSchema);
      } catch (error) {
        throw new Error(
          `Tool "${tool.name}" has an invalid ${label} schema: ${
            error instanceof Error ? error.message : 'it could not be compiled'
          }`
        );
      }
    }
  }
};

// The tool linter's findings for an uploaded manifest, with the rest of the
// artifact as context: its other enabled tools are what a new function can be
// confused with, and what it is counted alongside. Warnings only — the version
// is created either way, and the caller returns these beside it.
//
// The other tools are read the way the MCP server registers them: natives by
// their catalog key, http endpoints by their configured name, proxied tools
// under their prefixed names and only the enabled subset. Descriptions are the
// catalog's for natives, which is all the API holds; names are what matter most
// for overlap there.
export const lintCustomCodeManifest = async (
  executor: DbExecutor,
  artifactId: string,
  customCodeToolId: string,
  manifest: CustomCodeManifest
): Promise<ToolLintFinding[]> => {
  const rows = await executor
    .select({
      id: db.schema.artifactTool.id,
      key: db.schema.artifactTool.toolKey,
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

  const others: LintableTool[] = [];
  let customCodeConfig: CustomCodeToolConfig | null = null;
  for (const row of rows) {
    if (row.id === customCodeToolId) {
      customCodeConfig = readCustomCodeConfig(row);
      continue;
    }
    if (row.key === utils.constants.TOOL_DEFINITION_KEY_HTTP_ENDPOINT) {
      const cfg = row.config as { name?: unknown; description?: unknown };
      if (typeof cfg?.name === 'string') {
        others.push({
          name: cfg.name,
          description:
            typeof cfg.description === 'string' ? cfg.description : undefined
        });
      }
    } else if (row.key === utils.constants.TOOL_DEFINITION_KEY_MCP_PROXY) {
      const cfg = row.config as {
        prefix?: unknown;
        allowedTools?: unknown;
      } | null;
      const prefix = typeof cfg?.prefix === 'string' ? cfg.prefix : 'mcp';
      const allowed =
        Array.isArray(cfg?.allowedTools) && cfg.allowedTools.length > 0
          ? new Set(cfg.allowedTools as string[])
          : null;
      const meta = row.metadata as {
        discovery?: {
          tools?: Array<{ name?: unknown; description?: unknown }>;
        };
      } | null;
      for (const remote of meta?.discovery?.tools || []) {
        if (typeof remote?.name !== 'string') continue;
        if (allowed && !allowed.has(remote.name)) continue;
        const name = utils.buildProxyToolName(prefix, remote.name);
        if (!name) continue;
        others.push({
          name,
          description:
            typeof remote.description === 'string'
              ? remote.description
              : undefined
        });
      }
    } else if (row.key !== utils.constants.TOOL_DEFINITION_KEY_CUSTOM_CODE) {
      const native = utils.describeCatalogTool(row.key);
      if (native) {
        others.push({
          name: native.key,
          description: native.description ?? undefined
        });
      }
    }
  }

  // Functions the owner switched off stay off in the new version, so they
  // aren't counted — though they are still checked, since they may come back.
  // One the live version doesn't have starts on.
  const names = manifest.tools.map(tool => tool.name);
  const live = customCodeConfig?.activeVersionId
    ? await loadVersionForTool(
        executor,
        customCodeToolId,
        customCodeConfig.activeVersionId
      ).catch(() => null)
    : null;
  const allowed = utils.allowedToolsOnceLive({
    names,
    live: {
      names: live ? toolNames(live) : [],
      allowed: customCodeConfig?.allowedTools
    }
  });
  const hidden = allowed
    ? names.filter(name => !allowed.includes(name)).length
    : 0;

  return utils.lintTools(manifest.tools, {
    others,
    otherCount: others.length - hidden
  });
};

// Delete the artifact's custom-code secrets after its custom-code tool row is
// removed, and return how many went.
//
// The generic cleanup in removeTool follows `config.auth.credentialId`, which
// works for http-endpoint and mcp-proxy because those reference their one secret
// by id. custom-code secrets are looked up by LABEL from inside the script
// (ctx.secret(name)), so nothing in config points at them and the generic path
// would leave every one of them orphaned on the artifact. There is exactly one
// custom-code row per artifact, so once it is gone no other tool can still need
// them and deleting the whole provider's rows is safe.
export const deleteCustomCodeSecrets = async (
  tx: DbExecutor,
  artifactId: string
): Promise<number> => {
  const deleted = await tx
    .delete(db.schema.artifactCredential)
    .where(
      and(
        eq(db.schema.artifactCredential.artifactId, artifactId),
        eq(
          db.schema.artifactCredential.provider,
          utils.constants.CREDENTIAL_PROVIDER_CUSTOM_CODE
        )
      )
    )
    .returning({ id: db.schema.artifactCredential.id });

  return deleted.length;
};

// Allocate the next version number for a tool. max+1 rather than count+1 so a
// deleted version never causes a number to be reused — users refer to these as
// "v3" and two different v3s would make the version list a lie. The one
// exception is the newest draft, removed before it was ever published: a test
// run's, which nobody was told the number of. The unique index
// on (artifactToolId, version) is what makes a concurrent upload fail loudly
// rather than silently produce a duplicate.
export const nextVersionNumber = async (
  executor: DbExecutor,
  artifactToolId: string
): Promise<number> => {
  const [{ maxVersion }] = await executor
    .select({
      maxVersion: sql<number>`coalesce(max(${db.schema.artifactToolVersion.version}), 0)::int`
    })
    .from(db.schema.artifactToolVersion)
    .where(eq(db.schema.artifactToolVersion.artifactToolId, artifactToolId));

  return Number(maxVersion) + 1;
};

// Load a version and prove it belongs to the tool the caller resolved. Callers
// pass a versionId straight from the URL, so this scoping is what stops one
// artifact from publishing another's code.
export const loadVersionForTool = async (
  executor: DbExecutor,
  artifactToolId: string,
  versionId: string
): Promise<CustomCodeVersionRow> => {
  const [version] = await executor
    .select()
    .from(db.schema.artifactToolVersion)
    .where(
      and(
        eq(db.schema.artifactToolVersion.id, versionId),
        eq(db.schema.artifactToolVersion.artifactToolId, artifactToolId)
      )
    )
    .limit(1);

  if (!version) {
    throw new Error('Version not found');
  }

  return version;
};

// R2 key for a version's bundle. Keyed by artifact AND version so a rollback can
// always fetch the exact source that produced the script it is restoring, and
// by the bundle's hash so an object is never rewritten: an upload racing a
// publish writes a key of its own instead of changing the bytes the published
// version points at. Rows written before the hash was added keep `v<n>.js`.
export const bundleSourceKey = (
  organizationId: string,
  projectId: string,
  artifactId: string,
  version: number,
  sourceHash: string
): string =>
  `${utils.constants.CUSTOM_CODE_SOURCE_KEY_PREFIX}/${organizationId}/${projectId}/${artifactId}/v${version}-${sourceHash}.js`;

export const snapshotSourceKey = (
  organizationId: string,
  projectId: string,
  artifactId: string,
  version: number,
  snapshotHash: string
): string =>
  `${utils.constants.CUSTOM_CODE_SOURCE_KEY_PREFIX}/${organizationId}/${projectId}/${artifactId}/v${version}-src-${snapshotHash}.json`;

// SHA-256 of the uploaded bytes, hex-encoded. Stored as sourceHash for dedupe
// and to prove the object in R2 is the source a version claims to have.
//
// Defined next to the deploy that stamps it into the script as the edition
// marker, and re-exported here so both numbers are the same one: the hash a
// version row records and the hash a running script reports must agree, or the
// publish wait is comparing two things that only look alike.
export { hashBundle } from '../../utils';

// Move `versionId` into the published slot and point the tool row at it.
// Shared by publish and rollback, which differ only in which versions they
// accept as input — the state transition itself is identical, and writing it
// once is what keeps the "exactly one published version" invariant true.
//
// `version.scriptTag` and `version.scriptName` are written through from the
// caller rather than read from the row: the caller has just deployed and holds
// both the tag the namespace returned and the name it uploaded to. A rollback
// that found its script still deployed passes the row back unchanged, which
// writes the same values already stored — the pointer moves and nothing else
// does, which is the whole of what a rollback now costs.
export const activateVersion = async (
  tx: DbExecutor,
  tool: CustomCodeToolRow,
  version: CustomCodeVersionRow
): Promise<CustomCodeVersionRow> => {
  await tx
    .update(db.schema.artifactToolVersion)
    .set({ status: utils.constants.CUSTOM_CODE_VERSION_STATUS_ARCHIVED })
    .where(
      and(
        eq(db.schema.artifactToolVersion.artifactToolId, tool.id),
        eq(
          db.schema.artifactToolVersion.status,
          utils.constants.CUSTOM_CODE_VERSION_STATUS_PUBLISHED
        )
      )
    );

  const [activated] = await tx
    .update(db.schema.artifactToolVersion)
    .set({
      status: utils.constants.CUSTOM_CODE_VERSION_STATUS_PUBLISHED,
      // Preserved on rollback: this records when the version FIRST went live,
      // which is what makes "has this ever been published" answerable.
      publishedAt: version.publishedAt ?? new Date(),
      scriptTag: version.scriptTag,
      scriptName: version.scriptName,
      error: null
    })
    .where(eq(db.schema.artifactToolVersion.id, version.id))
    .returning();

  // The version being replaced keeps the settings it last ran with, so going
  // back to it puts them back too.
  const current = readCustomCodeConfig(tool);
  if (current.activeVersionId && current.activeVersionId !== version.id) {
    const { activeVersionId: _, ...settings } = current;
    await tx
      .update(db.schema.artifactToolVersion)
      .set({ config: settings })
      .where(eq(db.schema.artifactToolVersion.id, current.activeVersionId));
  }

  await tx
    .update(db.schema.artifactTool)
    .set({
      config: {
        ...(await configOnceLive(tx, tool, version)),
        activeVersionId: activated.id
      }
    })
    .where(eq(db.schema.artifactTool.id, tool.id));

  return activated;
};

// Whether activating `version` keeps the artifact within its plan's tool
// limit. A version with more functions than the live one grows the count like
// a new install would; a disabled install puts nothing in front of a model.
export const assertVersionWithinQuota = async (
  executor: DbExecutor,
  plan: Awaited<ReturnType<typeof Plan.getEffectivePlan>>,
  artifactId: string,
  tool: CustomCodeToolRow,
  version: Pick<CustomCodeVersionRow, 'id' | 'tools' | 'config' | 'publishedAt'>
): Promise<void> => {
  if (!tool.enabled) return;
  const before = await Plan.countInstallToolsIn(executor, tool);
  // Counted with the switches the version will have, which may turn functions
  // on.
  const after = utils.countInstallTools(
    { ...tool, config: await configOnceLive(executor, tool, version) },
    toolNames(version)
  );
  if (after > before) {
    Plan.assertToolQuota(
      plan,
      await Plan.countArtifactTools(executor, artifactId, tool.id),
      after
    );
  }
};

// Activate a version with the quota checked again in the same transaction,
// the artifact row locked the way createTool locks it. A publish checks the
// quota before deploying and the deploy takes seconds; an install landing in
// between could take the slot that check counted on, and both would end up
// over the limit. The tool row is read afresh under the lock for the same
// reason — it may have been enabled or republished meanwhile.
export const activateVersionWithinQuota = (
  dbInstance: ReturnType<typeof db.create>,
  plan: Awaited<ReturnType<typeof Plan.getEffectivePlan>>,
  artifactId: string,
  toolId: string,
  version: CustomCodeVersionRow
): Promise<CustomCodeVersionRow> =>
  dbInstance.transaction(async tx => {
    await tx
      .select({ id: db.schema.artifact.id })
      .from(db.schema.artifact)
      .where(eq(db.schema.artifact.id, artifactId))
      .for('update');

    const [tool] = await tx
      .select()
      .from(db.schema.artifactTool)
      .where(eq(db.schema.artifactTool.id, toolId))
      .limit(1);
    if (!tool) {
      throw new Error('No custom code is installed on this artifact.');
    }

    await assertVersionWithinQuota(tx, plan, artifactId, tool, version);
    return activateVersion(tx, tool, version);
  });
