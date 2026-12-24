import { Context } from 'hono';
import {
  McpServer,
  ResourceTemplate
} from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPTransport } from '@hono/mcp';
import { JsonSchema, utils } from '@ganju/utils';
import { db } from '@ganju/db';
import type { ToolCallBudget } from '@ganju/db';
import type { ChatPerson, ConversationOrigin } from '@ganju/utils';
import { and, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';

import {
  toolRegistry,
  parseHttpEndpointConfig,
  executeHttpEndpoint,
  parseMcpProxyConfig,
  parseMcpProxyDiscovery,
  executeMcpProxyCall,
  executeMcpProxyResourceRead,
  executeMcpProxyPromptGet,
  parseCustomCodeConfig,
  parseCustomCodeTools,
  executeCustomCodeCall,
  type PromptInventoryItem
} from '../../tools';
import {
  loadDataTools,
  registerDataTools,
  type DataSession
} from '../../tools/data';
import {
  readResourceContent,
  withResourceContent,
  BOOT_RESOURCE_SELECTION,
  refreshCredentialIfNeeded,
  generateEmbedding,
  resolveArtifactSlug,
  allowProxyToolCall,
  parseJsonRpcMessages,
  collectBodyOnlyRequests,
  collectRejectedToolCalls,
  toolResultError,
  parseClient,
  resolveExternalSessionId,
  untrustedSessionScope,
  upsertSession,
  flushRequests,
  readUntrustedContent,
  readsEarlierInBatch,
  confirmSensitiveTools,
  labelOwnResult,
  type PendingRequest
} from '../../utils';

// types
import { AppEnv } from '../../types';

// The definitions that register MANY tools per installed row, under names the
// row's config or manifest supplies rather than the definition key. They sort
// after the natives — see orderedArtifactTools below.
const PROXIED_TOOL_KEYS = new Set([
  utils.constants.TOOL_DEFINITION_KEY_HTTP_ENDPOINT,
  utils.constants.TOOL_DEFINITION_KEY_MCP_PROXY,
  utils.constants.TOOL_DEFINITION_KEY_CUSTOM_CODE
]);

const isReadMethod = (method: string): boolean =>
  method === 'GET' || method === 'HEAD';

const business = async (c: Context<AppEnv>) => {
  const slug = c.req.param('slug') ?? resolveArtifactSlug(c.req.raw);

  if (!slug) {
    return c.json({ error: 'Missing MCP slug' }, 400);
  }
  if (!utils.isValidSlugFormat(slug) || utils.isReservedSlug(slug)) {
    return c.json({ error: 'Invalid MCP slug' }, 400);
  }

  const authContext = c.get('authContext');
  const jwtUserId =
    authContext?.kind === 'jwt' ? authContext.userId : undefined;

  if (authContext?.kind === 'jwt' && !jwtUserId) {
    return c.json({ error: 'Token missing subject' }, 401);
  }

  // Read the body once so we can both inspect JSON-RPC method names (for
  // list/discovery calls the SDK auto-handles, and to decide what boot loads)
  // and forward it to the transport. GET (SSE stream) and DELETE (session
  // teardown) have no body.
  let parsedBody: unknown | undefined;
  if (c.req.method === 'POST') {
    try {
      parsedBody = await c.req.json();
    } catch {
      parsedBody = undefined;
    }
  }
  const messages = parseJsonRpcMessages(parsedBody);
  const resourcesNeeded = requestNeedsResources(messages);

  const dbInstance = db.create(c);
  const bootStartedAt = Date.now();

  // The resource list is loaded only for a request that reads it: on a crawled
  // site it is a row per page (1,205 rows, ~840KB on one dev artifact), sent
  // on every initialize and tools/list otherwise. Without it, boot asks only
  // whether there is one, to advertise the same capabilities either way.
  const [artifact, bootResources, hasExposedResources] = await Promise.all([
    dbInstance.query.artifact.findFirst({
      where: eq(db.schema.artifact.slug, slug),
      with: {
        artifactPrompts: true,
        artifactTools: true,
        artifactCredentials: true,
        project: {
          with: {
            organization: { columns: { requireToolConfirmation: true } },
            // Admins only: a support member answers conversations in the
            // dashboard and doesn't get the project's tools or data.
            projectUsers: jwtUserId
              ? {
                  where: and(
                    eq(db.schema.projectUser.userId, jwtUserId),
                    eq(
                      db.schema.projectUser.role,
                      utils.constants.USER_ROLE_ADMIN
                    )
                  ),
                  columns: { userId: true },
                  limit: 1
                }
              : { limit: 0, columns: { userId: true } }
          }
        }
      }
    }),
    resourcesNeeded
      ? dbInstance
          .select(BOOT_RESOURCE_SELECTION)
          .from(db.schema.artifactResource)
          .innerJoin(
            db.schema.artifact,
            eq(db.schema.artifact.id, db.schema.artifactResource.artifactId)
          )
          .where(eq(db.schema.artifact.slug, slug))
      : Promise.resolve(null),
    // utils.isExposedResource in SQL: website seeds and Drive / OneDrive
    // folders aren't resources. Joined on the slug rather than correlated with
    // the artifact row: Drizzle writes a single-table column unqualified, so a
    // subquery would read its own `id`.
    resourcesNeeded
      ? Promise.resolve(null)
      : dbInstance
          .select({ id: db.schema.artifactResource.id })
          .from(db.schema.artifactResource)
          .innerJoin(
            db.schema.artifact,
            eq(db.schema.artifact.id, db.schema.artifactResource.artifactId)
          )
          .where(
            and(
              eq(db.schema.artifact.slug, slug),
              sql`(coalesce(${db.schema.artifactResource.sourceType}, '') <> ${utils.constants.RESOURCE_SOURCE_TYPE_WEBSITE} or ${db.schema.artifactResource.parentResourceId} is not null)`,
              sql`coalesce(${db.schema.artifactResource.sourceType}, '') not in (${utils.constants.RESOURCE_SOURCE_TYPE_GOOGLE_DRIVE_FOLDER}, ${utils.constants.RESOURCE_SOURCE_TYPE_ONE_DRIVE_FOLDER})`
            )
          )
          .limit(1)
          .then(rows => rows.length > 0)
  ]);

  const loadMs = Date.now() - bootStartedAt;

  if (!artifact) {
    throw new Error('MCP Server not found');
  }

  if (jwtUserId && artifact.project.projectUsers.length === 0) {
    return c.json({ error: 'You do not have access to this artifact' }, 403);
  }

  if (
    await db.plan.organizationHasNoPlan(
      dbInstance,
      artifact.project.organizationId
    )
  ) {
    return c.json({ error: utils.constants.NO_PLAN_MCP_MESSAGE }, 402);
  }

  // Folders and crawl seeds aren't queryable resources. The rule is shared with
  // apps/tool-broker, which serves the same artifact's resources to custom code:
  // a website seed carries the SAME uri as the page indexed beneath it, so a
  // surface that filters and one that doesn't will disagree about what that uri
  // resolves to.
  const exposedResources = (bootResources ?? []).filter(r =>
    utils.isExposedResource(r)
  );

  // Channel-relayed self-fetches from the API worker tag themselves so we can
  // distinguish them from direct MCP clients (Claude Desktop, mcp-inspector).
  // Only honor these on trusted auth paths — internal-secret (the API holds it)
  // or bot-on-behalf-of JWTs (minted in-process by the API, never issued to
  // external OAuth clients). Otherwise a Claude Desktop user could spoof them and
  // pollute the session metadata (and the list-prompts guidance). Read once here;
  // reused for the session metadata below.
  const channelTrust =
    authContext?.kind === 'internal' || authContext?.isBotToken === true;
  const channelIdHeader = channelTrust
    ? (c.req.header(utils.constants.MCP_CHANNEL_ID_HEADER) ?? null)
    : null;
  const channelPlatform = channelTrust
    ? (c.req.header(utils.constants.MCP_CHANNEL_PLATFORM_HEADER) ?? null)
    : null;
  const channelConversationId = channelTrust
    ? (c.req.header(utils.constants.MCP_CHANNEL_CONVERSATION_HEADER) ?? null)
    : null;

  // Who this request is to the project's database. A channel turn is a bot:
  // each table's assistant access applies, and customer-scoped tables hold
  // only its participant's rows. A person signed in to their own client
  // works on every table, as in the dashboard, and an owner or admin of the
  // organization also gets data-admin. Anything else (a machine token) is
  // held to the assistant's access, with no customer.
  const channelParticipantId = channelTrust
    ? (c.req.header(utils.constants.MCP_CHANNEL_PARTICIPANT_HEADER) ?? null)
    : null;
  // Functions serve the participant as a customer only in a private chat;
  // in a group it's usually staff working on customers' rows.
  const channelCustomerId =
    channelTrust &&
    c.req.header(utils.constants.MCP_CHANNEL_PRIVATE_HEADER) === '1'
      ? channelParticipantId
      : null;
  // A member of the business's team, in their private chat with the bot.
  const channelTeamMemberId = channelTrust
    ? (c.req.header(utils.constants.MCP_CHANNEL_TEAM_MEMBER_HEADER) ?? null)
    : null;
  const channelTimeZone = channelTrust
    ? (c.req.header(utils.constants.MCP_CHANNEL_TIME_ZONE_HEADER) ?? undefined)
    : undefined;
  // How that customer reached the business, for ctx.customer.origin. Read
  // once, the first time a function needs it.
  let customerOrigin: Promise<ConversationOrigin | null> | null = null;
  const loadCustomerOrigin = () =>
    (customerOrigin ??=
      channelCustomerId && channelConversationId
        ? dbInstance
            .select({ metadata: db.schema.channelConversation.metadata })
            .from(db.schema.channelConversation)
            .where(eq(db.schema.channelConversation.id, channelConversationId))
            .limit(1)
            .then(([row]) => utils.readConversationOrigin(row?.metadata))
            .catch(() => null)
        : Promise.resolve(null));
  // Who the function serves, as the chat knows them, for ctx.customer and
  // ctx.teamMember: read from the participant row, never from the model's
  // input.
  let chatPerson: Promise<ChatPerson | null> | null = null;
  const loadChatPerson = () =>
    (chatPerson ??=
      channelPlatform && (channelCustomerId || channelTeamMemberId)
        ? dbInstance
            .select({
              externalUserId: db.schema.channelParticipant.externalUserId,
              displayName: db.schema.channelParticipant.displayName,
              metadata: db.schema.channelParticipant.metadata
            })
            .from(db.schema.channelParticipant)
            .where(
              eq(
                db.schema.channelParticipant.id,
                (channelCustomerId || channelTeamMemberId) as string
              )
            )
            .limit(1)
            .then(([row]) =>
              row ? utils.chatPersonOf(channelPlatform, row) : null
            )
            .catch(error => {
              // Tried again by the next function call rather than leaving
              // every field empty for the rest of the request.
              console.error('chat-person-read-failed', error);
              chatPerson = null;
              return null;
            })
        : Promise.resolve(null));
  const signedInUser =
    !channelTrust && authContext?.kind === 'jwt' && jwtUserId
      ? jwtUserId
      : null;
  const deliversFiles = !signedInUser;
  const dataTally = db.data.createDataUsageTally();

  const dataSessionLoad = (async (): Promise<DataSession> => {
    if (channelTrust) {
      return {
        caller: {
          actor: `channel:${channelParticipantId ?? channelConversationId ?? channelIdHeader ?? 'internal'}`,
          restricted: true,
          ...(channelParticipantId
            ? { participantId: channelParticipantId }
            : {}),
          ...(channelTimeZone ? { timeZone: channelTimeZone } : {})
        },
        owner: false
      };
    }
    if (!signedInUser) {
      return { caller: { actor: 'mcp:token', restricted: true }, owner: false };
    }
    // The session's own user and their role in the organization, never
    // anything the client says about itself. A lookup that fails only costs
    // data-admin.
    const member = await dbInstance
      .select({ role: db.schema.organizationUser.role })
      .from(db.schema.organizationUser)
      .where(
        and(
          eq(db.schema.organizationUser.userId, signedInUser),
          eq(
            db.schema.organizationUser.organizationId,
            artifact.project.organizationId
          )
        )
      )
      .limit(1)
      .then(rows => rows[0])
      .catch(error => {
        console.error('data-role-lookup-failed', error);
        return undefined;
      });
    return {
      caller: { actor: `mcp:${signedInUser}` },
      owner: member?.role === utils.constants.USER_ROLE_ADMIN
    };
  })();
  const credentialsStartedAt = Date.now();
  let credentialsMs = 0;
  let dataMs = 0;
  const [refreshedCredentials, loadedData] = await Promise.all([
    Promise.all(
      artifact.artifactCredentials.map(cred =>
        refreshCredentialIfNeeded(c, cred)
      )
    ).finally(() => {
      credentialsMs = Date.now() - credentialsStartedAt;
    }),
    // A database that can't be reached leaves the data tools out; the rest
    // of the server still answers.
    dataSessionLoad
      .then(session =>
        loadDataTools(
          dbInstance,
          c.env.PROJECT_DATABASE,
          artifact.id,
          session,
          dataTally
        )
      )
      .catch(error => {
        console.error('data-tools-load-failed', error);
        return null;
      })
      .finally(() => {
        dataMs = Date.now() - credentialsStartedAt;
      })
  ]);
  const dataSession = await dataSessionLoad;

  const userAgent = c.req.header('user-agent') ?? null;
  const externalSessionId = resolveExternalSessionId(
    c,
    artifact.id,
    jwtUserId,
    userAgent,
    channelConversationId
  );
  const ipAddress =
    c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? null;
  const client = parseClient(userAgent);
  // channelTrust / channelIdHeader / channelPlatform are resolved once above,
  // so the same trusted-header read drives both the list-prompts guidance and
  // this session metadata.
  const sessionMetadata: Record<string, unknown> | null = channelIdHeader
    ? {
        via: 'channel',
        channelId: channelIdHeader,
        platform: channelPlatform,
        ...(channelConversationId
          ? { conversationId: channelConversationId }
          : {})
      }
    : null;
  const sessionInput = {
    artifactId: artifact.id,
    externalSessionId,
    authKind: authContext?.kind ?? utils.constants.MCP_AUTH_KIND_JWT,
    userId: jwtUserId,
    userAgent,
    ipAddress,
    clientName: client.name,
    clientVersion: client.version,
    metadata: sessionMetadata
  };

  // The session's record of having read outside content, written before the
  // flagged result goes back rather than with the usage after the response —
  // a client quick enough would otherwise send its next call before the mark
  // lands. Once per request.
  let untrustedMark: Promise<void> | null = null;
  const markSessionUntrusted = () =>
    (untrustedMark ??= (async () => {
      const session = await upsertSession(dbInstance, sessionInput);
      await dbInstance
        .update(db.schema.mcpSession)
        .set({ untrustedReadAt: new Date() })
        .where(eq(db.schema.mcpSession.id, session.id));
    })().catch(error => {
      // The usage flush sets the mark too, just later.
      console.error('Failed to mark the MCP session untrusted', error);
    }));

  const mcpServer = new McpServer(
    {
      name: artifact.project.name || 'MCP Server',
      description: artifact.project.description || 'MCP Server Description',
      version: '0.0.1'
    },
    // Results with outside text in them are wrapped in marks; this is where
    // the model is told what the marks mean.
    { instructions: utils.UNTRUSTED_CONTENT_NOTE }
  );
  // Registering a resource is what advertises the capability; a request that
  // booted without the list has to say so itself, or initialize would tell
  // the client this server has no resources.
  if (!bootResources && hasExposedResources) {
    mcpServer.server.registerCapabilities({ resources: { listChanged: true } });
  }
  // Sensitive tools wait for a confirmed second call. Once the session has
  // read outside content, the model may be steered by it, so the call waits
  // for the signed-in user to approve it on a dashboard page — a yes the
  // model can't give. Otherwise, where the organization confirms sensitive
  // actions, it waits for the token the first call returned: the model is
  // told to ask the user in between, but the server can't see whether it did,
  // so that is defence in depth rather than a person's yes. Not for the
  // channel runner, which asks the participant in its own chat and runs only
  // what they confirmed there.
  if (!channelTrust) {
    confirmSensitiveTools(mcpServer, {
      artifactId: artifact.id,
      secret: utils.getCredentialEncryptionKey(c),
      db: dbInstance,
      confirmAll: artifact.project.organization.requireToolConfirmation,
      userId: jwtUserId,
      webUrl: c.env.NEXT_PUBLIC_WEB_URL,
      onUntrustedResult: markSessionUntrusted,
      // This request first: what it has already read, and anything sent
      // ahead of this call in the same batch, whose results don't exist yet.
      // Then what earlier requests recorded.
      readUntrusted: async requestId => {
        if (readUntrustedContent(pendingRequests)) return true;
        if (readsEarlierInBatch(messages, requestId)) return true;
        const scope = untrustedSessionScope(
          c,
          artifact.id,
          jwtUserId,
          userAgent,
          channelConversationId
        );
        const [session] = await dbInstance
          .select({ id: db.schema.mcpSession.id })
          .from(db.schema.mcpSession)
          .where(
            and(
              eq(db.schema.mcpSession.artifactId, artifact.id),
              inArray(
                db.schema.mcpSession.externalSessionId,
                scope.externalSessionIds
              ),
              scope.since
                ? gte(db.schema.mcpSession.untrustedReadAt, scope.since)
                : isNotNull(db.schema.mcpSession.untrustedReadAt)
            )
          )
          .limit(1);
        return !!session;
      }
    });
  }
  const transport = new StreamableHTTPTransport({
    enableJsonResponse: true
  });
  const bucket = c.env.STORAGE_BUCKET;
  const pendingRequests: PendingRequest[] = [];
  // The prompts/commands this server exposes (artifact + proxied), accumulated as
  // each prompt is registered below so the list-prompts tool mirrors exactly what
  // is registered. Read at tool-call time, after this boot loop has fully run.
  const promptInventory: PromptInventoryItem[] = [];
  // MCP prompt names exposed to clients (native first, then proxied below).
  // Native prompts use their slugified title — unique per artifact by creation —
  // so clients show a readable name; the set also guards proxied prompts from
  // colliding with them.
  const registeredPromptNames = new Set<string>();

  for (const prompt of artifact.artifactPrompts) {
    const promptSchema = (prompt.schema as JsonSchema) || {
      type: 'object',
      properties: {}
    };
    const schema = utils.jsonSchemaToZodShape(promptSchema);
    const requiredArgs = new Set(promptSchema.required || []);
    // The command name is unique per artifact, so the slugified title is a
    // stable, readable MCP name — show it instead of the opaque id. (A title
    // that slugifies to empty can't form a command; fall back to the id.)
    const promptSlug = utils.slugifyTitle(prompt.title);
    const promptName = promptSlug || prompt.id;
    registeredPromptNames.add(promptName);
    promptInventory.push({
      name: promptName,
      title: prompt.title,
      description: prompt.description || undefined,
      source: 'artifact',
      command: promptSlug ? `/${promptSlug}` : null,
      arguments: Object.entries(promptSchema.properties || {}).map(
        ([name, prop]) => ({
          name,
          description: (prop as { description?: string }).description,
          required: requiredArgs.has(name)
        })
      )
    });

    mcpServer.registerPrompt(
      promptName,
      {
        title: prompt.title,
        description: prompt.description || undefined,
        argsSchema: schema
      },
      async args => {
        const startedAt = Date.now();
        const promptMessages = (prompt.messages || []) as Array<{
          role: 'user' | 'assistant';
          content: string;
        }>;

        const result = {
          messages: promptMessages.map(msg => {
            let text = msg.content;

            for (const [key, value] of Object.entries(args)) {
              text = text.replaceAll(`{{${key}}}`, value ? String(value) : '');
            }

            text = text.replaceAll(/\{\{[^}]+\}\}/g, '');

            return {
              role: msg.role,
              content: { type: 'text' as const, text }
            };
          })
        };

        pendingRequests.push({
          method: utils.constants.MCP_REQUEST_METHOD_PROMPTS_GET,
          toolName: prompt.title,
          promptId: prompt.id,
          artifactPromptId: prompt.id,
          input: args,
          output: result,
          latencyMs: Date.now() - startedAt
        });

        return result;
      }
    );
  }

  // MCP resource names shown to clients — the slugified title rather than the
  // opaque id. Resource titles aren't unique, so fall back to the id when a slug
  // repeats (templates are keyed by name and would otherwise clash on boot).
  const registeredResourceNames = new Set<string>();

  // The organization's own documents, but not necessarily written by it — a
  // crawled page, a shared Drive file. Read through the protocol they are
  // labelled as the read-resource tool labels them: wrapped always, and the
  // session marked only when one reads like instructions.
  const labelResourceRead = async <
    T extends { contents: Array<{ uri: string; text?: string }> }
  >(
    result: T
  ): Promise<{ labelled: T; instructionLike: boolean }> => {
    const { contents, instructionLike } = utils.labelResourceContents(
      result.contents
    );
    if (instructionLike && !channelTrust) await markSessionUntrusted();
    return { labelled: { ...result, contents }, instructionLike };
  };

  for (const resource of exposedResources) {
    const resourceSlug = utils.slugifyTitle(resource.title);
    const resourceName =
      resourceSlug && !registeredResourceNames.has(resourceSlug)
        ? resourceSlug
        : resource.id;
    registeredResourceNames.add(resourceName);

    const resourceMetadata = {
      title: resource.title,
      description: resource.description || undefined,
      mimeType: resource.mimeType || undefined,
      annotations: resource.annotations || undefined,
      icons:
        (resource.icons as
          | {
              src: string;
              mimeType?: string | undefined;
              sizes?: string[] | undefined;
              theme?: 'light' | 'dark' | undefined;
            }[]
          | undefined) || undefined
    };

    if (resource.type === utils.constants.RESOURCE_TYPE_TEMPLATE) {
      const template = new ResourceTemplate(resource.uri, {
        list: undefined
      });

      mcpServer.registerResource(
        resourceName,
        template,
        resourceMetadata,
        async (uri: URL, variables) => {
          const startedAt = Date.now();
          try {
            const result = await readResourceContent(
              await withResourceContent(dbInstance, resource),
              uri,
              bucket
            );

            for (const content of result.contents) {
              if ('text' in content && content.text) {
                for (const [key, value] of Object.entries(variables)) {
                  const replacement = Array.isArray(value)
                    ? value.join(', ')
                    : value;
                  content.text = content.text.replaceAll(
                    `{{${key}}}`,
                    replacement || ''
                  );
                }

                content.text = content.text.replaceAll(/\{\{[^}]+\}\}/g, '');
              }
            }

            const { labelled, instructionLike } =
              await labelResourceRead(result);
            pendingRequests.push({
              method: utils.constants.MCP_REQUEST_METHOD_RESOURCES_READ,
              resourceUri: uri.toString(),
              artifactResourceId: resource.id,
              input: { uri: uri.toString(), variables },
              output: labelled,
              latencyMs: Date.now() - startedAt,
              untrusted: instructionLike
            });
            return labelled;
          } catch (error) {
            pendingRequests.push({
              method: utils.constants.MCP_REQUEST_METHOD_RESOURCES_READ,
              resourceUri: uri.toString(),
              artifactResourceId: resource.id,
              input: { uri: uri.toString(), variables },
              output: null,
              latencyMs: Date.now() - startedAt,
              errorMessage:
                error instanceof Error ? error.message : String(error)
            });
            throw error;
          }
        }
      );

      continue;
    }

    mcpServer.registerResource(
      resourceName,
      resource.uri,
      resourceMetadata,
      async (uri: URL) => {
        const startedAt = Date.now();
        try {
          const result = await readResourceContent(
            await withResourceContent(dbInstance, resource),
            uri,
            bucket
          );
          const { labelled, instructionLike } = await labelResourceRead(result);
          pendingRequests.push({
            method: utils.constants.MCP_REQUEST_METHOD_RESOURCES_READ,
            resourceUri: uri.toString(),
            artifactResourceId: resource.id,
            input: { uri: uri.toString() },
            output: labelled,
            latencyMs: Date.now() - startedAt,
            untrusted: instructionLike
          });
          return labelled;
        } catch (error) {
          pendingRequests.push({
            method: utils.constants.MCP_REQUEST_METHOD_RESOURCES_READ,
            resourceUri: uri.toString(),
            artifactResourceId: resource.id,
            input: { uri: uri.toString() },
            output: null,
            latencyMs: Date.now() - startedAt,
            errorMessage: error instanceof Error ? error.message : String(error)
          });
          throw error;
        }
      }
    );
  }

  // http-endpoint auth references a credential by id; index the already-
  // refreshed (decrypted) credentials so the dispatcher can resolve its secret.
  const credentialById = new Map(
    refreshedCredentials.map(cred => [cred.id, cred])
  );
  // Guard against two rows claiming the same MCP tool name (native key or a
  // user-chosen http-endpoint name) — duplicate registration would throw.
  // Keyed by MCP tool name, valued by the install row that registered it, so a
  // call the SDK rejects before any handler runs can still be recorded
  // against the row it was meant for.
  const registeredToolNames = new Map<string, string | null>();
  // Proxied resources/prompts register alongside native ones; track the URIs and
  // prompt names already claimed (native first, then earlier proxy installs) so a
  // duplicate is skipped instead of throwing and aborting the whole boot.
  const registeredResourceUris = new Set(exposedResources.map(r => r.uri));

  // custom-code registers from the ACTIVE VERSION's manifest, which lives in its
  // own table rather than on the install row. Fetched here, in one query for
  // every custom-code row on the artifact, so boot costs a single extra round
  // trip no matter how many tools the versions declare.
  //
  // This query is the whole boot contract: names, descriptions and schemas come
  // from Postgres and the dispatcher is not called until an actual tools/call.
  // A script that is slow, broken, or not deployed at all still lists correctly.
  // Registration order decides who wins a name collision: every tool on an
  // artifact lands in ONE flat namespace, and `registeredToolNames` skips the
  // second claimant. The relational query above has no ORDER BY, so left alone
  // the winner varies from boot to boot — the same install could register today
  // and silently vanish tomorrow.
  //
  // Natives first, then the proxied definitions whose names the user chooses.
  // A reserved name is rejected at the write path now, so a fresh collision
  // can't be created; what this ordering settles is the installs that predate
  // that rule. It also matches how the channel runner attributes a call — it
  // seeds its map with native definition keys before any derived name — so the
  // tool that runs and the tool the usage row points at are the same one.
  // Ties break on id, which is uuidv7 and therefore creation-ordered.
  //
  // Disabled rows are dropped before any of that. A tool the owner turned off
  // keeps its row and its config — that is the whole point of the flag — but it
  // must not register, must not claim its name against another install, and
  // must not cost the model a schema on every turn.
  const orderedArtifactTools = artifact.artifactTools
    .filter(t => t.enabled)
    .sort((a, b) => {
      const aProxied = PROXIED_TOOL_KEYS.has(a.toolKey) ? 1 : 0;
      const bProxied = PROXIED_TOOL_KEYS.has(b.toolKey) ? 1 : 0;
      if (aProxied !== bProxied) return aProxied - bProxied;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  const activeVersionIds = orderedArtifactTools
    .filter(t => t.toolKey === utils.constants.TOOL_DEFINITION_KEY_CUSTOM_CODE)
    .map(t => parseCustomCodeConfig(t.config)?.activeVersionId)
    .filter((id): id is string => !!id);

  // `scriptName` rides along on the query that was already being made. It is
  // the dispatch-namespace name the active version's bundle was uploaded to,
  // and reading it here is what keeps the Postgres-first boot contract intact:
  // the name a call dispatches to is a column, exactly like the tool list beside
  // it, so the boot loop still never asks Cloudflare anything.
  const versionById = new Map<
    string,
    { tools: unknown; scriptName: string | null }
  >();
  const versionsStartedAt = Date.now();
  if (activeVersionIds.length > 0) {
    const versions = await dbInstance
      .select({
        id: db.schema.artifactToolVersion.id,
        tools: db.schema.artifactToolVersion.tools,
        scriptName: db.schema.artifactToolVersion.scriptName
      })
      .from(db.schema.artifactToolVersion)
      .where(inArray(db.schema.artifactToolVersion.id, activeVersionIds));
    for (const version of versions) {
      versionById.set(version.id, {
        tools: version.tools,
        scriptName: version.scriptName
      });
    }
  }
  const versionsMs = Date.now() - versionsStartedAt;

  // The organization's custom-tool budget for this period, loaded at most once
  // per request and only when something actually dispatches. An artifact whose
  // tools are all native never reads it: those cost one screened fetch from a
  // Worker we already pay for, and are not metered.
  let toolCallBudget: Promise<ToolCallBudget> | null = null;
  const loadToolCallBudget = (): Promise<ToolCallBudget> =>
    (toolCallBudget ??= db.plan.checkToolCallBudget(
      dbInstance,
      artifact.project.organizationId
    ));

  // The data tools come before every install: their names are reserved, and
  // a channel keeps the first 40 tools it is listed.
  const dataToolNames = loadedData
    ? registerDataTools(mcpServer, {
        loaded: loadedData,
        session: dataSession,
        tally: dataTally,
        dbInstance,
        bucket,
        artifactId: artifact.id,
        pendingRequests,
        registeredToolNames,
        deliversFiles
      })
    : [];

  for (const artifactTool of orderedArtifactTools) {
    // Resolved from the shipped catalog rather than a join. Null means the row
    // names a tool this build no longer offers — skip it, exactly as a missing
    // handler is skipped below, rather than failing the whole artifact.
    const toolDef = utils.describeCatalogTool(artifactTool.toolKey);
    if (!toolDef) continue;

    // `mcp-proxy` is a proxied definition: each installed row connects a remote
    // MCP server and registers one named tool per remote tool discovered at
    // configure-time (stored on metadata.discovery so boot needs no remote
    // round-trip). Only the actual tools/call below connects to the remote.
    if (toolDef.key === utils.constants.TOOL_DEFINITION_KEY_MCP_PROXY) {
      const proxyConfig = parseMcpProxyConfig(artifactTool.config);
      const discovery = parseMcpProxyDiscovery(artifactTool.metadata);
      if (!proxyConfig || !discovery) continue;

      const credentialId =
        proxyConfig.auth.kind !== utils.constants.MCP_PROXY_AUTH_KIND_NONE
          ? proxyConfig.auth.credentialId
          : undefined;
      const resolved = credentialId
        ? credentialById.get(credentialId)
        : undefined;
      const resolvedCredential = resolved
        ? {
            secret: resolved.accessToken,
            needsReauth: resolved.needsReauth === true
          }
        : null;

      const prefix = proxyConfig.prefix || 'mcp';
      // metadata.discovery holds the FULL set the remote exposes; config's
      // allowedTools is the enabled subset (absent/empty = all enabled).
      const allowedTools =
        proxyConfig.allowedTools && proxyConfig.allowedTools.length > 0
          ? new Set(proxyConfig.allowedTools)
          : null;

      for (const remoteTool of discovery.tools) {
        if (allowedTools && !allowedTools.has(remoteTool.name)) continue;
        // Remote tool names are untrusted; skip-and-log any that can't be safely
        // composed (bad charset, or the composite exceeds the tool-name limit).
        const localName = utils.buildProxyToolName(prefix, remoteTool.name);
        if (!localName) {
          console.warn(
            `Skipping proxied tool with unsafe name "${remoteTool.name}" (server ${prefix})`
          );
          continue;
        }
        if (registeredToolNames.has(localName)) continue;

        // Remote input schemas are untrusted too — a single malformed one must
        // not abort the whole artifact's MCP boot. Skip-and-log instead.
        let remoteSchema;
        try {
          remoteSchema = utils.jsonSchemaToZodShape(
            (remoteTool.inputSchema as JsonSchema) ?? {
              type: 'object',
              properties: {}
            }
          );
        } catch (error) {
          console.error(
            `Skipping proxied tool "${localName}" — invalid input schema`,
            error
          );
          continue;
        }

        // Remote tool descriptions are untrusted user content (the remote could
        // attempt prompt injection) — mark them so the model knows it's
        // third-party.
        const description = `[via ${prefix}] ${
          remoteTool.description || remoteTool.title || remoteTool.name
        }`;
        // The remote's read-only / destructive hints are its own claim, so
        // they're dropped unless the owner chose to trust this server: without
        // them the tool reads as "may change things", and a confirming session
        // asks before calling it. A tool the owner marked as only reading
        // reads as that either way. The channel runner decides the same way,
        // from the same helper.
        const annotations = utils.proxiedToolAnnotations(
          remoteTool.annotations,
          utils.proxiedToolTrust(proxyConfig, remoteTool.name)
        );

        try {
          mcpServer.registerTool(
            localName,
            {
              title: remoteTool.title || remoteTool.name,
              description,
              inputSchema: remoteSchema,
              ...(annotations ? { annotations } : {})
            },
            async args => {
              const startedAt = Date.now();
              const allowed = await allowProxyToolCall(c.env, artifactTool.id);
              if (!allowed) {
                const result = {
                  content: [
                    {
                      type: 'text' as const,
                      text: `Error: rate limit exceeded for "${localName}". Wait a moment before calling it again.`
                    }
                  ]
                };
                pendingRequests.push({
                  method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
                  toolName: localName,
                  artifactToolId: artifactTool.id,
                  input: args,
                  output: result,
                  latencyMs: Date.now() - startedAt,
                  errorMessage: 'rate limit exceeded'
                });
                return result;
              }
              try {
                const result = await executeMcpProxyCall(
                  proxyConfig,
                  remoteTool.name,
                  args,
                  resolvedCredential
                );
                pendingRequests.push({
                  method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
                  toolName: localName,
                  artifactToolId: artifactTool.id,
                  input: args,
                  output: result,
                  latencyMs: Date.now() - startedAt
                });
                return result;
              } catch (error) {
                // executeMcpProxyCall returns expected failures as text; this
                // only fires on an unexpected throw. Surface it as text too
                // (the tool convention) rather than throwing a protocol error.
                const message =
                  error instanceof Error ? error.message : String(error);
                const result = {
                  content: [
                    {
                      type: 'text' as const,
                      text: `Error: "${localName}" failed — ${message}`
                    }
                  ]
                };
                pendingRequests.push({
                  method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
                  toolName: localName,
                  artifactToolId: artifactTool.id,
                  input: args,
                  output: result,
                  latencyMs: Date.now() - startedAt,
                  errorMessage: message
                });
                return result;
              }
            }
          );
          registeredToolNames.set(localName, artifactTool.id);
        } catch (error) {
          console.error(
            `Failed to register proxied tool "${localName}"`,
            error
          );
        }
      }

      // Remote resources are opt-in: only those whose uri is in allowedResources
      // register (absent/empty = none, matching the UI's default-off toggles).
      // Each read forwards to the remote at call time.
      const allowedResources =
        proxyConfig.allowedResources && proxyConfig.allowedResources.length > 0
          ? new Set(proxyConfig.allowedResources)
          : null;
      if (allowedResources) {
        for (const remoteResource of discovery.resources || []) {
          if (!allowedResources.has(remoteResource.uri)) continue;
          if (registeredResourceUris.has(remoteResource.uri)) continue;
          registeredResourceUris.add(remoteResource.uri);

          try {
            mcpServer.registerResource(
              `${prefix}: ${
                remoteResource.name ||
                remoteResource.title ||
                remoteResource.uri
              }`,
              remoteResource.uri,
              {
                title: remoteResource.title || remoteResource.name,
                description: remoteResource.description
                  ? `[via ${prefix}] ${remoteResource.description}`
                  : `[via ${prefix}]`,
                mimeType: remoteResource.mimeType || undefined
              },
              async (uri: URL) => {
                const startedAt = Date.now();
                const allowed = await allowProxyToolCall(
                  c.env,
                  artifactTool.id
                );
                if (!allowed) {
                  throw new Error(
                    `rate limit exceeded for "${prefix}". Wait a moment before trying again.`
                  );
                }
                try {
                  // Read in full (it may be sent on as a file elsewhere), but
                  // what goes back to the model is the remote's text, so each
                  // text part is labelled.
                  const result = {
                    contents: utils.labelResourceContents(
                      (
                        await executeMcpProxyResourceRead(
                          proxyConfig,
                          uri.toString(),
                          resolvedCredential
                        )
                      ).contents
                    ).contents
                  };
                  pendingRequests.push({
                    method: utils.constants.MCP_REQUEST_METHOD_RESOURCES_READ,
                    resourceUri: uri.toString(),
                    artifactToolId: artifactTool.id,
                    input: { uri: uri.toString() },
                    output: result,
                    latencyMs: Date.now() - startedAt,
                    untrusted: true
                  });
                  if (!channelTrust) await markSessionUntrusted();
                  return result;
                } catch (error) {
                  pendingRequests.push({
                    method: utils.constants.MCP_REQUEST_METHOD_RESOURCES_READ,
                    resourceUri: uri.toString(),
                    artifactToolId: artifactTool.id,
                    input: { uri: uri.toString() },
                    output: null,
                    latencyMs: Date.now() - startedAt,
                    errorMessage:
                      error instanceof Error ? error.message : String(error)
                  });
                  throw error;
                }
              }
            );
          } catch (error) {
            console.error(
              `Failed to register proxied resource "${remoteResource.uri}"`,
              error
            );
          }
        }
      }

      // Remote prompts are opt-in the same way. Their argument schema is built
      // from the discovered `arguments` (MCP prompt args are strings). Names and
      // schemas are untrusted, so each registration is guarded individually.
      const allowedPrompts =
        proxyConfig.allowedPrompts && proxyConfig.allowedPrompts.length > 0
          ? new Set(proxyConfig.allowedPrompts)
          : null;
      if (allowedPrompts) {
        for (const remotePrompt of discovery.prompts || []) {
          if (!allowedPrompts.has(remotePrompt.name)) continue;
          const localName = utils.buildProxyToolName(prefix, remotePrompt.name);
          if (!localName) {
            console.warn(
              `Skipping proxied prompt with unsafe name "${remotePrompt.name}" (server ${prefix})`
            );
            continue;
          }
          if (registeredPromptNames.has(localName)) continue;

          let argsSchema;
          try {
            argsSchema = utils.jsonSchemaToZodShape({
              type: 'object',
              properties: Object.fromEntries(
                (remotePrompt.arguments || []).map(a => [
                  a.name,
                  { type: 'string', description: a.description }
                ])
              ),
              required: (remotePrompt.arguments || [])
                .filter(a => a.required)
                .map(a => a.name)
            } as JsonSchema);
          } catch (error) {
            console.error(
              `Skipping proxied prompt "${localName}" — invalid arguments`,
              error
            );
            continue;
          }

          try {
            mcpServer.registerPrompt(
              localName,
              {
                title: remotePrompt.title || remotePrompt.name,
                description: remotePrompt.description
                  ? `[via ${prefix}] ${remotePrompt.description}`
                  : `[via ${prefix}]`,
                argsSchema
              },
              async args => {
                const startedAt = Date.now();
                const allowed = await allowProxyToolCall(
                  c.env,
                  artifactTool.id
                );
                if (!allowed) {
                  throw new Error(
                    `rate limit exceeded for "${localName}". Wait a moment before trying again.`
                  );
                }
                try {
                  const result = await executeMcpProxyPromptGet(
                    proxyConfig,
                    remotePrompt.name,
                    args,
                    resolvedCredential
                  );
                  // Sent unlabelled, since the user invoked this prompt, but
                  // still the remote's words: the session has read outside
                  // content.
                  pendingRequests.push({
                    method: utils.constants.MCP_REQUEST_METHOD_PROMPTS_GET,
                    promptId: localName,
                    artifactToolId: artifactTool.id,
                    input: args,
                    output: result,
                    latencyMs: Date.now() - startedAt,
                    untrusted: true
                  });
                  if (!channelTrust) await markSessionUntrusted();
                  return result;
                } catch (error) {
                  pendingRequests.push({
                    method: utils.constants.MCP_REQUEST_METHOD_PROMPTS_GET,
                    promptId: localName,
                    artifactToolId: artifactTool.id,
                    input: args,
                    output: null,
                    latencyMs: Date.now() - startedAt,
                    errorMessage:
                      error instanceof Error ? error.message : String(error)
                  });
                  throw error;
                }
              }
            );
            registeredPromptNames.add(localName);
            const proxyTitle = remotePrompt.title || remotePrompt.name;
            const proxySlug = utils.slugifyTitle(proxyTitle);
            promptInventory.push({
              name: localName,
              title: proxyTitle,
              description: remotePrompt.description || undefined,
              source: 'mcp-proxy',
              command: proxySlug ? `/${proxySlug}` : null,
              arguments: (remotePrompt.arguments || []).map(a => ({
                name: a.name,
                description: a.description,
                required: a.required === true
              }))
            });
          } catch (error) {
            console.error(
              `Failed to register proxied prompt "${localName}"`,
              error
            );
          }
        }
      }

      continue;
    }

    // `custom-code` is the third proxied definition, and the only one whose
    // behaviour is user code: one row per artifact, one script in the dispatch
    // namespace, and one named tool per entry in the active version's manifest.
    if (toolDef.key === utils.constants.TOOL_DEFINITION_KEY_CUSTOM_CODE) {
      const codeConfig = parseCustomCodeConfig(artifactTool.config);
      // No published version yet is the ordinary state of a freshly installed
      // tool, not an error — the artifact simply contributes no tools.
      if (!codeConfig?.activeVersionId) continue;
      const activeVersionId = codeConfig.activeVersionId;
      const activeVersion = versionById.get(activeVersionId);
      if (!activeVersion) continue;
      const versionTools = activeVersion.tools;

      // A version published before script names were recorded has none, and its
      // bundle really is sitting under the legacy derived name. Falling back is
      // what keeps it serving: a version that stopped registering because a rule
      // tightened underneath it is a failure invisible to whoever owns it.
      const scriptName =
        activeVersion.scriptName ?? utils.customCodeScriptName(artifact.id);

      // The enabled subset, absent/empty meaning all of them — read exactly the
      // way the mcp-proxy branch above reads its own allow-list. A tool turned
      // off here doesn't register, so it costs the model no schema and claims no
      // name, while the code that implements it stays deployed and one config
      // edit away from coming back.
      const allowedCodeTools =
        codeConfig.allowedTools && codeConfig.allowedTools.length > 0
          ? new Set(codeConfig.allowedTools)
          : null;

      for (const entry of parseCustomCodeTools(versionTools)) {
        if (allowedCodeTools && !allowedCodeTools.has(entry.name)) continue;
        // Deployed for triggers only: never offered to the assistant.
        if (entry.expose === false) continue;
        if (registeredToolNames.has(entry.name)) continue;

        // Schemas were compiled once at upload time, so a failure here means the
        // row changed underneath us. Skip-and-log rather than abort, the same
        // way a malformed proxied schema is handled.
        let inputSchema;
        let outputSchema;
        try {
          inputSchema = utils.jsonSchemaToZodShape(
            (entry.inputSchema as JsonSchema) ?? {
              type: 'object',
              properties: {}
            }
          );
          outputSchema = entry.outputSchema
            ? utils.jsonSchemaToZodShape(entry.outputSchema as JsonSchema)
            : undefined;
        } catch (error) {
          console.error(
            `Skipping custom tool "${entry.name}" — invalid schema`,
            error
          );
          continue;
        }

        try {
          mcpServer.registerTool(
            entry.name,
            {
              title: entry.title || entry.name,
              description: entry.description || entry.name,
              inputSchema,
              ...(outputSchema ? { outputSchema } : {}),
              // From the author's manifest. Undeclared means "may change
              // things", so a confirming channel asks before calling it.
              ...(entry.annotations ? { annotations: entry.annotations } : {})
            },
            async args => {
              const startedAt = Date.now();
              const allowed = await allowProxyToolCall(c.env, artifactTool.id);
              if (!allowed) {
                const result = {
                  content: [
                    {
                      type: 'text' as const,
                      text: `Error: rate limit exceeded for "${entry.name}". Wait a moment before calling it again.`
                    }
                  ],
                  isError: true
                };
                pendingRequests.push({
                  method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
                  toolName: entry.name,
                  artifactToolId: artifactTool.id,
                  input: args,
                  output: result,
                  latencyMs: Date.now() - startedAt,
                  errorMessage: 'rate limit exceeded'
                });
                return result;
              }

              // The abuse backstop, checked here rather than at registration:
              // a tool that vanishes from tools/list is a failure its owner
              // cannot see, while a tool that answers with the reason is one
              // they can act on. Crossing the INCLUDED allowance changes what a
              // call costs and never reaches this branch — only the hard cap
              // stops anything.
              const budget = await loadToolCallBudget();
              if (!budget.allowed) {
                const result = {
                  content: [
                    {
                      type: 'text' as const,
                      text:
                        budget.plan === utils.constants.PLAN_FREE
                          ? `Error: this organization has used its ${budget.hardCap?.toLocaleString('en-US')} monthly custom tool calls without Pro. Start Pro to keep "${entry.name}" running.`
                          : `Error: this organization has reached its monthly limit of ${budget.hardCap?.toLocaleString('en-US')} custom tool calls. Contact support to raise it.`
                    }
                  ],
                  isError: true
                };
                pendingRequests.push({
                  method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
                  toolName: entry.name,
                  artifactToolId: artifactTool.id,
                  input: args,
                  output: result,
                  latencyMs: Date.now() - startedAt,
                  errorMessage: 'custom tool call cap reached'
                });
                return result;
              }

              const { result, logs, dispatched } = await executeCustomCodeCall(
                c.env.DISPATCH,
                codeConfig,
                {
                  artifactId: artifact.id,
                  versionId: activeVersionId,
                  scriptName,
                  toolName: entry.name,
                  args,
                  ...(channelCustomerId
                    ? {
                        participantId: channelCustomerId,
                        origin: await loadCustomerOrigin()
                      }
                    : {}),
                  ...(channelTeamMemberId
                    ? { teamMemberId: channelTeamMemberId }
                    : {}),
                  ...(channelCustomerId || channelTeamMemberId
                    ? { person: await loadChatPerson() }
                    : {})
                },
                utils.getEnv(c, utils.constants.CUSTOM_CODE_TOKEN_SECRET_ENV)
              );

              // A tool that declares an outputSchema must return
              // structuredContent or be marked as an error — the SDK refuses to
              // serialize the result otherwise, which would turn a user's bad
              // return value into a protocol failure for the whole call.
              const checked =
                outputSchema && !result.structuredContent && !result.isError
                  ? {
                      ...result,
                      isError: true,
                      content: [
                        {
                          type: 'text' as const,
                          text: `Error: "${entry.name}" declares an output schema but did not return an object.`
                        }
                      ]
                    }
                  : result;
              // Without a declared output schema the structured copy is
              // optional, and it can't carry the label the text gets — some
              // clients hand the model that copy instead of the text. The text
              // already holds the same JSON, so only the labelled text goes
              // back.
              const shaped = labelOwnResult(
                outputSchema
                  ? checked
                  : { ...checked, structuredContent: undefined },
                entry.name
              );

              pendingRequests.push({
                method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
                toolName: entry.name,
                artifactToolId: artifactTool.id,
                // What the org is billed for: a dispatch that reached the
                // isolate. A tool that threw or timed out still spent it — the
                // alternative makes failing the cheap way to buy compute — while
                // a script that was never deployed spent nothing.
                customCodeCall: dispatched,
                input: args,
                // ctx.log() output is recorded alongside the result rather than
                // returned to the model: it is the author's debugging channel
                // (and what the test panel reads), not something the model
                // should have to read past.
                output: logs.length > 0 ? { ...shaped, logs } : shaped,
                latencyMs: Date.now() - startedAt,
                errorMessage: shaped.isError
                  ? shaped.content[0]?.text
                  : undefined
              });

              return shaped;
            }
          );
          registeredToolNames.set(entry.name, artifactTool.id);
        } catch (error) {
          console.error(
            `Failed to register custom tool "${entry.name}"`,
            error
          );
        }
      }

      continue;
    }

    // `http-endpoint` is a proxied definition: each installed row registers one
    // named tool derived from its config, dispatched against a user HTTP API.
    if (toolDef.key === utils.constants.TOOL_DEFINITION_KEY_HTTP_ENDPOINT) {
      const endpointConfig = parseHttpEndpointConfig(artifactTool.config);
      if (!endpointConfig) continue;
      if (registeredToolNames.has(endpointConfig.name)) continue;
      registeredToolNames.set(endpointConfig.name, artifactTool.id);

      const endpointSchema = utils.jsonSchemaToZodShape(
        endpointConfig.inputSchema as JsonSchema
      );
      // Optional and absent on every endpoint that predates it. Declaring one
      // is what turns a JSON response into structuredContent for the client.
      let endpointOutputSchema:
        ReturnType<typeof utils.jsonSchemaToZodShape> | undefined;
      try {
        endpointOutputSchema = endpointConfig.outputSchema
          ? utils.jsonSchemaToZodShape(
              endpointConfig.outputSchema as JsonSchema
            )
          : undefined;
      } catch (error) {
        // Skip-and-log the schema, not the tool: an endpoint whose output
        // schema no longer compiles should keep answering as text rather than
        // disappear from the customer's server.
        console.error(
          `Ignoring the output schema on "${endpointConfig.name}" — it no longer compiles`,
          error
        );
      }
      const credentialId =
        endpointConfig.auth.kind !==
        utils.constants.HTTP_ENDPOINT_AUTH_KIND_NONE
          ? endpointConfig.auth.credentialId
          : undefined;
      const resolved = credentialId
        ? credentialById.get(credentialId)
        : undefined;
      const resolvedCredential = resolved
        ? {
            secret: resolved.accessToken,
            needsReauth: resolved.needsReauth === true
          }
        : null;

      mcpServer.registerTool(
        endpointConfig.name,
        {
          title: endpointConfig.title,
          description: endpointConfig.description,
          inputSchema: endpointSchema,
          ...(endpointOutputSchema
            ? { outputSchema: endpointOutputSchema }
            : {}),
          // What the owner says the endpoint does. Left unsaid, the method is
          // the only thing known: a GET or HEAD reads, and anything else is
          // treated as a change the owner may want confirmed, since there's
          // no way to tell a POST that searches from one that charges a card.
          annotations: {
            ...utils.annotationsForEffect(
              endpointConfig.effect ??
                (isReadMethod(endpointConfig.method) ? 'read' : 'sensitive')
            ),
            openWorldHint: true
          }
        },
        async args => {
          const startedAt = Date.now();
          // Per-tool rate limit: stop the model from hammering one customer
          // backend in a tight loop. Keyed by artifactTool.id so each endpoint
          // has its own budget.
          const allowed = await allowProxyToolCall(c.env, artifactTool.id);
          if (!allowed) {
            const result = {
              content: [
                {
                  type: 'text' as const,
                  text: `Error: rate limit exceeded for "${endpointConfig.name}". Wait a moment before calling it again.`
                }
              ]
            };
            pendingRequests.push({
              method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
              toolName: endpointConfig.name,
              artifactToolId: artifactTool.id,
              input: args,
              output: result,
              latencyMs: Date.now() - startedAt,
              errorMessage: 'rate limit exceeded'
            });
            return result;
          }
          try {
            const result = await executeHttpEndpoint(
              endpointConfig,
              args,
              resolvedCredential
            );

            // Same trap as custom-code: a tool that declares an outputSchema
            // must return structuredContent or be marked as an error, or the
            // MCP SDK refuses to serialize its own result — turning a response
            // that didn't match into a protocol failure for the whole call.
            // Most often it means the endpoint answered with text, or with an
            // array, where the schema promised an object.
            const checked =
              endpointOutputSchema &&
              !result.structuredContent &&
              !result.isError
                ? {
                    ...result,
                    isError: true,
                    content: [
                      {
                        type: 'text' as const,
                        text: `Error: "${endpointConfig.name}" declares an output schema but the response was not a JSON object.`
                      }
                    ]
                  }
                : result;
            const shaped = labelOwnResult(checked, endpointConfig.name);

            pendingRequests.push({
              method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
              toolName: endpointConfig.name,
              artifactToolId: artifactTool.id,
              input: args,
              output: shaped,
              latencyMs: Date.now() - startedAt,
              errorMessage: shaped.isError ? shaped.content[0]?.text : undefined
            });
            return shaped;
          } catch (error) {
            // executeHttpEndpoint returns expected failures as text; this only
            // fires on an unexpected throw. Surface it as text too (the tool
            // convention) rather than throwing a protocol error.
            const message =
              error instanceof Error ? error.message : String(error);
            const result = {
              content: [
                {
                  type: 'text' as const,
                  text: `Error: "${endpointConfig.name}" failed — ${message}`
                }
              ]
            };
            pendingRequests.push({
              method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
              toolName: endpointConfig.name,
              artifactToolId: artifactTool.id,
              input: args,
              output: result,
              latencyMs: Date.now() - startedAt,
              errorMessage: message
            });
            return result;
          }
        }
      );

      continue;
    }

    const handler = toolRegistry.get(toolDef.key);
    if (!handler) continue;
    if (signedInUser && handler.channelBotsOnly) continue;
    if (registeredToolNames.has(toolDef.key)) continue;
    registeredToolNames.set(toolDef.key, artifactTool.id);

    const schema = utils.jsonSchemaToZodShape(handler.schema);
    // Native tools may declare structured output too. None do yet — they return
    // prose — but the plumbing is the same one custom code uses, so keeping a
    // single path means a native tool can opt in without touching this loop.
    const nativeOutputSchema = handler.outputSchema
      ? utils.jsonSchemaToZodShape(handler.outputSchema)
      : undefined;
    const toolConfig = (artifactTool.config as Record<string, unknown>) || {};
    const provider = toolDef.group.provider;
    const toolCredentials = provider
      ? refreshedCredentials
          .filter(cred => cred.provider === provider)
          .map(cred => ({
            provider: cred.provider,
            accessToken: cred.accessToken,
            refreshToken: cred.refreshToken,
            expiresAt: cred.expiresAt,
            scopes: cred.scopes,
            needsReauth: cred.needsReauth === true,
            id: cred.id,
            metadata: cred.metadata
          }))
      : [];
    const reauthRequired =
      provider &&
      toolCredentials.length > 0 &&
      toolCredentials.every(cred => cred.needsReauth);
    // Only expired tokens are left because renewing them failed just now.
    // Saying so beats the vendor's "invalid credentials", which reads as a
    // broken connection to the model and the person it tells.
    const refreshFailed =
      !reauthRequired &&
      provider &&
      toolCredentials.length > 0 &&
      refreshedCredentials
        .filter(cred => cred.provider === provider)
        .every(cred => cred.needsReauth || cred.refreshFailed);
    const providerCredentials = refreshedCredentials.filter(
      cred => cred.provider === provider
    );
    const refreshUnavailable =
      refreshFailed &&
      providerCredentials.some(cred => cred.refreshUnavailable);

    mcpServer.registerTool(
      toolDef.key,
      {
        title: toolDef.title || handler.title,
        // The handler's description is the one written for the model — when to
        // call the tool, what to pass, how to cite what it returns. The
        // catalog's is a one-line card caption for the dashboard, and sending
        // it instead left every native tool without its guidance.
        description:
          (signedInUser && handler.clientDescription) ||
          handler.description ||
          toolDef.description ||
          undefined,
        inputSchema: schema,
        ...(nativeOutputSchema ? { outputSchema: nativeOutputSchema } : {}),
        // Clients may use these to ask before a destructive call; the channel
        // runner reads destructiveHint to do the same when the org asks it to.
        ...(toolDef.annotations ? { annotations: toolDef.annotations } : {})
      },
      async args => {
        const startedAt = Date.now();
        if (reauthRequired) {
          const result = {
            content: [
              {
                type: 'text' as const,
                text: `Error: ${provider} credential needs to be re-authorized. Open the Tools page and re-link ${provider}.`
              }
            ]
          };
          pendingRequests.push({
            method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
            toolName: toolDef.key,
            artifactToolId: artifactTool.id,
            input: args,
            output: result,
            latencyMs: Date.now() - startedAt,
            errorMessage: `${provider} credential needs re-authorization`
          });
          return result;
        }
        if (refreshFailed) {
          const result = {
            content: [
              {
                type: 'text' as const,
                text: refreshUnavailable
                  ? `Error: the ${provider} connection has expired and this server can't renew it. Nothing was done. Connect ${provider} again on the Tools page.`
                  : `Error: the ${provider} connection could not be renewed just now. Nothing was done; try again in a moment.`
              }
            ]
          };
          pendingRequests.push({
            method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
            toolName: toolDef.key,
            artifactToolId: artifactTool.id,
            input: args,
            output: result,
            latencyMs: Date.now() - startedAt,
            errorMessage: `${provider} credential refresh failed`
          });
          return result;
        }
        try {
          const result = await handler.handler(args, {
            config: toolConfig,
            credentials: toolCredentials,
            resources: exposedResources,
            prompts: promptInventory,
            channelPlatform,
            deliversFiles,
            bucket,
            env: c.env,
            db: dbInstance,
            artifactId: artifact.id,
            embedQuery: (text: string) => generateEmbedding(c, text),
            rerank: evalRerankOverride(c, authContext?.kind)
          });
          pendingRequests.push({
            method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
            toolName: toolDef.key,
            artifactToolId: artifactTool.id,
            input: args,
            output: result,
            latencyMs: Date.now() - startedAt,
            errorMessage: toolResultError(result)
          });
          return result;
        } catch (error) {
          pendingRequests.push({
            method: utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL,
            toolName: toolDef.key,
            artifactToolId: artifactTool.id,
            input: args,
            output: null,
            latencyMs: Date.now() - startedAt,
            errorMessage: error instanceof Error ? error.message : String(error)
          });
          throw error;
        }
      }
    );
  }

  await mcpServer.connect(transport);

  const bodyOnly = collectBodyOnlyRequests(messages);

  const handleStartedAt = Date.now();
  const response = await transport.handleRequest(c, parsedBody);

  // One line per request: what assembling this server cost next to the work
  // the request asked for. The server is rebuilt on every request — initialize
  // and tools/list included — so bootMs is paid by each of them.
  //
  // Only waits are timed. A Worker's clock stands still during CPU work, so
  // registering the tools reads as 0 however long it takes; the CPU a request
  // spent is the invocation log's cpuTime. That log's wallTime also counts the
  // usage writes below, which run after the response has gone out.
  console.log(
    JSON.stringify({
      event: 'mcp.boot',
      artifactId: artifact.id,
      methods: messages.map(m => m.method).filter(Boolean),
      bootMs: loadMs + credentialsMs + versionsMs,
      loadMs,
      credentialsMs,
      dataMs,
      dataTools: dataToolNames.length,
      versionsMs,
      handleMs: Date.now() - handleStartedAt,
      resources: bootResources ? bootResources.length : null,
      tools: registeredToolNames.size,
      credentials: artifact.artifactCredentials.length
    })
  );

  const rejected = await collectRejectedToolCalls(
    messages,
    response,
    registeredToolNames
  );

  // Drop notifications (no `id`) and ping if nothing actually happened.
  const allRequests: PendingRequest[] = [
    ...bodyOnly,
    ...pendingRequests,
    ...rejected
  ];
  // Rows the database read and wrote for this request, into the org's
  // meters, whoever the caller was.
  if (loadedData && dataTally.requests > 0) {
    c.executionCtx.waitUntil(
      db.data
        .recordDataUsage(
          dbInstance,
          loadedData.opened.row.organizationId,
          loadedData.opened.row.id,
          dataTally
        )
        .catch(error => console.error('data-usage-record-failed', error))
    );
  }

  if (allRequests.length === 0) return response;

  c.executionCtx.waitUntil(
    (async () => {
      try {
        const session = await upsertSession(dbInstance, sessionInput);
        await flushRequests(
          dbInstance,
          session.id,
          artifact.id,
          artifact.project.organizationId,
          allRequests,
          {
            userId: jwtUserId ?? null,
            clientName: client.name,
            viaChannel: channelIdHeader != null
          }
        );
      } catch (error) {
        console.error('Failed to record MCP usage', error);
      }
    })()
  );

  return response;
};

const health = async (c: Context<AppEnv>) => {
  return c.json({ status: 'ok' });
};

export const MCPController = {
  business,
  health
};

// The search eval's per-request reranker setting, honoured only on an
// internal-secret request; undefined leaves the default.
const evalRerankOverride = (
  c: Context<AppEnv>,
  authKind: string | undefined
): boolean | undefined => {
  if (authKind !== utils.constants.MCP_AUTH_KIND_INTERNAL) return undefined;
  const value = c.req.header(utils.constants.MCP_EVAL_RERANK_HEADER);
  return value === 'on' ? true : value === 'off' ? false : undefined;
};

// Whether this request reads the artifact's resource list: a resources/* or
// completion call, or a native tool flagged `usesResources`. A request with no
// readable JSON-RPC body (a GET, an unparseable POST) loads it, as before.
const requestNeedsResources = (
  messages: ReturnType<typeof parseJsonRpcMessages>
): boolean => {
  if (messages.length === 0) return true;
  return messages.some(message => {
    if (
      message.method.startsWith('resources/') ||
      message.method === 'completion/complete'
    ) {
      return true;
    }
    if (message.method !== utils.constants.MCP_REQUEST_METHOD_TOOLS_CALL) {
      return false;
    }
    const name = (message.params as { name?: unknown } | undefined)?.name;
    return typeof name === 'string' && !!toolRegistry.get(name)?.usesResources;
  });
};
