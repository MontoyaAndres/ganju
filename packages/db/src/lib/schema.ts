import {
  pgTable,
  text,
  timestamp,
  json,
  index,
  uniqueIndex,
  integer,
  bigint,
  primaryKey,
  boolean,
  doublePrecision,
  halfvec,
  customType,
  type AnyPgColumn
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';
import { v7 as uuid } from 'uuid';
import { utils } from '@ganju/utils';

const tsvector = customType<{ data: string }>({
  dataType: () => 'tsvector'
});

export const user = pgTable(
  'user',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').default(false).notNull(),
    image: text('image'),
    // When this person's one trial started; a later checkout starts paid.
    trialStartedAt: timestamp('trial_started_at', { mode: 'date' }),
    // IANA time zone of the last sign-in, from Cloudflare's geolocation:
    // emails show dates in it.
    timeZone: text('time_zone'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [index('user_email_idx').on(table.email)]
);

export const session = pgTable(
  'session',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    expiresAt: timestamp('expires_at').notNull(),
    token: text('token').notNull().unique(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [index('session_userId_idx').on(table.userId)]
);

export const account = pgTable(
  'account',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at'),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [index('account_userId_idx').on(table.userId)]
);

export const verification = pgTable(
  'verification',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [index('verification_identifier_idx').on(table.identifier)]
);

export const jwks = pgTable('jwks', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => uuid()),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
  createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { mode: 'date' }),
  alg: text('alg'),
  crv: text('crv')
});

// The tables below back `@better-auth/oauth-provider`. Their shape is the
// plugin's, not ours — `npx @better-auth/cli generate` is the source of truth,
// so keep field names and array types in step with it when the plugin moves.
// `organizationId` is the one local addition.
export const oauthClient = pgTable(
  'oauth_client',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    clientId: text('client_id').notNull().unique(),
    // Stored hashed (SHA-256, base64url) — never the plaintext the client holds.
    clientSecret: text('client_secret'),
    clientDiscoveryId: text('client_discovery_id'),
    disabled: boolean('disabled').notNull().default(false),
    skipConsent: boolean('skip_consent'),
    enableEndSession: boolean('enable_end_session'),
    subjectType: text('subject_type'),
    scopes: text('scopes').array(),
    clientCredentialsScopes: text('client_credentials_scopes').array(),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id').references(() => organization.id, {
      onDelete: 'cascade'
    }),
    name: text('name'),
    uri: text('uri'),
    icon: text('icon'),
    contacts: text('contacts').array(),
    tos: text('tos'),
    policy: text('policy'),
    softwareId: text('software_id'),
    softwareVersion: text('software_version'),
    softwareStatement: text('software_statement'),
    redirectUris: text('redirect_uris').array().notNull(),
    postLogoutRedirectUris: text('post_logout_redirect_uris').array(),
    backchannelLogoutUri: text('backchannel_logout_uri'),
    backchannelLogoutSessionRequired: boolean(
      'backchannel_logout_session_required'
    ),
    tokenEndpointAuthMethod: text('token_endpoint_auth_method'),
    applicationType: text('application_type'),
    jwks: text('jwks'),
    jwksUri: text('jwks_uri'),
    grantTypes: text('grant_types').array(),
    responseTypes: text('response_types').array(),
    public: boolean('public'),
    type: text('type'),
    requirePKCE: boolean('require_pkce'),
    dpopBoundAccessTokens: boolean('dpop_bound_access_tokens').default(false),
    referenceId: text('reference_id'),
    metadata: json('metadata'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('oauth_client_userId_idx').on(table.userId),
    index('oauth_client_organizationId_idx').on(table.organizationId)
  ]
);

export const oauthRefreshToken = pgTable(
  'oauth_refresh_token',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    token: text('token').notNull().unique(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    sessionId: text('session_id').references(() => session.id, {
      onDelete: 'set null'
    }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    referenceId: text('reference_id'),
    authorizationCodeId: text('authorization_code_id'),
    resources: text('resources').array(),
    requestedUserInfoClaims: text('requested_user_info_claims').array(),
    expiresAt: timestamp('expires_at', { mode: 'date' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    revoked: timestamp('revoked', { mode: 'date' }),
    rotatedAt: timestamp('rotated_at', { mode: 'date' }),
    rotationReplayResponse: text('rotation_replay_response'),
    rotationReplayExpiresAt: timestamp('rotation_replay_expires_at', {
      mode: 'date'
    }),
    authTime: timestamp('auth_time', { mode: 'date' }),
    confirmation: json('confirmation'),
    scopes: text('scopes').array().notNull()
  },
  table => [
    index('oauth_refresh_token_clientId_idx').on(table.clientId),
    index('oauth_refresh_token_sessionId_idx').on(table.sessionId),
    index('oauth_refresh_token_userId_idx').on(table.userId),
    index('oauth_refresh_token_authorizationCodeId_idx').on(
      table.authorizationCodeId
    )
  ]
);

export const oauthAccessToken = pgTable(
  'oauth_access_token',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    token: text('token').unique(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    sessionId: text('session_id').references(() => session.id, {
      onDelete: 'set null'
    }),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    referenceId: text('reference_id'),
    authorizationCodeId: text('authorization_code_id'),
    resources: text('resources').array(),
    requestedUserInfoClaims: text('requested_user_info_claims').array(),
    refreshId: text('refresh_id').references(() => oauthRefreshToken.id, {
      onDelete: 'cascade'
    }),
    expiresAt: timestamp('expires_at', { mode: 'date' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    revoked: timestamp('revoked', { mode: 'date' }),
    confirmation: json('confirmation'),
    scopes: text('scopes').array().notNull()
  },
  table => [
    index('oauth_access_token_clientId_idx').on(table.clientId),
    index('oauth_access_token_sessionId_idx').on(table.sessionId),
    index('oauth_access_token_userId_idx').on(table.userId),
    index('oauth_access_token_refreshId_idx').on(table.refreshId),
    index('oauth_access_token_authorizationCodeId_idx').on(
      table.authorizationCodeId
    )
  ]
);

// A protected resource tokens are issued for, with its own token policy.
export const oauthResource = pgTable('oauth_resource', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => uuid()),
  identifier: text('identifier').notNull().unique(),
  name: text('name').notNull(),
  accessTokenTtl: integer('access_token_ttl'),
  refreshTokenTtl: integer('refresh_token_ttl'),
  signingAlgorithm: text('signing_algorithm'),
  signingKeyId: text('signing_key_id'),
  allowedScopes: text('allowed_scopes').array(),
  customClaims: json('custom_claims'),
  dpopBoundAccessTokensRequired: boolean(
    'dpop_bound_access_tokens_required'
  ).default(false),
  disabled: boolean('disabled').default(false),
  createdAt: timestamp('created_at', { mode: 'date' }).defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'date' })
    .defaultNow()
    .$onUpdate(() => new Date()),
  policyVersion: integer('policy_version').default(1),
  metadata: json('metadata')
});

// Which clients may ask for which resources.
export const oauthClientResource = pgTable(
  'oauth_client_resource',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    resourceId: text('resource_id')
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: 'cascade' }),
    metadata: json('metadata'),
    createdAt: timestamp('created_at', { mode: 'date' }).defaultNow()
  },
  table => [
    index('oauth_client_resource_clientId_idx').on(table.clientId),
    index('oauth_client_resource_resourceId_idx').on(table.resourceId),
    uniqueIndex('oauth_client_resource_client_resource_idx').on(
      table.clientId,
      table.resourceId
    )
  ]
);

// One row per used client-assertion id, so a replayed assertion is refused.
export const oauthClientAssertion = pgTable('oauth_client_assertion', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { mode: 'date' }).notNull()
});

export const externalIdentity = pgTable(
  'external_identity',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    channelId: text('channel_id')
      .notNull()
      .references(() => channel.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    externalId: text('external_id').notNull(),
    displayName: text('display_name'),
    metadata: json('metadata'),
    linkedAt: timestamp('linked_at', { mode: 'date' }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    uniqueIndex('external_identity_channel_provider_external_idx').on(
      table.channelId,
      table.provider,
      table.externalId
    ),
    index('external_identity_userId_idx').on(table.userId),
    index('external_identity_channelId_idx').on(table.channelId)
  ]
);

export const oauthConsent = pgTable(
  'oauth_consent',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    referenceId: text('reference_id'),
    resources: text('resources').array(),
    requestedUserInfoClaims: text('requested_user_info_claims').array(),
    scopes: text('scopes').array().notNull(),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('oauth_consent_clientId_idx').on(table.clientId),
    index('oauth_consent_userId_idx').on(table.userId)
  ]
);

export const userConsent = pgTable(
  'user_consent',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // 'terms' | 'privacy' — see CONSENT_DOCUMENTS in @ganju/utils.
    document: text('document').notNull(),
    // Version string of the document accepted, e.g. '2026-08-01'.
    version: text('version').notNull(),
    // Where the acceptance happened ('signup' | 'reaccept'), for context.
    source: text('source').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    // The locale of the copy the user actually saw — the Spanish version is
    // authoritative in Colombia, so which one they read is worth recording.
    locale: text('locale'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    index('user_consent_userId_idx').on(table.userId),
    // The current-acceptance lookup: "has this user accepted this document at
    // this version?" — one row per (user, document, version).
    uniqueIndex('user_consent_user_document_version_idx').on(
      table.userId,
      table.document,
      table.version
    )
  ]
);

export const organization = pgTable('organization', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => uuid()),
  name: text('name').notNull(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => user.id),
  projectCount: integer('project_count').notNull().default(0),
  organizationUserCount: integer('organization_user_count')
    .notNull()
    .default(0),
  requireToolConfirmation: boolean('require_tool_confirmation')
    .notNull()
    .default(false),
  createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())
});

export const organizationUser = pgTable(
  'organization_user',
  {
    role: text('role').notNull().default(utils.constants.USER_ROLE_ADMIN),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [primaryKey({ columns: [table.userId, table.organizationId] })]
);

export const subscription = pgTable(
  'subscription',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    organizationId: text('organization_id')
      .notNull()
      .unique()
      .references(() => organization.id, { onDelete: 'cascade' }),
    plan: text('plan').notNull().default(utils.constants.PLAN_FREE),
    status: text('status')
      .notNull()
      .default(utils.constants.SUBSCRIPTION_STATUS_ACTIVE),
    billingCustomerId: text('billing_customer_id'),
    billingSubscriptionId: text('billing_subscription_id'),
    billingProductId: text('billing_product_id'),
    currentPeriodStart: timestamp('current_period_start', { mode: 'date' }),
    currentPeriodEnd: timestamp('current_period_end', { mode: 'date' }),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    trialEndsAt: timestamp('trial_ends_at', { mode: 'date' }),
    // Last "your bot is off" email to the owner of an organization without a
    // plan; sent at most daily.
    noPlanNoticeAt: timestamp('no_plan_notice_at', { mode: 'date' }),
    // When the owner was told the Free plan ends (once, before the lock date).
    freePlanNoticeAt: timestamp('free_plan_notice_at', { mode: 'date' }),
    customDomain: boolean('custom_domain').notNull().default(false),
    messageCount: integer('message_count').notNull().default(0),
    sharedMessageCount: integer('shared_message_count').notNull().default(0),
    toolCallCount: integer('tool_call_count').notNull().default(0),
    // Voice notes transcribed this period, the seconds of audio among them
    // (where the length was known), and how many ran on our key rather than
    // the organization's. Tracked, not billed: the turn a note feeds is.
    voiceNoteCount: integer('voice_note_count').notNull().default(0),
    voiceNoteSeconds: integer('voice_note_seconds').notNull().default(0),
    voiceNotePlatformCount: integer('voice_note_platform_count')
      .notNull()
      .default(0),
    // Images and documents customers sent that a model read this period, and
    // how many on our key. Tracked like voice notes, not billed.
    fileCount: integer('file_count').notNull().default(0),
    filePlatformCount: integer('file_platform_count').notNull().default(0),
    messagePeriodStart: timestamp('message_period_start', { mode: 'date' }),
    reportedMessageOverage: integer('reported_message_overage')
      .notNull()
      .default(0),
    reportedSharedMessageOverage: integer('reported_shared_message_overage')
      .notNull()
      .default(0),
    reportedEmbeddedOverageMb: bigint('reported_embedded_overage_mb', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedToolCallOverage: integer('reported_tool_call_overage')
      .notNull()
      .default(0),
    // Project data reported to its meters, which count all of it (at $0
    // until it is priced): storage as the peak in MB, rows and trigger runs.
    reportedDataStorageMb: bigint('reported_data_storage_mb', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedDataRowsWritten: bigint('reported_data_rows_written', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedDataRowsRead: bigint('reported_data_rows_read', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedDataTriggerRuns: bigint('reported_data_trigger_runs', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    // High-water mark of TOTAL embedded storage this period, in whole MB — not
    // the overage. Storage is a level rather than a counter, so the figure worth
    // invoicing is the most that was held, and reading it at period close would
    // miss a customer who loaded 50GB and deleted it on the 28th. Tracked for
    // every paid org, including those with no provider customer, which is what
    // makes an Enterprise period reconstructable.
    peakEmbeddedMb: bigint('peak_embedded_mb', { mode: 'number' })
      .notNull()
      .default(0),
    // Project data this period: rows its databases read and wrote, calls made
    // to them by anyone (dashboard, CLI, assistant, functions), the storage
    // high-water mark in whole MB, and trigger runs. Tracked, not billed,
    // until real numbers set the price.
    dataRowsReadCount: bigint('data_rows_read_count', { mode: 'number' })
      .notNull()
      .default(0),
    dataRowsWrittenCount: bigint('data_rows_written_count', { mode: 'number' })
      .notNull()
      .default(0),
    dataRequestCount: bigint('data_request_count', { mode: 'number' })
      .notNull()
      .default(0),
    peakDataMb: bigint('peak_data_mb', { mode: 'number' }).notNull().default(0),
    dataTriggerRunCount: bigint('data_trigger_run_count', { mode: 'number' })
      .notNull()
      .default(0),
    // The assistant's model cost this period at list price, in millionths of
    // a dollar: on our key (billed as credits) and on the organization's own
    // key (tracked only).
    builderCostMicros: bigint('builder_cost_micros', { mode: 'number' })
      .notNull()
      .default(0),
    builderOwnKeyCostMicros: bigint('builder_own_key_cost_micros', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedBuilderCredits: integer('reported_builder_credits')
      .notNull()
      .default(0),
    // Extra credits allowed past the included ones; null is the default cap.
    builderCreditCap: integer('builder_credit_cap'),
    // The organization's Anthropic connection the assistant runs on instead
    // of credits.
    builderLlmId: text('builder_llm_id').references(() => organizationLlm.id, {
      onDelete: 'set null'
    }),
    // Email the owner and admins when an action the assistant can fix breaks.
    builderAlerts: boolean('builder_alerts').notNull().default(true),
    // When the effective plan last changed. What tells a Pro org that
    // downgraded and stayed on Free from one that just arrived there.
    planChangedAt: timestamp('plan_changed_at', { mode: 'date' }),
    lastBillingEventAt: bigint('last_billing_event_at', { mode: 'number' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('subscription_organization_idx').on(table.organizationId),
    index('subscription_billing_customer_idx').on(table.billingCustomerId),
    index('subscription_billing_subscription_idx').on(
      table.billingSubscriptionId
    )
  ]
);

export const usagePeriod = pgTable(
  'usage_period',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    // The period this row closes: [start, end). `end` is the start of the
    // period that replaced it, so consecutive rows tile without a gap.
    periodStart: timestamp('period_start', { mode: 'date' }).notNull(),
    periodEnd: timestamp('period_end', { mode: 'date' }).notNull(),
    // The plan in force when the period closed. Stored rather than joined: an
    // org that moves to Enterprise in March must not restate February.
    plan: text('plan').notNull(),
    messageCount: integer('message_count').notNull().default(0),
    sharedMessageCount: integer('shared_message_count').notNull().default(0),
    toolCallCount: integer('tool_call_count').notNull().default(0),
    voiceNoteCount: integer('voice_note_count').notNull().default(0),
    voiceNoteSeconds: integer('voice_note_seconds').notNull().default(0),
    voiceNotePlatformCount: integer('voice_note_platform_count')
      .notNull()
      .default(0),
    fileCount: integer('file_count').notNull().default(0),
    filePlatformCount: integer('file_platform_count').notNull().default(0),
    peakEmbeddedMb: bigint('peak_embedded_mb', { mode: 'number' })
      .notNull()
      .default(0),
    dataRowsReadCount: bigint('data_rows_read_count', { mode: 'number' })
      .notNull()
      .default(0),
    dataRowsWrittenCount: bigint('data_rows_written_count', { mode: 'number' })
      .notNull()
      .default(0),
    dataRequestCount: bigint('data_request_count', { mode: 'number' })
      .notNull()
      .default(0),
    peakDataMb: bigint('peak_data_mb', { mode: 'number' }).notNull().default(0),
    dataTriggerRunCount: bigint('data_trigger_run_count', { mode: 'number' })
      .notNull()
      .default(0),
    builderCostMicros: bigint('builder_cost_micros', { mode: 'number' })
      .notNull()
      .default(0),
    builderOwnKeyCostMicros: bigint('builder_own_key_cost_micros', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    // What was actually reported to the billing provider for this period. Zero
    // for an org billed outside it, which is how a hand-invoiced period is told
    // apart from one that was charged automatically.
    reportedMessageOverage: integer('reported_message_overage')
      .notNull()
      .default(0),
    reportedSharedMessageOverage: integer('reported_shared_message_overage')
      .notNull()
      .default(0),
    reportedEmbeddedOverageMb: bigint('reported_embedded_overage_mb', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedToolCallOverage: integer('reported_tool_call_overage')
      .notNull()
      .default(0),
    // Project data reported to its meters, which count all of it (at $0
    // until it is priced): storage as the peak in MB, rows and trigger runs.
    reportedDataStorageMb: bigint('reported_data_storage_mb', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedDataRowsWritten: bigint('reported_data_rows_written', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedDataRowsRead: bigint('reported_data_rows_read', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedDataTriggerRuns: bigint('reported_data_trigger_runs', {
      mode: 'number'
    })
      .notNull()
      .default(0),
    reportedBuilderCredits: integer('reported_builder_credits')
      .notNull()
      .default(0),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    uniqueIndex('usage_period_organization_start_idx').on(
      table.organizationId,
      table.periodStart
    ),
    index('usage_period_organizationId_idx').on(table.organizationId),
    index('usage_period_periodStart_idx').on(table.periodStart)
  ]
);

export const usagePeriodRelations = relations(usagePeriod, ({ one }) => ({
  organization: one(organization, {
    fields: [usagePeriod.organizationId],
    references: [organization.id]
  })
}));

export const project = pgTable('project', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => uuid()),
  name: text('name').notNull(),
  artifactCount: integer('artifact_count').notNull().default(0),
  projectUserCount: integer('project_user_count').notNull().default(0),
  description: text('description'),
  // Added after the model's own instructions in every channel's turns.
  botInstructions: text('bot_instructions'),
  createdById: text('created_by_id')
    .notNull()
    .references(() => user.id),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())
});

export const projectUser = pgTable(
  'project_user',
  {
    role: text('role').notNull().default(utils.constants.USER_ROLE_ADMIN),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [primaryKey({ columns: [table.projectId, table.userId] })]
);

export const invitation = pgTable(
  'invitation',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    email: text('email').notNull(),
    role: text('role').notNull().default(utils.constants.USER_ROLE_ADMIN),
    status: text('status').notNull().default(utils.constants.STATUS_PENDING),
    token: text('token').notNull().unique(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    projectId: text('project_id').references(() => project.id, {
      onDelete: 'cascade'
    }),
    invitedById: text('invited_by_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    acceptedById: text('accepted_by_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    expiresAt: timestamp('expires_at', { mode: 'date' }).notNull(),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('invitation_email_idx').on(table.email),
    index('invitation_organizationId_idx').on(table.organizationId),
    index('invitation_projectId_idx').on(table.projectId),
    index('invitation_status_idx').on(table.status)
  ]
);

export const artifact = pgTable('artifact', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => uuid()),
  slug: text('slug').notNull().unique(),
  artifactPromptCount: integer('artifact_prompt_count').notNull().default(0),
  artifactResourceCount: integer('artifact_resource_count')
    .notNull()
    .default(0),
  artifactResourceTotalSize: bigint('artifact_resource_total_size', {
    mode: 'number'
  })
    .notNull()
    .default(0),
  artifactResourceEmbeddedSize: bigint('artifact_resource_embedded_size', {
    mode: 'number'
  })
    .notNull()
    .default(0),
  artifactToolCount: integer('artifact_tool_count').notNull().default(0),
  artifactCredentialCount: integer('artifact_credential_count')
    .notNull()
    .default(0),
  channelCount: integer('channel_count').notNull().default(0),
  artifactToolUsageCount: integer('artifact_tool_usage_count')
    .notNull()
    .default(0),
  artifactPromptUsageCount: integer('artifact_prompt_usage_count')
    .notNull()
    .default(0),
  artifactResourceUsageCount: integer('artifact_resource_usage_count')
    .notNull()
    .default(0),
  metadata: json('metadata'),
  projectId: text('project_id')
    .notNull()
    .references(() => project.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())
});

export const organizationLlm = pgTable(
  'organization_llm',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    name: text('name').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    baseUrl: text('base_url'),
    apiKey: text('api_key').notNull(),
    systemPrompt: text('system_prompt'),
    config: json('config'),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('organization_llm_organizationId_idx').on(table.organizationId)
  ]
);

export const accessToken = pgTable(
  'access_token',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    // What it is for, in the words of whoever made it. The only thing anyone has
    // to recognise a row by when deciding whether revoking it will break a
    // deploy.
    name: text('name').notNull(),
    tokenHash: text('token_hash').notNull(),
    // The first few characters of the value, so two rows can be told apart.
    hint: text('hint').notNull(),
    // Null means it does not expire. A scheduled deploy that stops on a date
    // nobody wrote down is its own kind of outage, so this is the author's
    // choice rather than ours.
    expiresAt: timestamp('expires_at', { mode: 'date' }),
    // Written at most every few minutes rather than on every request: the
    // question it answers is "is anything still using this", which minute-level
    // precision does not improve.
    lastUsedAt: timestamp('last_used_at', { mode: 'date' }),
    // The one project this credential may act on. Everything else the middleware
    // resolves — organization routes included — is refused.
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    // The account the token acts as, and the record of who minted it.
    //
    // Deliberately NOT a cascade. Deleting the person would otherwise take the
    // row with it, and a deploy credential that vanishes leaves a pipeline
    // failing with nothing in the product to explain why — the offboarding and
    // the broken build are days apart and look unrelated. Set null instead: the
    // row survives, the list shows it lost its owner, and revoking or replacing
    // it is something somebody can see they need to do.
    //
    // It stops authenticating either way. Every check downstream of the
    // middleware is phrased against a user, so a token with nobody behind it has
    // nobody to act as; what changes is that the failure is legible.
    userId: text('user_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    uniqueIndex('access_token_tokenHash_idx').on(table.tokenHash),
    index('access_token_projectId_idx').on(table.projectId),
    index('access_token_organizationId_idx').on(table.organizationId),
    index('access_token_userId_idx').on(table.userId)
  ]
);

export const channel = pgTable(
  'channel',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    platform: text('platform').notNull(),
    status: text('status').notNull().default(utils.constants.STATUS_ACTIVE),
    config: json('config'),
    metadata: json('metadata'),
    credentials: text('credentials').notNull(),
    webhookSecret: text('webhook_secret').notNull(),
    conversationCount: integer('conversation_count').notNull().default(0),
    messageCount: integer('message_count').notNull().default(0),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    llmId: text('llm_id').references(() => organizationLlm.id, {
      onDelete: 'cascade'
    }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('channel_artifactId_idx').on(table.artifactId),
    index('channel_llmId_idx').on(table.llmId)
  ]
);

export const channelConversation = pgTable(
  'channel_conversation',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    externalConversationId: text('external_conversation_id').notNull(),
    title: text('title'),
    scope: text('scope')
      .notNull()
      .default(utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE),
    metadata: json('metadata'),
    // Sensitive tool calls waiting on a participant's yes, keyed by
    // participant id (PendingToolConfirmations), or null. Each participant's
    // entry is cleared by their next message, whatever it says.
    pendingToolConfirmation: json('pending_tool_confirmation'),
    // When a person on the team last wrote in this chat, or the owner paused
    // the bot here; null while the bot answers. The bot stays quiet until the
    // channel's handback hours pass without another word from the team.
    humanAt: timestamp('human_at', { mode: 'date' }),
    // The team member answering this chat while a person has it, so two
    // don't answer the same customer. Only meaningful while humanAt holds.
    assignedUserId: text('assigned_user_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    assignedAt: timestamp('assigned_at', { mode: 'date' }),
    messageCount: integer('message_count').notNull().default(0),
    lastMessageAt: timestamp('last_message_at', { mode: 'date' }),
    channelId: text('channel_id')
      .notNull()
      .references(() => channel.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('channel_conversation_channelId_idx').on(table.channelId),
    index('channel_conversation_external_idx').on(
      table.channelId,
      table.externalConversationId
    )
  ]
);

// When each team member last had a chat open, for the inbox's unread mark.
export const channelConversationRead = pgTable(
  'channel_conversation_read',
  {
    conversationId: text('conversation_id')
      .notNull()
      .references(() => channelConversation.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [primaryKey({ columns: [table.conversationId, table.userId] })]
);

export const channelParticipant = pgTable(
  'channel_participant',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    externalUserId: text('external_user_id').notNull(),
    displayName: text('display_name'),
    metadata: json('metadata'),
    // What the bot remembers about this customer between conversations
    // (ParticipantMemory), when the channel has memory on. Null until the
    // first fact is saved.
    memory: json('memory'),
    linkedUserId: text('linked_user_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    // When the customer asked to stop promotions: broadcasts and Marketing
    // templates skip them. Their conversations with the bot go on.
    marketingOptOutAt: timestamp('marketing_opt_out_at', { mode: 'date' }),
    channelId: text('channel_id')
      .notNull()
      .references(() => channel.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('channel_participant_channelId_idx').on(table.channelId),
    index('channel_participant_external_idx').on(
      table.channelId,
      table.externalUserId
    )
  ]
);

export const channelMessage = pgTable(
  'channel_message',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    role: text('role').notNull(),
    content: text('content'),
    externalMessageId: text('external_message_id'),
    tokensIn: integer('tokens_in'),
    tokensOut: integer('tokens_out'),
    latencyMs: integer('latency_ms'),
    metadata: json('metadata'),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => channelConversation.id, { onDelete: 'cascade' }),
    participantId: text('participant_id').references(
      () => channelParticipant.id,
      { onDelete: 'set null' }
    ),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    index('channel_message_conversationId_idx').on(table.conversationId),
    index('channel_message_createdAt_idx').on(table.createdAt),
    // One customer's replies in the last day — the per-customer limit.
    index('channel_message_participant_created_idx').on(
      table.participantId,
      table.createdAt
    )
  ]
);

export const mcpSession = pgTable(
  'mcp_session',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    externalSessionId: text('external_session_id').notNull(),
    authKind: text('auth_kind').notNull(),
    clientName: text('client_name'),
    clientVersion: text('client_version'),
    userAgent: text('user_agent'),
    ipAddress: text('ip_address'),
    requestCount: integer('request_count').notNull().default(0),
    lastRequestAt: timestamp('last_request_at', { mode: 'date' }),
    // When a tool in this session last brought back outside content (an email,
    // a web page, a remote server's answer, a document that reads like
    // instructions). From then on a sensitive tool asks before it runs, even
    // where the organization doesn't confirm actions.
    untrustedReadAt: timestamp('untrusted_read_at', { mode: 'date' }),
    metadata: json('metadata'),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('mcp_session_artifactId_idx').on(table.artifactId),
    index('mcp_session_userId_idx').on(table.userId),
    uniqueIndex('mcp_session_external_idx').on(
      table.artifactId,
      table.externalSessionId
    )
  ]
);

export const mcpRequest = pgTable(
  'mcp_request',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    method: text('method').notNull(),
    toolName: text('tool_name'),
    resourceUri: text('resource_uri'),
    promptId: text('prompt_id'),
    input: json('input'),
    output: json('output'),
    latencyMs: integer('latency_ms'),
    errorMessage: text('error_message'),
    sessionId: text('session_id')
      .notNull()
      .references(() => mcpSession.id, { onDelete: 'cascade' }),
    artifactToolId: text('artifact_tool_id').references(() => artifactTool.id, {
      onDelete: 'set null'
    }),
    artifactResourceId: text('artifact_resource_id').references(
      () => artifactResource.id,
      { onDelete: 'set null' }
    ),
    artifactPromptId: text('artifact_prompt_id').references(
      () => artifactPrompt.id,
      { onDelete: 'set null' }
    ),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    index('mcp_request_sessionId_idx').on(table.sessionId),
    index('mcp_request_method_idx').on(table.method),
    index('mcp_request_createdAt_idx').on(table.createdAt)
  ]
);

// A confirmation an MCP client's call spent: a sensitive tool runs on a second
// call carrying a signed token from the first, and the token's id lands here
// so one yes runs once. Rows only matter until the token expires (minutes);
// older ones are swept as new ones are written.
export const toolConfirmationUse = pgTable(
  'tool_confirmation_use',
  {
    id: text('id').primaryKey(),
    toolName: text('tool_name').notNull(),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [index('tool_confirmation_use_createdAt_idx').on(table.createdAt)]
);

// A sensitive call an MCP client made after its session read outside content,
// waiting on the signed-in user's own yes. That yes can't come through the
// model, which the outside content may be steering, so it is given on a page
// in the dashboard; the call then runs only when retried with this row's id,
// by the same user, for the same tool and the same arguments, once.
export const toolApproval = pgTable(
  'tool_approval',
  {
    id: text('id').primaryKey(),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    toolName: text('tool_name').notNull(),
    toolTitle: text('tool_title'),
    // Kept for the approval page to show; the retry is matched on the hash.
    arguments: json('arguments').notNull(),
    // SHA-256 of the arguments as stableJson writes them.
    argumentsHash: text('arguments_hash').notNull(),
    expiresAt: timestamp('expires_at', { mode: 'date' }).notNull(),
    approvedAt: timestamp('approved_at', { mode: 'date' }),
    deniedAt: timestamp('denied_at', { mode: 'date' }),
    usedAt: timestamp('used_at', { mode: 'date' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    index('tool_approval_userId_idx').on(table.userId),
    index('tool_approval_expiresAt_idx').on(table.expiresAt)
  ]
);

// A deletion of a project's or organization's data, kept after the data is
// gone as proof it was done: who asked, when, and when the last copy we run
// went.
// Only ids, never content; no foreign keys, since what they point at is the
// thing being deleted.
export const dataErasure = pgTable(
  'data_erasure',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    scope: text('scope').notNull(),
    organizationId: text('organization_id').notNull(),
    projectId: text('project_id'),
    requestedBy: text('requested_by').notNull(),
    artifactIds: json('artifact_ids').$type<string[]>().notNull(),
    channelIds: json('channel_ids').$type<string[]>().notNull(),
    discordChannelIds: json('discord_channel_ids').$type<string[]>().notNull(),
    builderConversationIds: json('builder_conversation_ids')
      .$type<string[]>()
      .notNull(),
    status: text('status').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    runAfter: timestamp('run_after', { mode: 'date' }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { mode: 'date' })
  },
  table => [
    index('data_erasure_due_idx').on(table.status, table.runAfter),
    index('data_erasure_organization_idx').on(table.organizationId)
  ]
);

export const errorLog = pgTable(
  'error_log',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    service: text('service').notNull(),
    referenceId: text('reference_id'),
    name: text('name'),
    message: text('message'),
    stack: text('stack'),
    status: integer('status'),
    method: text('method'),
    path: text('path'),
    query: text('query'),
    userAgent: text('user_agent'),
    ipAddress: text('ip_address'),
    userId: text('user_id'),
    organizationId: text('organization_id'),
    projectId: text('project_id'),
    artifactResourceId: text('artifact_resource_id').references(
      () => artifactResource.id,
      { onDelete: 'set null' }
    ),
    metadata: json('metadata'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    index('error_log_service_idx').on(table.service),
    index('error_log_createdAt_idx').on(table.createdAt),
    index('error_log_artifactResource_idx').on(table.artifactResourceId),
    index('error_log_project_idx').on(table.projectId),
    index('error_log_organization_idx').on(table.organizationId)
  ]
);

export const alertState = pgTable('alert_state', {
  key: text('key').primaryKey(),
  lastSeenId: text('last_seen_id'),
  lastAlertAt: timestamp('last_alert_at', { mode: 'date' }),
  updatedAt: timestamp('updated_at', { mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())
});

export const channelMessageUsage = pgTable(
  'channel_message_usage',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    kind: text('kind').notNull(),
    toolName: text('tool_name'),
    input: json('input'),
    output: json('output'),
    latencyMs: integer('latency_ms'),
    errorMessage: text('error_message'),
    messageId: text('message_id')
      .notNull()
      .references(() => channelMessage.id, { onDelete: 'cascade' }),
    artifactPromptId: text('artifact_prompt_id').references(
      () => artifactPrompt.id,
      { onDelete: 'set null' }
    ),
    artifactResourceId: text('artifact_resource_id').references(
      () => artifactResource.id,
      { onDelete: 'set null' }
    ),
    artifactToolId: text('artifact_tool_id').references(() => artifactTool.id, {
      onDelete: 'set null'
    }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [index('channel_message_usage_messageId_idx').on(table.messageId)]
);

export const artifactPrompt = pgTable(
  'artifact_prompt',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    title: text('title').notNull(),
    description: text('description'),
    messages: json('messages').notNull().default([]),
    schema: json('schema'),
    metadata: json('metadata'),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [index('artifact_prompt_artifact_idx').on(table.artifactId)]
);

export const mcpServerCatalog = pgTable('mcp_server_catalog', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => uuid()),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  icon: text('icon'),
  url: text('url').notNull(),
  transport: text('transport').notNull(),
  authKind: text('auth_kind').notNull(),
  defaultScopes: text('default_scopes'),
  verified: boolean('verified').notNull().default(false),
  createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())
});

export const artifactTool = pgTable(
  'artifact_tool',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    config: json('config'),
    metadata: json('metadata'),
    toolKey: text('tool_key').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    mcpServerCatalogId: text('mcp_server_catalog_id').references(
      () => mcpServerCatalog.id,
      { onDelete: 'set null' }
    ),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('artifact_tool_mcp_server_catalog_idx').on(table.mcpServerCatalogId),
    index('artifact_tool_artifact_idx').on(table.artifactId)
  ]
);

export const artifactToolVersion = pgTable(
  'artifact_tool_version',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    artifactToolId: text('artifact_tool_id')
      .notNull()
      .references(() => artifactTool.id, { onDelete: 'cascade' }),
    // Monotonic per artifact_tool, allocated server-side. Surfaced to the user
    // as "v3" in the version list, so it must not be reused after a delete.
    version: integer('version').notNull(),
    status: text('status')
      .notNull()
      .default(utils.constants.CUSTOM_CODE_VERSION_STATUS_DRAFT),
    // Workers for Platforms script version tag, filled by the publish pipeline.
    // Null while nothing has been deployed for this version yet.
    scriptTag: text('script_tag'),
    // The dispatch-namespace name this version's bundle was uploaded to, and
    // the name the MCP boot loop dispatches to.
    //
    // Every upload mints its own, so this is a pointer rather than a convention
    // — which is what lets a publish write to a name that has never existed
    // (read-your-writes, ~2s) instead of over the artifact's one script (not
    // read-your-writes, up to ~40s). It lives here rather than on
    // `artifact_tool.config` so that code, contract and the script serving them
    // are one row: publish and rollback move all three by moving one pointer.
    //
    // Null on any version published before this column existed, whose bundle
    // really is under the legacy derived name. The read path falls back to it.
    scriptName: text('script_name'),
    // The manifest: [{ name, title, description, inputSchema, outputSchema? }].
    // Validated against Schema.CUSTOM_CODE_MANIFEST before it is written.
    tools: json('tools').notNull(),
    // R2 key of the uploaded bundle, and its hash for dedupe/integrity. A
    // rollback re-deploys from exactly this object.
    sourceKey: text('source_key'),
    sourceHash: text('source_hash'),
    // Whether what sits at `sourceKey` is something a person can read back.
    //
    // 'editor' means the dashboard wrote it: the stored bytes are exactly what
    // the author typed, so the editor can reopen and re-save them. 'bundle'
    // means the CLI uploaded a compiled artifact — deployable, but minified and
    // machine-shaped, and putting it in a text box would invite someone to
    // overwrite real work with whatever the box held. The editor opens the
    // first and refuses the second.
    sourceKind: text('source_kind')
      .notNull()
      .default(utils.constants.CUSTOM_CODE_SOURCE_KIND_BUNDLE),
    // R2 key of the readable source the CLI uploaded beside a bundle, stored
    // as a project envelope. Shown read-only in place of the bundle. Null for
    // editor versions and for CLI deploys that sent none.
    sourceSnapshotKey: text('source_snapshot_key'),
    // The settings sent with this version (hosts, connections, timeout,
    // resource access). They become the tool's when the version goes live, so
    // a draft or a test never changes what the live version may do. Null when
    // none were sent: the tool's settings stay as they are.
    config: json('config'),
    // Last publish/validation failure, surfaced in the dashboard rather than
    // only in logs — a version that failed to deploy is the thing a user most
    // needs to see.
    error: text('error'),
    publishedAt: timestamp('published_at', { mode: 'date' }),
    createdByUserId: text('created_by_user_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    uniqueIndex('artifact_tool_version_tool_version_idx').on(
      table.artifactToolId,
      table.version
    ),
    index('artifact_tool_version_tool_idx').on(table.artifactToolId)
  ]
);

export const builderConversation = pgTable(
  'builder_conversation',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    title: text('title'),
    status: text('status')
      .notNull()
      .default(utils.constants.BUILDER_CONVERSATION_STATUS_IDLE),
    // Written when a conversation is reopened after its tool results were
    // stripped, so it can start again from here.
    summary: text('summary'),
    lastMessageAt: timestamp('last_message_at', { mode: 'date' })
      .notNull()
      .defaultNow(),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('builder_conversation_artifact_idx').on(
      table.artifactId,
      table.lastMessageAt
    )
  ]
);

export const builderMessage = pgTable(
  'builder_message',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => builderConversation.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    // One owner message and every step the assistant took to answer it.
    turnId: text('turn_id').notNull(),
    // 'user' or 'assistant', with the model's content blocks as sent. Tool
    // results are 'user' blocks, as the API expects them.
    role: text('role').notNull(),
    content: json('content').notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
    cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
    // Model cost at list price in millionths of a dollar; a credit is 10,000.
    costMicros: bigint('cost_micros', { mode: 'number' }).notNull().default(0),
    // Ran on the organization's own Anthropic key, so it used no credits.
    ownKey: boolean('own_key').notNull().default(false),
    // What the owner was shown with this step: change sets, patches, and
    // account, secret and file requests.
    cards: json('cards'),
    toolResultsStrippedAt: timestamp('tool_results_stripped_at', {
      mode: 'date'
    }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    uniqueIndex('builder_message_conversation_seq_idx').on(
      table.conversationId,
      table.seq
    ),
    // What the hourly retention run still has to strip.
    index('builder_message_unstripped_idx')
      .on(table.createdAt)
      .where(sql`${table.toolResultsStrippedAt} is null`)
  ]
);

export const builderChangeSet = pgTable(
  'builder_change_set',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    // Kept when the conversation is deleted, so "why does this exist" outlives
    // the chat.
    conversationId: text('conversation_id').references(
      () => builderConversation.id,
      { onDelete: 'set null' }
    ),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    // [{ area, op, target, payload, label, undoable }]
    items: json('items').notNull(),
    // What each applied item replaced, for undo.
    before: json('before'),
    status: text('status')
      .notNull()
      .default(utils.constants.BUILDER_CHANGE_SET_STATUS_PROPOSED),
    summary: text('summary'),
    error: text('error'),
    appliedByUserId: text('applied_by_user_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    appliedAt: timestamp('applied_at', { mode: 'date' }),
    undoneAt: timestamp('undone_at', { mode: 'date' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('builder_change_set_conversation_idx').on(table.conversationId),
    index('builder_change_set_artifact_idx').on(table.artifactId)
  ]
);

export const artifactCredential = pgTable(
  'artifact_credential',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    provider: text('provider').notNull(),
    accessToken: text('access_token').notNull(),
    refreshToken: text('refresh_token'),
    expiresAt: timestamp('expires_at'),
    scopes: text('scopes'),
    metadata: json('metadata'),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [index('artifact_credential_artifact_idx').on(table.artifactId)]
);

export const artifactResource = pgTable(
  'artifact_resource',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    title: text('title').notNull(),
    uri: text('uri').notNull(),
    type: text('type').notNull().default(utils.constants.RESOURCE_TYPE_STATIC),
    sourceType: text('source_type')
      .notNull()
      .default(utils.constants.RESOURCE_SOURCE_TYPE_FILE),
    status: text('status').notNull().default(utils.constants.STATUS_COMPLETED),
    showSource: text('show_source')
      .notNull()
      .default(utils.constants.STATUS_ACTIVE),
    description: text('description'),
    mimeType: text('mime_type').notNull(),
    content: text('content'),
    size: bigint('size', { mode: 'number' }),
    encoding: text('encoding'),
    fileKey: text('file_key'),
    fileName: text('file_name'),
    annotations: json('annotations'),
    icons: json('icons'),
    metadata: json('metadata'),
    crawlConfig: json('crawl_config'),
    // Only meaningful on a sync root (a website seed, a Drive/OneDrive folder,
    // a file imported from either). The hourly job reads it only for plans that
    // include automatic sync.
    syncInterval: text('sync_interval')
      .notNull()
      .default(utils.constants.RESOURCE_SYNC_INTERVAL_DEFAULT),
    // When the last sync of this root was started — by the job or by hand. The
    // job's clock: a root is due once this is older than its interval (its
    // creation time when it has never been synced). Set when the sync is
    // queued, not when it ends, so a sync that keeps failing is retried on the
    // next interval rather than on every hourly run.
    syncStartedAt: timestamp('sync_started_at', { mode: 'date' }),
    parentResourceId: text('parent_resource_id').references(
      (): AnyPgColumn => artifactResource.id,
      { onDelete: 'cascade' }
    ),
    childResourceCount: integer('child_resource_count').notNull().default(0),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('artifact_resource_parent_idx').on(table.parentResourceId),
    index('artifact_resource_artifact_idx').on(table.artifactId)
  ]
);

export const artifactResourceChunk = pgTable(
  'artifact_resource_chunk',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    resourceId: text('resource_id')
      .notNull()
      .references(() => artifactResource.id, { onDelete: 'cascade' }),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    content: text('content').notNull(),
    embedding: halfvec('embedding', {
      dimensions: utils.constants.EMBEDDING_DIMENSIONS
    }).notNull(),
    metadata: json('metadata'),
    // The lexical half of hybrid search: exact tokens (order ids, SKUs, error
    // codes, names) that a vector puts near, but not on, the right chunk.
    // 'simple' rather than a language config because the corpus mixes Spanish
    // and English — no stemming or stop words, just lowercased tokens, which is
    // exactly what an identifier needs. Generated, so the index job never writes
    // it and every existing row was filled when the column was added.
    contentTsv: tsvector('content_tsv').generatedAlwaysAs(
      sql`to_tsvector('simple', content)`
    ),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    index('artifact_resource_chunk_resource_idx').on(table.resourceId),
    index('artifact_resource_chunk_artifact_idx').on(table.artifactId),
    index('artifact_resource_chunk_embedding_idx').using(
      'hnsw',
      table.embedding.op('halfvec_cosine_ops')
    ),
    index('artifact_resource_chunk_content_tsv_idx').using(
      'gin',
      table.contentTsv
    )
  ]
);

export const artifactExecution = pgTable(
  'artifact_execution',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifact.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // 'tool' | 'prompt' | 'resource'
    name: text('name'),
    source: text('source').notNull(),
    channelId: text('channel_id').references(() => channel.id, {
      onDelete: 'set null'
    }),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    externalActorId: text('external_actor_id'),
    externalActorName: text('external_actor_name'),
    artifactToolId: text('artifact_tool_id').references(() => artifactTool.id, {
      onDelete: 'set null'
    }),
    artifactPromptId: text('artifact_prompt_id').references(
      () => artifactPrompt.id,
      { onDelete: 'set null' }
    ),
    artifactResourceId: text('artifact_resource_id').references(
      () => artifactResource.id,
      { onDelete: 'set null' }
    ),
    metadata: json('metadata'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    index('artifact_execution_artifact_idx').on(table.artifactId),
    index('artifact_execution_artifact_createdAt_idx').on(
      table.artifactId,
      table.createdAt
    ),
    index('artifact_execution_userId_idx').on(table.userId),
    index('artifact_execution_kind_idx').on(table.kind)
  ]
);

// A project's database: the pointer to its Durable Object. Tables and rows
// live in the object; this row is the only list of databases that exist,
// since Cloudflare can't list a namespace's objects, so it must never vanish
// while its object holds data. That is why nothing cascades into it: a
// deleted project leaves the row DELETING with `objectName`, which is all the
// hourly purge needs to empty the object after the grace period.
export const artifactDatabase = pgTable(
  'artifact_database',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    artifactId: text('artifact_id')
      .unique()
      .references(() => artifact.id, { onDelete: 'set null' }),
    // The name the object is addressed by (idFromName): the artifact id at
    // creation, kept after the artifact is gone.
    objectName: text('object_name').notNull().unique(),
    // No foreign key on purpose, for the same reason as above.
    organizationId: text('organization_id').notNull(),
    // What the owner types to delete it.
    name: text('name').notNull(),
    status: text('status')
      .notNull()
      .default(utils.constants.ARTIFACT_DATABASE_STATUS_CREATING),
    error: text('error'),
    locationHint: text('location_hint'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    sizeCheckedAt: timestamp('size_checked_at', { mode: 'date' }),
    lastReadAt: timestamp('last_read_at', { mode: 'date' }),
    lastWriteAt: timestamp('last_write_at', { mode: 'date' }),
    // Soft delete: restorable until `deleteAfter`, then the hourly cron
    // empties the object. `deleteBookmark` is the point-in-time bookmark
    // from just before, the only way back after the purge.
    deletedAt: timestamp('deleted_at', { mode: 'date' }),
    deletedBy: text('deleted_by'),
    deleteAfter: timestamp('delete_after', { mode: 'date' }),
    deleteBookmark: text('delete_bookmark'),
    purgedAt: timestamp('purged_at', { mode: 'date' }),
    // The abandoned-database flow for orgs that left the paid plan.
    abandonWarnedAt: timestamp('abandon_warned_at', { mode: 'date' }),
    abandonRemindedAt: timestamp('abandon_reminded_at', { mode: 'date' }),
    deleteReadyAt: timestamp('delete_ready_at', { mode: 'date' }),
    // When it first went out in Ganju's ready-to-delete digest.
    deleteListedAt: timestamp('delete_listed_at', { mode: 'date' }),
    exportKey: text('export_key'),
    createdById: text('created_by_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('artifact_database_organizationId_idx').on(table.organizationId),
    index('artifact_database_status_deleteAfter_idx').on(
      table.status,
      table.deleteAfter
    )
  ]
);

// Schema changes, restores and deletes made to a database: who, what, and the
// bookmark from just before, so a change can be undone with one restore.
export const artifactDatabaseChange = pgTable(
  'artifact_database_change',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    databaseId: text('database_id')
      .notNull()
      .references(() => artifactDatabase.id, { onDelete: 'cascade' }),
    actor: text('actor').notNull(),
    kind: text('kind').notNull(),
    target: text('target'),
    detail: json('detail'),
    bookmark: text('bookmark'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    index('artifact_database_change_databaseId_createdAt_idx').on(
      table.databaseId,
      table.createdAt
    )
  ]
);

// How a database's queries used each column, one row per day. `column` is ''
// for the whole table: every query on it, and the writes to it. Kept a little
// over 30 days; nothing about queries is stored inside the database itself.
export const artifactDatabaseQueryStat = pgTable(
  'artifact_database_query_stat',
  {
    databaseId: text('database_id')
      .notNull()
      .references(() => artifactDatabase.id, { onDelete: 'cascade' }),
    tableName: text('table_name').notNull(),
    columnName: text('column_name').notNull(),
    day: timestamp('day', { mode: 'date' }).notNull(),
    queries: integer('queries').notNull().default(0),
    rowsRead: bigint('rows_read', { mode: 'number' }).notNull().default(0),
    rowsReturned: bigint('rows_returned', { mode: 'number' })
      .notNull()
      .default(0),
    writes: integer('writes').notNull().default(0),
    rowsWritten: bigint('rows_written', { mode: 'number' }).notNull().default(0)
  },
  table => [
    primaryKey({
      columns: [table.databaseId, table.tableName, table.columnName, table.day]
    }),
    index('artifact_database_query_stat_day_idx').on(table.day)
  ]
);

// An index the daily job suggests adding, or flags as unused, with the numbers
// behind it. A dismissed one comes back when its numbers double.
export const artifactDatabaseIndexAdvice = pgTable(
  'artifact_database_index_advice',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    databaseId: text('database_id')
      .notNull()
      .references(() => artifactDatabase.id, { onDelete: 'cascade' }),
    tableName: text('table_name').notNull(),
    columnName: text('column_name').notNull(),
    // 'add' or 'unused'.
    kind: text('kind').notNull(),
    status: text('status').notNull().default('open'),
    // Over the window: 7 days for 'add', 30 for 'unused'.
    queries: integer('queries').notNull().default(0),
    avgRowsRead: integer('avg_rows_read').notNull().default(0),
    avgRowsReturned: integer('avg_rows_returned').notNull().default(0),
    rowsWritten: bigint('rows_written', { mode: 'number' })
      .notNull()
      .default(0),
    dismissedQueries: integer('dismissed_queries'),
    dismissedAvgRowsRead: integer('dismissed_avg_rows_read'),
    dismissedRowsWritten: bigint('dismissed_rows_written', { mode: 'number' }),
    dismissedAt: timestamp('dismissed_at', { mode: 'date' }),
    dismissedBy: text('dismissed_by'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    uniqueIndex('artifact_database_index_advice_column_kind_idx').on(
      table.databaseId,
      table.tableName,
      table.columnName,
      table.kind
    )
  ]
);

// One run of a database trigger: a delivered event and what came of it.
// The event is kept so "Retry" sends the same one, with the same id.
export const artifactDatabaseTriggerRun = pgTable(
  'artifact_database_trigger_run',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    databaseId: text('database_id')
      .notNull()
      .references(() => artifactDatabase.id, { onDelete: 'cascade' }),
    triggerId: text('trigger_id').notNull(),
    triggerName: text('trigger_name').notNull(),
    eventId: text('event_id').notNull(),
    tableName: text('table_name').notNull(),
    event: text('event').notNull(),
    rowId: integer('row_id'),
    action: text('action'),
    // running · waiting · ok · failed · skipped
    status: text('status').notNull(),
    error: text('error'),
    attempts: integer('attempts').notNull().default(0),
    durationMs: integer('duration_ms'),
    message: json('message'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    // When its first attempt began: what a trigger's rate counts.
    startedAt: timestamp('started_at', { mode: 'date' }),
    finishedAt: timestamp('finished_at', { mode: 'date' })
  },
  table => [
    uniqueIndex('artifact_database_trigger_run_eventId_idx').on(table.eventId),
    index('artifact_database_trigger_run_trigger_createdAt_idx').on(
      table.databaseId,
      table.triggerId,
      table.createdAt
    ),
    index('artifact_database_trigger_run_trigger_startedAt_idx').on(
      table.databaseId,
      table.triggerId,
      table.startedAt
    )
  ]
);

// Addresses outside the organization that email triggers may write to, once
// they confirm from the link Ganju sends them, until they unsubscribe.
// Members need no confirming. The token is in both links.
export const dataEmailRecipient = pgTable(
  'data_email_recipient',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    // Lowercased.
    email: text('email').notNull(),
    token: text('token').notNull(),
    confirmedAt: timestamp('confirmed_at', { mode: 'date' }),
    unsubscribedAt: timestamp('unsubscribed_at', { mode: 'date' }),
    // When its one confirmation link went out.
    requestedAt: timestamp('requested_at', { mode: 'date' }),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    uniqueIndex('data_email_recipient_org_email_idx').on(
      table.organizationId,
      table.email
    ),
    uniqueIndex('data_email_recipient_token_idx').on(table.token),
    index('data_email_recipient_org_requestedAt_idx').on(
      table.organizationId,
      table.requestedAt
    )
  ]
);

// A WhatsApp channel's message templates, as Meta last reported them. Meta
// is the source of truth: a sync overwrites status and components, and
// removes the ones deleted there. Only the variables' labels are Ganju's.
// One message to many customers of a project: now, once at a time, or every
// day or week. Its shape is utils' BroadcastInput.
export const broadcast = pgTable(
  'broadcast',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    createdById: text('created_by_id').references(() => user.id, {
      onDelete: 'set null'
    }),
    name: text('name').notNull(),
    channelIds: json('channel_ids').notNull(),
    audience: json('audience').notNull(),
    content: json('content').notNull(),
    template: json('template'),
    // null: sent once, when it was saved with "now".
    schedule: json('schedule'),
    timeZone: text('time_zone').notNull().default('UTC'),
    enabled: boolean('enabled').notNull().default(true),
    // draft, scheduled, done or canceled.
    status: text('status').notNull(),
    // The next due time; null when nothing is due (done, off, a past "once").
    nextRunAt: timestamp('next_run_at', { mode: 'date' }),
    lastDueAt: timestamp('last_due_at', { mode: 'date' }),
    // Rotating content: the order value of the last row sent.
    rotationLast: json('rotation_last'),
    failedRuns: integer('failed_runs').notNull().default(0),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('broadcast_project_idx').on(table.projectId),
    index('broadcast_due_idx').on(table.enabled, table.nextRunAt)
  ]
);

// One sending of a broadcast; a repeating one has many.
export const broadcastRun = pgTable(
  'broadcast_run',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    broadcastId: text('broadcast_id')
      .notNull()
      .references(() => broadcast.id, { onDelete: 'cascade' }),
    dueAt: timestamp('due_at', { mode: 'date' }).notNull(),
    startedAt: timestamp('started_at', { mode: 'date' }),
    finishedAt: timestamp('finished_at', { mode: 'date' }),
    // sending, done, failed or canceled.
    status: text('status').notNull(),
    error: text('error'),
    // What went out: { text, resourceId, rowId }.
    sent: json('sent'),
    estimate: json('estimate'),
    counts: json('counts'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [index('broadcast_run_broadcast_idx').on(table.broadcastId)]
);

// One customer of a run: how they were reached and what Meta said.
export const broadcastRecipient = pgTable(
  'broadcast_recipient',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    runId: text('run_id')
      .notNull()
      .references(() => broadcastRun.id, { onDelete: 'cascade' }),
    participantId: text('participant_id').references(
      () => channelParticipant.id,
      { onDelete: 'set null' }
    ),
    channelId: text('channel_id').notNull(),
    // message, template or skipped.
    route: text('route').notNull(),
    skipReason: text('skip_reason'),
    // queued, sent, delivered, read or failed; skipped ones stay null.
    status: text('status'),
    externalMessageId: text('external_message_id'),
    error: text('error'),
    market: text('market'),
    estimatedUsd: doublePrecision('estimated_usd'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    index('broadcast_recipient_run_idx').on(table.runId, table.status),
    index('broadcast_recipient_external_idx').on(table.externalMessageId)
  ]
);

export const channelWhatsappTemplate = pgTable(
  'channel_whatsapp_template',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    channelId: text('channel_id')
      .notNull()
      .references(() => channel.id, { onDelete: 'cascade' }),
    // Meta's id for the template.
    templateId: text('template_id').notNull(),
    name: text('name').notNull(),
    language: text('language').notNull(),
    category: text('category').notNull(),
    // APPROVED, PENDING, REJECTED, PAUSED, DISABLED, … as Meta says it.
    status: text('status').notNull(),
    rejectedReason: text('rejected_reason'),
    components: json('components').notNull(),
    // {{n}}'s label at n - 1, such as "order number".
    variableLabels: json('variable_labels'),
    // The project file a media header was made with. Meta keeps only a
    // sample, so sends use this file; null for templates made in Meta.
    headerResourceId: text('header_resource_id').references(
      () => artifactResource.id,
      { onDelete: 'set null' }
    ),
    syncedAt: timestamp('synced_at', { mode: 'date' }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date())
  },
  table => [
    uniqueIndex('channel_whatsapp_template_channel_name_language_idx').on(
      table.channelId,
      table.name,
      table.language
    ),
    index('channel_whatsapp_template_status_idx').on(table.status)
  ]
);

// A comment that matched a channel's comment-to-DM rules, and what became of
// its private message. Meta sends an event again when an answer is slow, and
// allows one private reply, so the row is taken before anything is sent.
export const channelComment = pgTable(
  'channel_comment',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuid()),
    channelId: text('channel_id')
      .notNull()
      .references(() => channel.id, { onDelete: 'cascade' }),
    externalCommentId: text('external_comment_id').notNull(),
    externalMediaId: text('external_media_id'),
    externalUserId: text('external_user_id').notNull(),
    // sending, sent, failed, or limited (past the channel's daily limit).
    status: text('status').notNull(),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow()
  },
  table => [
    uniqueIndex('channel_comment_channel_comment_idx').on(
      table.channelId,
      table.externalCommentId
    ),
    index('channel_comment_channel_created_idx').on(
      table.channelId,
      table.createdAt
    ),
    index('channel_comment_channel_user_idx').on(
      table.channelId,
      table.externalUserId
    )
  ]
);

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  ownedOrganizations: many(organization),
  createdProjects: many(project),
  organizationUsers: many(organizationUser),
  projectUsers: many(projectUser),
  accessTokens: many(accessToken),
  consents: many(userConsent)
}));

export const userConsentRelations = relations(userConsent, ({ one }) => ({
  user: one(user, {
    fields: [userConsent.userId],
    references: [user.id]
  })
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id]
  })
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id]
  })
}));

export const organizationRelations = relations(
  organization,
  ({ one, many }) => ({
    owner: one(user, {
      fields: [organization.ownerId],
      references: [user.id]
    }),
    projects: many(project),
    organizationUsers: many(organizationUser),
    organizationLlms: many(organizationLlm),
    accessTokens: many(accessToken),
    invitations: many(invitation),
    subscription: one(subscription, {
      fields: [organization.id],
      references: [subscription.organizationId]
    })
  })
);

export const subscriptionRelations = relations(subscription, ({ one }) => ({
  organization: one(organization, {
    fields: [subscription.organizationId],
    references: [organization.id]
  })
}));

export const organizationUserRelations = relations(
  organizationUser,
  ({ one }) => ({
    user: one(user, {
      fields: [organizationUser.userId],
      references: [user.id]
    }),
    organization: one(organization, {
      fields: [organizationUser.organizationId],
      references: [organization.id]
    })
  })
);

export const projectRelations = relations(project, ({ one, many }) => ({
  createdBy: one(user, {
    fields: [project.createdById],
    references: [user.id]
  }),
  organization: one(organization, {
    fields: [project.organizationId],
    references: [organization.id]
  }),
  artifacts: many(artifact),
  projectUsers: many(projectUser),
  accessTokens: many(accessToken),
  invitations: many(invitation)
}));

export const projectUserRelations = relations(projectUser, ({ one }) => ({
  project: one(project, {
    fields: [projectUser.projectId],
    references: [project.id]
  }),
  user: one(user, {
    fields: [projectUser.userId],
    references: [user.id]
  })
}));

export const invitationRelations = relations(invitation, ({ one }) => ({
  organization: one(organization, {
    fields: [invitation.organizationId],
    references: [organization.id]
  }),
  project: one(project, {
    fields: [invitation.projectId],
    references: [project.id]
  }),
  invitedBy: one(user, {
    fields: [invitation.invitedById],
    references: [user.id],
    relationName: 'invitation_invited_by'
  }),
  acceptedBy: one(user, {
    fields: [invitation.acceptedById],
    references: [user.id],
    relationName: 'invitation_accepted_by'
  })
}));

export const artifactRelations = relations(artifact, ({ one, many }) => ({
  project: one(project, {
    fields: [artifact.projectId],
    references: [project.id]
  }),
  artifactPrompts: many(artifactPrompt),
  artifactResources: many(artifactResource),
  artifactTools: many(artifactTool),
  artifactCredentials: many(artifactCredential),
  channels: many(channel),
  mcpSessions: many(mcpSession),
  executions: many(artifactExecution)
}));

export const artifactExecutionRelations = relations(
  artifactExecution,
  ({ one }) => ({
    artifact: one(artifact, {
      fields: [artifactExecution.artifactId],
      references: [artifact.id]
    }),
    channel: one(channel, {
      fields: [artifactExecution.channelId],
      references: [channel.id]
    }),
    user: one(user, {
      fields: [artifactExecution.userId],
      references: [user.id]
    }),
    artifactTool: one(artifactTool, {
      fields: [artifactExecution.artifactToolId],
      references: [artifactTool.id]
    }),
    artifactPrompt: one(artifactPrompt, {
      fields: [artifactExecution.artifactPromptId],
      references: [artifactPrompt.id]
    }),
    artifactResource: one(artifactResource, {
      fields: [artifactExecution.artifactResourceId],
      references: [artifactResource.id]
    })
  })
);

export const organizationLlmRelations = relations(
  organizationLlm,
  ({ one, many }) => ({
    organization: one(organization, {
      fields: [organizationLlm.organizationId],
      references: [organization.id]
    }),
    channels: many(channel)
  })
);

export const accessTokenRelations = relations(accessToken, ({ one }) => ({
  project: one(project, {
    fields: [accessToken.projectId],
    references: [project.id]
  }),
  organization: one(organization, {
    fields: [accessToken.organizationId],
    references: [organization.id]
  }),
  user: one(user, {
    fields: [accessToken.userId],
    references: [user.id]
  })
}));

export const channelRelations = relations(channel, ({ one, many }) => ({
  artifact: one(artifact, {
    fields: [channel.artifactId],
    references: [artifact.id]
  }),
  llm: one(organizationLlm, {
    fields: [channel.llmId],
    references: [organizationLlm.id]
  }),
  conversations: many(channelConversation),
  participants: many(channelParticipant),
  whatsappTemplates: many(channelWhatsappTemplate)
}));

export const channelWhatsappTemplateRelations = relations(
  channelWhatsappTemplate,
  ({ one }) => ({
    channel: one(channel, {
      fields: [channelWhatsappTemplate.channelId],
      references: [channel.id]
    })
  })
);

export const channelConversationRelations = relations(
  channelConversation,
  ({ one, many }) => ({
    channel: one(channel, {
      fields: [channelConversation.channelId],
      references: [channel.id]
    }),
    messages: many(channelMessage)
  })
);

export const channelParticipantRelations = relations(
  channelParticipant,
  ({ one, many }) => ({
    channel: one(channel, {
      fields: [channelParticipant.channelId],
      references: [channel.id]
    }),
    linkedUser: one(user, {
      fields: [channelParticipant.linkedUserId],
      references: [user.id]
    }),
    messages: many(channelMessage)
  })
);

export const channelMessageRelations = relations(
  channelMessage,
  ({ one, many }) => ({
    conversation: one(channelConversation, {
      fields: [channelMessage.conversationId],
      references: [channelConversation.id]
    }),
    participant: one(channelParticipant, {
      fields: [channelMessage.participantId],
      references: [channelParticipant.id]
    }),
    usages: many(channelMessageUsage)
  })
);

export const channelMessageUsageRelations = relations(
  channelMessageUsage,
  ({ one }) => ({
    message: one(channelMessage, {
      fields: [channelMessageUsage.messageId],
      references: [channelMessage.id]
    }),
    artifactPrompt: one(artifactPrompt, {
      fields: [channelMessageUsage.artifactPromptId],
      references: [artifactPrompt.id]
    }),
    artifactResource: one(artifactResource, {
      fields: [channelMessageUsage.artifactResourceId],
      references: [artifactResource.id]
    }),
    artifactTool: one(artifactTool, {
      fields: [channelMessageUsage.artifactToolId],
      references: [artifactTool.id]
    })
  })
);

export const artifactPromptRelations = relations(artifactPrompt, ({ one }) => ({
  artifact: one(artifact, {
    fields: [artifactPrompt.artifactId],
    references: [artifact.id]
  })
}));

export const artifactToolRelations = relations(
  artifactTool,
  ({ one, many }) => ({
    artifact: one(artifact, {
      fields: [artifactTool.artifactId],
      references: [artifact.id]
    }),
    mcpServerCatalog: one(mcpServerCatalog, {
      fields: [artifactTool.mcpServerCatalogId],
      references: [mcpServerCatalog.id]
    }),
    versions: many(artifactToolVersion)
  })
);

export const artifactToolVersionRelations = relations(
  artifactToolVersion,
  ({ one }) => ({
    artifactTool: one(artifactTool, {
      fields: [artifactToolVersion.artifactToolId],
      references: [artifactTool.id]
    }),
    createdBy: one(user, {
      fields: [artifactToolVersion.createdByUserId],
      references: [user.id]
    })
  })
);

export const mcpServerCatalogRelations = relations(
  mcpServerCatalog,
  ({ many }) => ({
    artifactTools: many(artifactTool)
  })
);

export const artifactCredentialRelations = relations(
  artifactCredential,
  ({ one }) => ({
    artifact: one(artifact, {
      fields: [artifactCredential.artifactId],
      references: [artifact.id]
    })
  })
);

export const artifactResourceRelations = relations(
  artifactResource,
  ({ one, many }) => ({
    artifact: one(artifact, {
      fields: [artifactResource.artifactId],
      references: [artifact.id]
    }),
    parent: one(artifactResource, {
      fields: [artifactResource.parentResourceId],
      references: [artifactResource.id],
      relationName: 'resource_children'
    }),
    children: many(artifactResource, {
      relationName: 'resource_children'
    }),
    chunks: many(artifactResourceChunk)
  })
);

export const mcpSessionRelations = relations(mcpSession, ({ one, many }) => ({
  artifact: one(artifact, {
    fields: [mcpSession.artifactId],
    references: [artifact.id]
  }),
  user: one(user, {
    fields: [mcpSession.userId],
    references: [user.id]
  }),
  requests: many(mcpRequest)
}));

export const mcpRequestRelations = relations(mcpRequest, ({ one }) => ({
  session: one(mcpSession, {
    fields: [mcpRequest.sessionId],
    references: [mcpSession.id]
  }),
  artifactTool: one(artifactTool, {
    fields: [mcpRequest.artifactToolId],
    references: [artifactTool.id]
  }),
  artifactResource: one(artifactResource, {
    fields: [mcpRequest.artifactResourceId],
    references: [artifactResource.id]
  }),
  artifactPrompt: one(artifactPrompt, {
    fields: [mcpRequest.artifactPromptId],
    references: [artifactPrompt.id]
  })
}));

export const artifactDatabaseRelations = relations(
  artifactDatabase,
  ({ one, many }) => ({
    artifact: one(artifact, {
      fields: [artifactDatabase.artifactId],
      references: [artifact.id]
    }),
    changes: many(artifactDatabaseChange)
  })
);

export const artifactDatabaseChangeRelations = relations(
  artifactDatabaseChange,
  ({ one }) => ({
    database: one(artifactDatabase, {
      fields: [artifactDatabaseChange.databaseId],
      references: [artifactDatabase.id]
    })
  })
);

export const artifactResourceChunkRelations = relations(
  artifactResourceChunk,
  ({ one }) => ({
    resource: one(artifactResource, {
      fields: [artifactResourceChunk.resourceId],
      references: [artifactResource.id]
    }),
    artifact: one(artifact, {
      fields: [artifactResourceChunk.artifactId],
      references: [artifact.id]
    })
  })
);
