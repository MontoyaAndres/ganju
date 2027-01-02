import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { utils } from '@ganju/utils';
import { utils as dbUtils } from '@ganju/db';

import {
  BuilderController,
  UserController,
  ArtifactController,
  InvitationController,
  MemberController,
  OrganizationController,
  OrganizationLlmController,
  AccessTokenController,
  ProjectController,
  ObservabilityController,
  OAuthController,
  CatalogController,
  ChannelController,
  WhatsappTemplateController,
  BroadcastController,
  WhatsappSignupController,
  MetaCallbackController,
  InstagramController,
  MessengerController,
  ChannelFileLinkController,
  GoogleDriveController,
  GoogleCalendarController,
  CalcomController,
  OneDriveController,
  WellKnownController,
  ContactController,
  BillingController,
  ContainmentController,
  ToolApprovalController,
  DataController,
  DataEmailController,
  DataAbandonedController,
  runAbandonedExportExpiry
} from './controllers';
import {
  UserMiddleware,
  rateLimit,
  clientIp,
  authClientKey
} from './middleware';
import {
  DATA_API_BASE,
  DATA_API_ROUTES,
  dataOpenApi
} from '@ganju/utils/dataApi';
import {
  createAuth,
  ensureMcpResource,
  runOverageMetering,
  runRetentionPurge,
  runResourceSync,
  runCustomCodeScriptSweep,
  runDataPurge,
  runErasures,
  runErrorAlerts,
  runToolCallAlerts,
  runWhatsappTemplateSync,
  runDataIndexAdvice,
  runAbandonedDatabases
} from './utils';
import { runBuilderHealthAlerts } from './controllers/builder/health';
import { runChannelProblemAlerts } from './utils/channelProblems';
import { runCommentPrune } from './utils/commentPrune';
import {
  abandonBatch,
  abandonRun,
  runBroadcastTick,
  sendBatch,
  startRun,
  type BroadcastJob
} from './utils/broadcasts';

// The queue drops a message after its retries: before that, on this
// attempt, what it carried is marked failed so its run can end.
const BROADCAST_LAST_ATTEMPT = 3;
const BROADCAST_GAVE_UP =
  'It could not be sent after several tries. Send it again.';

// A broadcast's start, or one batch of its recipients, per message. A
// failure retries it; only recipients still waiting are sent.
const handleBroadcastBatch = async (
  batch: MessageBatch<BroadcastJob>,
  env: Bindings
) => {
  for (const message of batch.messages) {
    const job = message.body;
    try {
      if (job.kind === 'start') await startRun({ env }, job.runId);
      else await sendBatch({ env }, job, message.attempts);
      message.ack();
    } catch (error) {
      console.error('broadcast-job-failed', job.runId, error);
      if (message.attempts < BROADCAST_LAST_ATTEMPT) {
        message.retry({ delaySeconds: 30 });
        continue;
      }
      try {
        if (job.kind === 'start') {
          await abandonRun({ env }, job.runId, BROADCAST_GAVE_UP);
        } else {
          await abandonBatch({ env }, job, BROADCAST_GAVE_UP);
        }
        message.ack();
      } catch {
        // Still failing: the minute's sweep ends the run later.
        message.retry({ delaySeconds: 60 });
      }
    }
  }
};
import { runFreePlanNotices } from './utils/noPlanNotice';
import {
  handleIndexBatch,
  handleCrawlDiscoverBatch,
  handleCrawlPageBatch,
  handleGdriveDiscoverBatch,
  handleGdriveFileBatch,
  handleOnedriveDiscoverBatch,
  handleOnedriveFileBatch,
  handleDataTriggerBatch
} from './queue';

// types
import type { AppEnv, Bindings } from './types';
import type { DataApiRouteId } from '@ganju/utils/dataApi';
import type {
  ExecutionContext,
  MessageBatch,
  ScheduledController
} from '@cloudflare/workers-types';
import type {
  IndexJob,
  CrawlDiscoverJob,
  PageJob,
  GdriveDiscoverJob,
  GdriveFileJob,
  OnedriveDiscoverJob,
  OnedriveFileJob,
  DataTriggerJob
} from './queue';

const app = new Hono<AppEnv>();

app
  .use(
    '*',
    cors({
      origin: (origin, c) => {
        // OAuth discovery + protocol endpoints are reached by any MCP client,
        // including browser-based ones (e.g. the MCP Inspector).
        const path = c.req.path;
        if (
          path.startsWith('/.well-known/') ||
          path.startsWith('/auth/oauth2/') ||
          // Public contact form lives on the marketing site (a different origin
          // from the app), so it can't use the NEXT_PUBLIC_WEB_URL check below.
          path === '/contact'
        ) {
          return origin ?? '*';
        }
        return origin === utils.getEnv(c, 'NEXT_PUBLIC_WEB_URL')
          ? origin
          : null;
      },
      credentials: true,
      allowHeaders: [
        'Content-Type',
        'User-Agent',
        'x-file-name',
        'Authorization',
        'mcp-protocol-version'
      ],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
    })
  )
  .onError(async (error, c) => {
    const { status, body } = await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API
    });
    return c.json(body, status);
  })

  // OAuth discovery — advertises the @better-auth/oauth-provider endpoints at the
  // origin root so MCP clients (Claude Code, MCP Inspector) can discover them.
  .get(
    '/.well-known/oauth-authorization-server',
    WellKnownController.authorizationServerMetadata
  )
  .get(
    '/.well-known/openid-configuration',
    WellKnownController.authorizationServerMetadata
  )

  // Auth controller
  .on(
    ['GET', 'POST'],
    '/auth/*',
    rateLimit({
      binding: 'AUTH_RATE_LIMITER',
      key: authClientKey,
      message: 'Too many authentication requests. Please wait a minute.'
    }),
    async c => {
      await ensureMcpResource(c);
      return createAuth(c).handler(c.req.raw);
    }
  )
  .get('/me', UserMiddleware.verify, c => {
    const user = c.get('user');
    return c.json({ user });
  })

  // Invitation controller — invitee-facing (matched to the caller by email)
  .get('/invitation', UserMiddleware.verify, InvitationController.listMine)
  .post(
    '/invitation/:invitationId/respond',
    UserMiddleware.verify,
    InvitationController.respond
  )
  // Public — the email landing page resolves an invitation by its token
  .get('/invitation/token/:token', InvitationController.getByToken)

  // Public — marketing-site contact form posts here; emails the team inbox
  .post(
    '/contact',
    rateLimit({
      binding: 'CONTACT_RATE_LIMITER',
      key: clientIp,
      message:
        "Thanks — you've sent several messages. Please try again shortly."
    }),
    ContactController.create
  )

  // Billing webhook (public, verified by the Standard Webhooks headers)
  .post('/billing/webhook', BillingController.webhook)

  // Meta's app callbacks (public, verified by the signed_request)
  .post(
    '/meta/deauthorize',
    rateLimit({ binding: 'WEBHOOK_RATE_LIMITER', key: clientIp }),
    MetaCallbackController.deauthorize
  )
  .post(
    '/meta/data-deletion',
    rateLimit({ binding: 'WEBHOOK_RATE_LIMITER', key: clientIp }),
    MetaCallbackController.dataDeletion
  )
  .get('/meta/data-deletion/:code', MetaCallbackController.dataDeletionStatus)

  // Instagram: the sign-in's return (public, the signed state is the
  // authority) and the app's one webhook (signed by Meta).
  .get('/instagram/available', InstagramController.available)
  // Messenger (Facebook Login): the same, by Page.
  .get('/messenger/available', MessengerController.available)
  .get('/messenger/callback', MessengerController.connectCallback)
  .get('/messenger/webhook', MessengerController.webhookVerify)
  .post(
    '/messenger/webhook',
    rateLimit({ binding: 'WEBHOOK_RATE_LIMITER', key: clientIp }),
    MessengerController.webhook
  )
  .get('/instagram/callback', InstagramController.connectCallback)
  .get('/instagram/webhook', InstagramController.webhookVerify)
  .post(
    '/instagram/webhook',
    rateLimit({ binding: 'WEBHOOK_RATE_LIMITER', key: clientIp }),
    InstagramController.webhook
  )

  // A short-lived signed link to a Knowledge file, for platforms that only
  // take files by URL.
  .get('/channel-file/:token/:name', ChannelFileLinkController.serve)

  // The containment link a usage alert carries. Public, because the authority is
  // the signed token and whoever is on call may have no session on the device in
  // their hand — which is the situation it exists for. The GET only renders; the
  // POST is what acts, so a mail client prefetching the URL changes nothing.
  .get(
    `${utils.constants.CONTAINMENT_PATH}/:token`,
    ContainmentController.confirm
  )
  .post(
    `${utils.constants.CONTAINMENT_PATH}/:token`,
    ContainmentController.apply
  )

  // The links an email trigger's outside recipient gets: confirm, and
  // unsubscribe (also the one-click target). Public: the token is the
  // authority, and each GET only renders.
  .get('/data/email/confirm/:token', DataEmailController.showConfirm)
  .post('/data/email/confirm/:token', DataEmailController.confirm)
  .get('/data/email/unsubscribe/:token', DataEmailController.showUnsubscribe)
  .post('/data/email/unsubscribe/:token', DataEmailController.unsubscribe)

  // Internal: scripts/delete-data-database.mjs, for a database of an org that
  // stayed on Free past its notices (guarded by internal secret).
  .post(
    '/internal/data/database/:databaseId/abandoned/export',
    DataAbandonedController.startExport
  )
  .get(
    '/internal/data/database/:databaseId/abandoned/export/:exportId',
    DataAbandonedController.exportStatus
  )
  .post(
    '/internal/data/database/:databaseId/abandoned/delete',
    DataAbandonedController.remove
  )

  // An MCP client's sensitive call, held for its user's own yes after the
  // session read outside content. The controller also requires a dashboard
  // session, so neither token kind the middleware accepts can answer it.
  .get(
    `${utils.constants.TOOL_APPROVAL_PATH}/:approvalId`,
    UserMiddleware.verify,
    ToolApprovalController.get
  )
  .post(
    `${utils.constants.TOOL_APPROVAL_PATH}/:approvalId`,
    UserMiddleware.verify,
    ToolApprovalController.decide
  )

  // User controller
  .post('/user/avatar', UserMiddleware.verify, UserController.uploadAvatar)
  .get('/user/:userId/avatar/:filename', UserController.downloadAvatar)
  // Consent proof (Decreto 1377 art. 5) — signup acceptance is recorded by the
  // better-auth hook; these cover reading status and re-accepting a new version.
  .get('/user/consent', UserMiddleware.verify, UserController.getConsent)
  .post('/user/consent', UserMiddleware.verify, UserController.acceptConsent)
  // Data subject rights: access/portability, and erasure.
  .get('/user/export', UserMiddleware.verify, UserController.exportData)
  .delete('/user', UserMiddleware.verify, UserController.remove)

  // Organization controller
  .get('/organization', UserMiddleware.verify, OrganizationController.list)
  .post('/organization', UserMiddleware.verify, OrganizationController.create)
  .put(
    '/organization/:organizationId',
    UserMiddleware.verify,
    OrganizationController.update
  )
  .get(
    '/organization/:organizationId',
    UserMiddleware.verify,
    OrganizationController.get
  )
  .delete(
    '/organization/:organizationId',
    UserMiddleware.verify,
    OrganizationController.remove
  )

  // Billing controller
  .get(
    '/organization/:organizationId/plan',
    UserMiddleware.verify,
    BillingController.getPlan
  )
  .get(
    '/organization/:organizationId/billing',
    UserMiddleware.verify,
    BillingController.getStatus
  )
  .post(
    '/organization/:organizationId/billing/checkout',
    UserMiddleware.verify,
    BillingController.createCheckout
  )
  .post(
    '/organization/:organizationId/billing/portal',
    UserMiddleware.verify,
    BillingController.createPortal
  )
  .post(
    '/organization/:organizationId/billing/end-trial',
    UserMiddleware.verify,
    BillingController.endTrial
  )
  .put(
    '/organization/:organizationId/builder/settings',
    UserMiddleware.verify,
    BuilderController.updateSettings
  )

  // Organization invitation controller
  .get(
    '/organization/:organizationId/invitation',
    UserMiddleware.verify,
    InvitationController.listForOrganization
  )
  .post(
    '/organization/:organizationId/invitation',
    UserMiddleware.verify,
    InvitationController.createForOrganization
  )
  .delete(
    '/organization/:organizationId/invitation/:invitationId',
    UserMiddleware.verify,
    InvitationController.removeForOrganization
  )

  // Organization member controller
  .get(
    '/organization/:organizationId/member',
    UserMiddleware.verify,
    MemberController.listForOrganization
  )
  .delete(
    '/organization/:organizationId/member/:memberUserId',
    UserMiddleware.verify,
    MemberController.removeForOrganization
  )

  // Project controller
  .post(
    '/organization/:organizationId/project',
    UserMiddleware.verify,
    ProjectController.create
  )
  .put(
    '/organization/:organizationId/project/:projectId',
    UserMiddleware.verify,
    ProjectController.update
  )
  .put(
    '/organization/:organizationId/project/:projectId/bot-instructions',
    UserMiddleware.verify,
    ProjectController.updateBotInstructions
  )

  .get(
    '/organization/:organizationId/project/:projectId',
    UserMiddleware.verify,
    ProjectController.get
  )
  // The caller's role here: the dashboard shows a support member only the
  // conversations.
  .get(
    '/organization/:organizationId/project/:projectId/me',
    UserMiddleware.verify,
    c => c.json({ role: c.get('projectRole') ?? null })
  )
  .get(
    '/organization/:organizationId/project/:projectId/overview',
    UserMiddleware.verify,
    ProjectController.getOverview
  )

  // Tool observability controller
  .get(
    '/organization/:organizationId/project/:projectId/observability/tools',
    UserMiddleware.verify,
    ObservabilityController.getToolHealth
  )
  .get(
    '/organization/:organizationId/project/:projectId/observability/calls',
    UserMiddleware.verify,
    ObservabilityController.listToolCalls
  )
  .get(
    '/organization/:organizationId/project/:projectId/observability/calls/:requestId',
    UserMiddleware.verify,
    ObservabilityController.getToolCall
  )
  .get(
    '/organization/:organizationId/project/:projectId/observability/sessions/:sessionId',
    UserMiddleware.verify,
    ObservabilityController.getSession
  )
  .delete(
    '/organization/:organizationId/project/:projectId',
    UserMiddleware.verify,
    ProjectController.remove
  )

  // Project invitation controller
  .get(
    '/organization/:organizationId/project/:projectId/invitation',
    UserMiddleware.verify,
    InvitationController.listForProject
  )
  .post(
    '/organization/:organizationId/project/:projectId/invitation',
    UserMiddleware.verify,
    InvitationController.createForProject
  )
  .delete(
    '/organization/:organizationId/project/:projectId/invitation/:invitationId',
    UserMiddleware.verify,
    InvitationController.removeForProject
  )

  // Project member controller
  .get(
    '/organization/:organizationId/project/:projectId/member',
    UserMiddleware.verify,
    MemberController.listForProject
  )
  .delete(
    '/organization/:organizationId/project/:projectId/member/:memberUserId',
    UserMiddleware.verify,
    MemberController.removeForProject
  )

  // Artifact controller
  .get(
    '/organization/:organizationId/project/:projectId/artifact',
    UserMiddleware.verify,
    ArtifactController.get
  )
  .put(
    '/organization/:organizationId/project/:projectId/artifact/slug',
    UserMiddleware.verify,
    ArtifactController.updateSlug
  )

  // Artifact Prompt controller
  .get(
    '/organization/:organizationId/project/:projectId/artifact/prompt',
    UserMiddleware.verify,
    ArtifactController.listPrompts
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/prompt',
    UserMiddleware.verify,
    ArtifactController.createPrompt
  )
  .put(
    '/organization/:organizationId/project/:projectId/artifact/prompt/:promptId',
    UserMiddleware.verify,
    ArtifactController.updatePrompt
  )
  .delete(
    '/organization/:organizationId/project/:projectId/artifact/prompt/:promptId',
    UserMiddleware.verify,
    ArtifactController.removePrompt
  )

  // The Data API's OpenAPI file. Public: it describes routes, not data.
  .get('/openapi/data.json', c =>
    c.json(dataOpenApi(utils.getEnv(c, 'NEXT_PUBLIC_API_URL') ?? ''))
  )

  // Artifact Resource controller
  .get(
    '/organization/:organizationId/project/:projectId/artifact/resource',
    UserMiddleware.verify,
    ArtifactController.listResources
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/resource',
    UserMiddleware.verify,
    ArtifactController.createResource
  )
  .get(
    '/organization/:organizationId/project/:projectId/artifact/resource/pick',
    UserMiddleware.verify,
    ArtifactController.pickResources
  )
  .get(
    '/organization/:organizationId/project/:projectId/artifact/resource/:resourceId',
    UserMiddleware.verify,
    ArtifactController.getResource
  )
  .get(
    '/organization/:organizationId/project/:projectId/artifact/resource/:resourceId/data-links',
    UserMiddleware.verify,
    ArtifactController.resourceDataLinks
  )
  .put(
    '/organization/:organizationId/project/:projectId/artifact/resource/:resourceId',
    UserMiddleware.verify,
    ArtifactController.updateResource
  )
  .delete(
    '/organization/:organizationId/project/:projectId/artifact/resource/:resourceId',
    UserMiddleware.verify,
    ArtifactController.removeResource
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/resource/:resourceId/upload',
    UserMiddleware.verify,
    ArtifactController.uploadResourceFile
  )
  .get(
    '/organization/:organizationId/project/:projectId/artifact/resource/:resourceId/download',
    UserMiddleware.verify,
    ArtifactController.downloadResourceFile
  )
  .put(
    '/organization/:organizationId/project/:projectId/artifact/resource/:resourceId/show-source',
    UserMiddleware.verify,
    ArtifactController.updateResourceShowSource
  )
  .put(
    '/organization/:organizationId/project/:projectId/artifact/resource/:resourceId/sync-interval',
    UserMiddleware.verify,
    ArtifactController.updateResourceSyncInterval
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/resource/:resourceId/sync',
    UserMiddleware.verify,
    ArtifactController.syncResource
  )

  // Google Drive artifact controller
  .get(
    '/organization/:organizationId/project/:projectId/artifact/google-drive/token',
    UserMiddleware.verify,
    GoogleDriveController.token
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/google-drive',
    UserMiddleware.verify,
    GoogleDriveController.create
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/google-drive/:resourceId/sync',
    UserMiddleware.verify,
    GoogleDriveController.sync
  )

  // Google Calendar artifact controller
  .get(
    '/organization/:organizationId/project/:projectId/artifact/google-calendar/calendars',
    UserMiddleware.verify,
    GoogleCalendarController.calendars
  )

  // Cal.com artifact controller
  .get(
    '/organization/:organizationId/project/:projectId/artifact/calcom/event-types',
    UserMiddleware.verify,
    CalcomController.eventTypes
  )

  // OneDrive artifact controller
  .get(
    '/organization/:organizationId/project/:projectId/artifact/one-drive/token',
    UserMiddleware.verify,
    OneDriveController.token
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/one-drive',
    UserMiddleware.verify,
    OneDriveController.create
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/one-drive/:resourceId/sync',
    UserMiddleware.verify,
    OneDriveController.sync
  )

  // Artifact Tool controller
  .get(
    '/organization/:organizationId/project/:projectId/artifact/tool',
    UserMiddleware.verify,
    ArtifactController.listTools
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/tool',
    UserMiddleware.verify,
    ArtifactController.createTool
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/mcp-proxy/discover',
    UserMiddleware.verify,
    ArtifactController.previewMcpProxy
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/mcp-proxy/oauth/start',
    UserMiddleware.verify,
    ArtifactController.startMcpProxyOauth
  )
  .put(
    '/organization/:organizationId/project/:projectId/artifact/tool/:toolId',
    UserMiddleware.verify,
    ArtifactController.updateTool
  )
  .patch(
    '/organization/:organizationId/project/:projectId/artifact/tool/:toolId/enabled',
    UserMiddleware.verify,
    ArtifactController.setToolEnabled
  )
  .delete(
    '/organization/:organizationId/project/:projectId/artifact/tool/:toolId',
    UserMiddleware.verify,
    ArtifactController.removeTool
  )

  .get(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/versions',
    UserMiddleware.verify,
    ArtifactController.listCustomCodeVersions
  )
  .post(
    '/organization/:organizationId/project/:projectId/builder/conversation',
    UserMiddleware.verify,
    BuilderController.createConversation
  )
  .get(
    '/organization/:organizationId/project/:projectId/builder/conversation',
    UserMiddleware.verify,
    BuilderController.listConversations
  )
  .get(
    '/organization/:organizationId/project/:projectId/builder/conversation/:conversationId',
    UserMiddleware.verify,
    BuilderController.getConversation
  )
  .delete(
    '/organization/:organizationId/project/:projectId/builder/conversation/:conversationId',
    UserMiddleware.verify,
    BuilderController.deleteConversation
  )
  .post(
    '/organization/:organizationId/project/:projectId/builder/conversation/:conversationId/message',
    UserMiddleware.verify,
    BuilderController.sendMessage
  )
  .get(
    '/organization/:organizationId/project/:projectId/builder/conversation/:conversationId/stream',
    UserMiddleware.verify,
    BuilderController.streamTurn
  )
  .post(
    '/organization/:organizationId/project/:projectId/builder/change-set/:changeSetId/apply',
    UserMiddleware.verify,
    BuilderController.applyChangeSet
  )
  .post(
    '/organization/:organizationId/project/:projectId/builder/change-set/:changeSetId/undo',
    UserMiddleware.verify,
    BuilderController.undoChangeSet
  )
  .get(
    '/organization/:organizationId/project/:projectId/builder/access',
    UserMiddleware.verify,
    BuilderController.access
  )
  .get(
    '/organization/:organizationId/project/:projectId/builder/health',
    UserMiddleware.verify,
    BuilderController.health
  )
  .get(
    '/organization/:organizationId/project/:projectId/builder/try',
    UserMiddleware.verify,
    BuilderController.tryHistory
  )
  .post(
    '/organization/:organizationId/project/:projectId/builder/try',
    UserMiddleware.verify,
    BuilderController.trySend
  )
  .post(
    '/organization/:organizationId/project/:projectId/builder/chat',
    UserMiddleware.verify,
    BuilderController.chat
  )
  .get(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/logs',
    UserMiddleware.verify,
    ArtifactController.listCustomCodeLogs
  )
  .get(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/version/:versionId/source',
    UserMiddleware.verify,
    ArtifactController.getCustomCodeVersionSource
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/version/:versionId/test',
    UserMiddleware.verify,
    ArtifactController.testCustomCodeVersion
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/version',
    UserMiddleware.verify,
    ArtifactController.createCustomCodeVersion
  )
  .delete(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/version/:versionId',
    UserMiddleware.verify,
    ArtifactController.deleteCustomCodeDraft
  )
  .put(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/version/:versionId/bundle',
    UserMiddleware.verify,
    ArtifactController.uploadCustomCodeBundle
  )
  .put(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/version/:versionId/source-snapshot',
    UserMiddleware.verify,
    ArtifactController.uploadCustomCodeSnapshot
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/version/:versionId/publish',
    UserMiddleware.verify,
    ArtifactController.publishCustomCodeVersion
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/custom-code/version/:versionId/rollback',
    UserMiddleware.verify,
    ArtifactController.rollbackCustomCodeVersion
  )

  // Artifact Credential controller
  .get(
    '/organization/:organizationId/project/:projectId/artifact/credential',
    UserMiddleware.verify,
    ArtifactController.listCredentials
  )
  .post(
    '/organization/:organizationId/project/:projectId/artifact/credential',
    UserMiddleware.verify,
    ArtifactController.createCredential
  )
  .delete(
    '/organization/:organizationId/project/:projectId/artifact/credential/:credentialId',
    UserMiddleware.verify,
    ArtifactController.removeCredential
  )
  .get(
    '/organization/:organizationId/project/:projectId/artifact/connections',
    UserMiddleware.verify,
    ArtifactController.listConnections
  )

  // Tool catalog controller
  .get('/catalog/tools', UserMiddleware.verify, CatalogController.listGroups)
  .get(
    '/catalog/mcp-servers',
    UserMiddleware.verify,
    CatalogController.listMcpServers
  )

  // Organization LLM controller
  .get(
    '/organization/:organizationId/llm',
    UserMiddleware.verify,
    OrganizationLlmController.list
  )
  .post(
    '/organization/:organizationId/llm',
    UserMiddleware.verify,
    OrganizationLlmController.create
  )
  .put(
    '/organization/:organizationId/llm/:llmId',
    UserMiddleware.verify,
    OrganizationLlmController.update
  )
  .delete(
    '/organization/:organizationId/llm/:llmId',
    UserMiddleware.verify,
    OrganizationLlmController.remove
  )

  // Access token controller
  .get(
    '/organization/:organizationId/project/:projectId/token',
    UserMiddleware.verify,
    AccessTokenController.list
  )
  .post(
    '/organization/:organizationId/project/:projectId/token',
    UserMiddleware.verify,
    AccessTokenController.create
  )
  .delete(
    '/organization/:organizationId/project/:projectId/token/:tokenId',
    UserMiddleware.verify,
    AccessTokenController.remove
  )

  // Channel controller
  .get(
    '/organization/:organizationId/project/:projectId/channel',
    UserMiddleware.verify,
    ChannelController.list
  )
  .post(
    '/organization/:organizationId/project/:projectId/channel',
    UserMiddleware.verify,
    ChannelController.create
  )
  .put(
    '/organization/:organizationId/project/:projectId/channel/:channelId',
    UserMiddleware.verify,
    ChannelController.update
  )
  .delete(
    '/organization/:organizationId/project/:projectId/channel/:channelId',
    UserMiddleware.verify,
    ChannelController.remove
  )
  .put(
    '/organization/:organizationId/project/:projectId/channel/:channelId/token',
    UserMiddleware.verify,
    ChannelController.replaceToken
  )
  .get(
    '/organization/:organizationId/project/:projectId/channel/:channelId/conversation',
    UserMiddleware.verify,
    ChannelController.listConversations
  )
  .get(
    '/organization/:organizationId/project/:projectId/channel/:channelId/conversation/:conversationId/message',
    UserMiddleware.verify,
    ChannelController.listMessages
  )
  .get(
    '/organization/:organizationId/project/:projectId/channel/:channelId/conversation/:conversationId/message/:messageId/file',
    UserMiddleware.verify,
    ChannelController.getMessageFile
  )
  .get(
    '/organization/:organizationId/project/:projectId/whatsapp-signup',
    UserMiddleware.verify,
    WhatsappSignupController.config
  )
  .post(
    '/organization/:organizationId/project/:projectId/whatsapp-signup',
    UserMiddleware.verify,
    WhatsappSignupController.connect
  )
  .post(
    '/organization/:organizationId/project/:projectId/instagram-connect',
    UserMiddleware.verify,
    InstagramController.connectStart
  )
  .post(
    '/organization/:organizationId/project/:projectId/instagram-connect/pages',
    UserMiddleware.verify,
    InstagramController.pages
  )
  .post(
    '/organization/:organizationId/project/:projectId/instagram-connect/pick',
    UserMiddleware.verify,
    InstagramController.pick
  )
  .post(
    '/organization/:organizationId/project/:projectId/messenger-connect',
    UserMiddleware.verify,
    MessengerController.connectStart
  )
  .post(
    '/organization/:organizationId/project/:projectId/messenger-connect/pages',
    UserMiddleware.verify,
    MessengerController.pages
  )
  .post(
    '/organization/:organizationId/project/:projectId/messenger-connect/pick',
    UserMiddleware.verify,
    MessengerController.pick
  )
  .post(
    '/organization/:organizationId/project/:projectId/channel/:channelId/conversation/:conversationId/reply',
    UserMiddleware.verify,
    ChannelController.replyToConversation
  )
  .put(
    '/organization/:organizationId/project/:projectId/channel/:channelId/conversation/:conversationId/handler',
    UserMiddleware.verify,
    ChannelController.setConversationHandler
  )
  .put(
    '/organization/:organizationId/project/:projectId/channel/:channelId/participant/:participantId/marketing',
    UserMiddleware.verify,
    ChannelController.setParticipantMarketing
  )
  .get(
    '/organization/:organizationId/project/:projectId/broadcast',
    UserMiddleware.verify,
    BroadcastController.list
  )
  .post(
    '/organization/:organizationId/project/:projectId/broadcast',
    UserMiddleware.verify,
    BroadcastController.create
  )
  .post(
    '/organization/:organizationId/project/:projectId/broadcast/estimate',
    UserMiddleware.verify,
    BroadcastController.estimate
  )
  .get(
    '/organization/:organizationId/project/:projectId/broadcast/:broadcastId',
    UserMiddleware.verify,
    BroadcastController.get
  )
  .put(
    '/organization/:organizationId/project/:projectId/broadcast/:broadcastId',
    UserMiddleware.verify,
    BroadcastController.update
  )
  .patch(
    '/organization/:organizationId/project/:projectId/broadcast/:broadcastId',
    UserMiddleware.verify,
    BroadcastController.setEnabled
  )
  .delete(
    '/organization/:organizationId/project/:projectId/broadcast/:broadcastId',
    UserMiddleware.verify,
    BroadcastController.remove
  )
  .post(
    '/organization/:organizationId/project/:projectId/broadcast/:broadcastId/send',
    UserMiddleware.verify,
    BroadcastController.sendNow
  )
  .post(
    '/organization/:organizationId/project/:projectId/broadcast/:broadcastId/run/:runId/cancel',
    UserMiddleware.verify,
    BroadcastController.cancelRun
  )
  .get(
    '/organization/:organizationId/project/:projectId/broadcast/:broadcastId/run/:runId/recipient',
    UserMiddleware.verify,
    BroadcastController.recipients
  )
  .delete(
    '/organization/:organizationId/project/:projectId/channel/:channelId/participant/:participantId/memory',
    UserMiddleware.verify,
    ChannelController.clearParticipantMemory
  )
  .get(
    '/organization/:organizationId/project/:projectId/channel/:channelId/whatsapp/template',
    UserMiddleware.verify,
    WhatsappTemplateController.list
  )
  .post(
    '/organization/:organizationId/project/:projectId/channel/:channelId/whatsapp/template',
    UserMiddleware.verify,
    WhatsappTemplateController.create
  )
  .post(
    '/organization/:organizationId/project/:projectId/channel/:channelId/whatsapp/template/sync',
    UserMiddleware.verify,
    WhatsappTemplateController.sync
  )
  .put(
    '/organization/:organizationId/project/:projectId/channel/:channelId/whatsapp/template/:templateId',
    UserMiddleware.verify,
    WhatsappTemplateController.update
  )
  .delete(
    '/organization/:organizationId/project/:projectId/channel/:channelId/whatsapp/template/:templateId',
    UserMiddleware.verify,
    WhatsappTemplateController.remove
  )
  .get(
    '/organization/:organizationId/project/:projectId/channel/:channelId/instagram/comments',
    UserMiddleware.verify,
    InstagramController.comments
  )
  .put(
    '/organization/:organizationId/project/:projectId/channel/:channelId/whatsapp/account',
    UserMiddleware.verify,
    WhatsappTemplateController.updateAccount
  )

  // Channel webhook (public, signed by platform secret)
  .post(
    '/channel/:channelId/webhook/:platform',
    rateLimit({
      binding: 'WEBHOOK_RATE_LIMITER',
      key: c => c.req.param('channelId') ?? null
    }),
    ChannelController.webhook
  )
  // GET handshake on the same URL — WhatsApp's hub.challenge verification.
  .get('/channel/:channelId/webhook/:platform', ChannelController.webhookVerify)

  // Internal: Discord Gateway DO → worker ingest (guarded by internal secret)
  .post('/channel/:channelId/ingest/discord', ChannelController.discordIngest)

  // Internal: MessageBufferDO → worker ingest when a debounced burst is ready
  // to be answered (guarded by internal secret)
  .post(
    '/channel/:channelId/ingest/debounced',
    ChannelController.debouncedIngest
  )

  // OAuth controller
  // Consent screen for the authorize flow, rendered on this origin so its POST
  // to /auth/oauth2/consent is same-origin and carries the session cookie.
  .get(
    '/oauth/consent',
    rateLimit({ binding: 'AUTH_RATE_LIMITER', key: clientIp }),
    OAuthController.consent
  )
  .get(
    '/oauth/mcp-proxy/callback',
    rateLimit({ binding: 'AUTH_RATE_LIMITER', key: clientIp }),
    OAuthController.mcpProxyCallback
  )
  .get(
    '/oauth/:provider/authorize',
    UserMiddleware.verify,
    OAuthController.authorize
  )
  .get(
    '/oauth/:provider/callback',
    rateLimit({ binding: 'AUTH_RATE_LIMITER', key: clientIp }),
    OAuthController.callback
  );

// Project data: every route of the Data API, registered from the list its
// OpenAPI file is built from. A personal access token gets its own budget per
// route, on top of the per-user one every route has.
for (const [id, route] of Object.entries(DATA_API_ROUTES) as [
  DataApiRouteId,
  (typeof DATA_API_ROUTES)[DataApiRouteId]
][]) {
  app.on(
    route.method.toUpperCase(),
    `${DATA_API_BASE}${route.path}`,
    UserMiddleware.verify,
    rateLimit({
      binding: 'DATA_API_RATE_LIMITER',
      key: c => {
        const token = c.get('apiToken');
        return token ? `${token.id}:${id}` : null;
      },
      message:
        'Too many Data API requests for this token. Please wait a minute.'
    }),
    DataController[id]
  );
}

export { ResourceHandler } from '@ganju/containers';
export { DiscordGatewayDO } from './durable-objects/discordGateway';
export { MessageBufferDO } from './durable-objects/messageBuffer';
export { BuilderConversationDO } from './durable-objects/builderConversation';

export default {
  fetch: app.fetch,
  scheduled: (
    controller: ScheduledController,
    env: Bindings,
    ctx: ExecutionContext
  ) => {
    if (controller.cron === utils.constants.CRON_BROADCASTS) {
      ctx.waitUntil(runBroadcastTick({ env }));
      return;
    }
    // Both crons hit this handler, so branch on which one fired. The error
    // digest runs every 15 minutes; the heavier hourly work does not.
    if (controller.cron === utils.constants.CRON_ERROR_ALERTS) {
      ctx.waitUntil(runErrorAlerts({ env }));
      // A channel that can't send leaves customers unanswered: no hourly
      // wait. Only here: both crons fire on the hour, and two runs would
      // email twice.
      ctx.waitUntil(runChannelProblemAlerts({ env }));
      return;
    }

    ctx.waitUntil(runOverageMetering({ env }));
    // Enforce the retention windows the privacy policy publishes. Batched, so
    // a long backlog drains over several hourly runs.
    ctx.waitUntil(runRetentionPurge({ env }));
    // Refresh synced sources (websites, Drive and OneDrive) whose interval has
    // passed. It only queues the jobs; the crawling and re-indexing run on the
    // queues, which re-embed only what changed.
    ctx.waitUntil(runResourceSync({ env }));
    // Collect dispatch-namespace scripts nothing points at. Every publish, test
    // run and rejected bundle now writes to a name of its own — which is what
    // makes a deploy read-your-writes — so superseded scripts accumulate until
    // something removes them. Hourly and after a grace period, because a script
    // is only safe to delete once no request can still be reaching it.
    ctx.waitUntil(runCustomCodeScriptSweep({ env }));
    // Empty the database objects whose deletion grace period is over. The
    // Postgres row is the only list of them, so it is kept, marked DELETED.
    ctx.waitUntil(runDataPurge({ env }));
    // The hourly tick also sweeps, so a missed 15-minute run still gets picked
    // up rather than waiting for the next one.
    ctx.waitUntil(runErrorAlerts({ env }));
    // Custom-tool usage worth a human look. Hourly rather than every 15 minutes
    // because the signal it reads is a per-hour rate, and because the monthly
    // ceiling — not this email — is what actually bounds the spend.
    ctx.waitUntil(runToolCallAlerts({ env }));
    // Actions the assistant can fix that broke, emailed to the project's
    // owner and admins.
    ctx.waitUntil(runBuilderHealthAlerts({ env }));
    // WhatsApp templates still in Meta's review, and once a day the rest, for
    // owners whose Meta app doesn't send the status webhook.
    ctx.waitUntil(runWhatsappTemplateSync({ env }));
    // Copies taken before deleting an abandoned database, gone after 90 days.
    ctx.waitUntil(runAbandonedExportExpiry({ env }));
    // What a deleted project or organization left outside Postgres.
    ctx.waitUntil(runErasures({ env }));
    // Comments answered in private over a month ago.
    ctx.waitUntil(runCommentPrune({ env }));
    // Once a day: index advice from the week's queries, and the
    // abandoned-database flow (each send is marked, so a rerun sends nothing).
    if (
      new Date(controller.scheduledTime).getUTCHours() ===
      utils.constants.DATA_DAILY_JOB_HOUR_UTC
    ) {
      ctx.waitUntil(runDataIndexAdvice({ env }));
      ctx.waitUntil(runAbandonedDatabases({ env }));
      // Before the Free plan's lock date: tell each Free organization once.
      ctx.waitUntil(runFreePlanNotices({ env }));
    }
  },
  queue: (
    batch: MessageBatch<
      | IndexJob
      | CrawlDiscoverJob
      | PageJob
      | GdriveDiscoverJob
      | GdriveFileJob
      | OnedriveDiscoverJob
      | OnedriveFileJob
      | DataTriggerJob
      | BroadcastJob
    >,
    env: Bindings,
    ctx: ExecutionContext
  ) => {
    if (batch.queue.startsWith('ganju-broadcasts')) {
      return handleBroadcastBatch(batch as MessageBatch<BroadcastJob>, env);
    }
    if (batch.queue.startsWith('ganju-data-triggers')) {
      return handleDataTriggerBatch(
        batch as MessageBatch<DataTriggerJob>,
        env,
        ctx
      );
    }
    if (batch.queue.startsWith('ganju-crawl-discover')) {
      return handleCrawlDiscoverBatch(
        batch as MessageBatch<CrawlDiscoverJob>,
        env,
        ctx
      );
    }
    if (batch.queue.startsWith('ganju-crawl-page')) {
      return handleCrawlPageBatch(batch as MessageBatch<PageJob>, env, ctx);
    }
    if (batch.queue.startsWith('ganju-gdrive-discover')) {
      return handleGdriveDiscoverBatch(
        batch as MessageBatch<GdriveDiscoverJob>,
        env,
        ctx
      );
    }
    if (batch.queue.startsWith('ganju-gdrive-file')) {
      return handleGdriveFileBatch(
        batch as MessageBatch<GdriveFileJob>,
        env,
        ctx
      );
    }
    if (batch.queue.startsWith('ganju-onedrive-discover')) {
      return handleOnedriveDiscoverBatch(
        batch as MessageBatch<OnedriveDiscoverJob>,
        env,
        ctx
      );
    }
    if (batch.queue.startsWith('ganju-onedrive-file')) {
      return handleOnedriveFileBatch(
        batch as MessageBatch<OnedriveFileJob>,
        env,
        ctx
      );
    }
    return handleIndexBatch(batch as MessageBatch<IndexJob>, env, ctx);
  }
};
