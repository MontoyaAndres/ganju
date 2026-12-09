# Data model

The schema is defined with Drizzle in [`packages/db/src/lib/schema.ts`](../packages/db/src/lib/schema.ts). This document is a map of the entities and how they relate. Treat the schema file as the source of truth — column-level details live there.

## Tenancy hierarchy

```
user
 └── organization        (ownerId → user)
      ├── organizationUser     (role: ADMIN)   membership
      ├── subscription         the plan, its billing ids, and the usage counters (one per org)
      ├── usagePeriod          one closed usage period per org, written at rollover
      ├── organizationLlm      org-level LLM configs (provider, model, apiKey, systemPrompt)
      ├── accessToken         a machine credential, scoped to one project, acting as one user
      ├── invitation           org/project invites (token, status, expiry)
      └── project          (organizationId → organization)
           ├── projectUser      membership
           └── artifact         the MCP server (see below)
```

- A **user** authenticates via better-auth (`session`, `account`, `verification`, `jwks`, plus the OAuth provider tables `oauth_client`, `oauth_access_token`, `oauth_refresh_token`, `oauth_consent`).
- **accessToken** is the durable credential a machine authenticates with, where a browser login cannot happen — CI, a container, an SSH session. It resolves to the user who minted it and is confined to **one project**, so the request middleware answers the question it already asked ("which user is this") while gaining a boundary the membership checks do not have: those authorize everything its holder can reach, and a credential in one repository's CI settings must not inherit that. `organizationId` is denormalized from the project rather than a second scope. `tokenHash` holds a SHA-256; the value exists once, in the response that created it, so nothing can print it back. Revoking is a row delete, and authentication is a lookup by hash, so it lands on the next request. `userId` is `on delete set null` rather than a cascade — deleting the account keeps the row, so a pipeline that stops has something to point at, though the token no longer authenticates once there is nobody for it to act as.
- An **organization** is the billing/ownership boundary; **projects** group work inside it; both have a membership join table with a `role`.
- **organizationLlm** holds reusable LLM connections (Anthropic / OpenAI / OpenAI-compatible / Google) that channels reference. An `openai-compatible` row carries a required `baseUrl` and reaches any service speaking that protocol — see [MODELS.md](MODELS.md).
- **project.botInstructions** is the owner's text on how the bot answers (at most 2,000 characters). The channel runner adds it after the model's own system prompt, on every channel and in the assistant's test chat, labelled so Ganju's notes before it win.

## The artifact and its children

The **artifact** is the unit that becomes an MCP server (one per project, addressed by `slug`). It keeps denormalized counters (prompt/resource/tool/credential/channel counts and usage tallies) for fast dashboard reads.

```
artifact (slug, projectId, …counters)
 ├── artifactPrompt        title, messages[], optional input schema
 ├── artifactResource      a file / website / drive item (see Resources)
 │    └── artifactResourceChunk   embedded text chunk (halfvec[1536] HNSW + tsvector GIN)
 ├── artifactTool          an installed tool instance (→ toolDefinition, optional → mcpServerCatalog)
 │    └── artifactToolVersion     a custom-code release (script + tool manifest)
 ├── artifactCredential    encrypted secret (OAuth tokens / API keys / per-tool secrets)
 ├── channel               a chat-platform bot binding (see Channels)
 ├── mcpSession            an MCP client session (+ mcpRequest per request)
 └── artifactExecution     audit row: who ran which tool/prompt/resource, when
```

### Resources

`artifactResource` carries `type` (`static` | `template`), `sourceType` (`FILE` | `WEBSITE` | `GOOGLE_DRIVE_FOLDER` | `ONE_DRIVE_FOLDER` | `CUSTOM_CODE`), `status` (`PENDING`/`COMPLETED`/`FAILED`), mime type, and either inline `content`, an R2 `fileKey`, or a crawl/sync config. Folders and crawls are hierarchical via `parentResourceId` (self-reference) with a `childResourceCount`. A sync root — a website seed, a Drive/OneDrive folder, or a file imported from either — carries `syncInterval` (`off` | `daily` | `weekly`, default `weekly`) and `syncStartedAt`, which the hourly `runResourceSync` job compares against the interval for plans whose `autoSyncIntervals` include it; `metadata.lastSyncedAt` records when a sync last finished. Crawled pages keep a `metadata.contentHash` of their extracted text so a re-crawl re-embeds only pages that changed.

`CUSTOM_CODE` is provenance rather than a kind of file: it marks a row a user's tool wrote through `ctx.resources.create`, and it is what `artifact_tool.config.resourceAccess` is checked against — `own` (the default) confines a script to rows carrying it, `all` lets it replace and remove uploaded and crawled resources too. A created resource is **not** indexed unless the call asked for it, so script output stays out of the search corpus by default: listable and sendable, searchable only on request.

Embeddable resources are chunked into `artifactResourceChunk` rows, each holding the chunk text, a 1536-dimension `halfvec` embedding indexed with HNSW cosine, and a generated `content_tsv` (`to_tsvector('simple', content)`) indexed with GIN. The two are fused (reciprocal rank fusion) to back the `search-resources` tool, so exact tokens like order ids and error codes are found as well as paraphrases.

### Tools catalog

The catalog of shipped tools is **code, not rows** — `TOOL_CATALOG` in [@ganju/utils](../packages/utils/src/toolCatalog.ts), 12 groups and 62 tools, paired with a handler in the MCP registry that the compiler keeps in step. An install names an entry in it by key:

```
TOOL_CATALOG (code)                   group "gmail" → provider "google-gmail"
                                      tool  "gmail-send-email"
 └── artifactTool.toolKey             an install on one artifact (config, enabled, metadata)

mcpServerCatalog (slug, url, authKind, verified)   curated remote MCP servers
 └── artifactTool.mcpServerCatalogId               an mcp-proxy install links here
```

`artifactTool.enabled` is what a dashboard toggle moves: a disabled row keeps its config and its credentials but does not register at boot, does not claim its name against another install, and does not count toward the artifact's tool quota. **Removing** a tool deletes the row; turning it off does not. Read paths are lenient — a stored `toolKey` the current catalog no longer offers still parses, and the boot loop skips what it cannot resolve rather than failing the whole artifact — while writes validate against `isToolKey`.

Three special definitions (`http-endpoint`, `mcp-proxy`, `custom-code`) produce **many** MCP tools from one definition — their per-install `config` describes the actual tools. Full mechanics: [apps/mcp/src/tools/README.md](../apps/mcp/src/tools/README.md).

### Custom-code versions

`custom-code` is the one definition whose behaviour is user code rather than user configuration, so its tool list is versioned rather than living on the install row:

```
artifactTool (toolKey "custom-code", config.activeVersionId)
 └── artifactToolVersion (version, status, tools[], sourceKey, sourceHash, sourceKind, sourceSnapshotKey, scriptName, scriptTag)
```

One row per release holds **both halves** — the deployed script and the manifest the MCP server registers from — so publish and rollback move code and schemas together. `config.activeVersionId` names the single `published` version; the MCP boot loop reads that version's `tools` and never calls the dispatcher, so a slow or failed deploy can't break `tools/list`. `status` is `draft` | `published` | `archived`, `version` is monotonic per tool (unique with `artifactToolId`), and `sourceKey` points at the bundle in R2.

Two columns carry more than their names suggest:

- **`scriptName`** is the dispatch-namespace name this version's bundle was uploaded to, and the name the boot loop actually dispatches to. Every upload mints its own, so this is a pointer rather than a convention — which is what lets a publish write to a name that has never existed (read-your-writes) instead of over the artifact's one script (not read-your-writes, and observed taking ~40s to converge). Keeping it on this row rather than on `artifact_tool.config` is what makes code, contract and the script serving them one row. Null on any version published before the column existed, whose bundle sits under the legacy derived name; the read path falls back to it.
- **`sourceKind`** says whether the stored bytes are readable: `'editor'` means a person typed them and the dashboard can reopen them, `'bundle'` means the CLI uploaded a compiled artifact, which the editor shows read-only rather than inviting someone to overwrite a real build with the contents of a text box.
- **`sourceSnapshotKey`** points at the readable source `ganju deploy` uploads beside a `'bundle'` version (a JSON map of path to text, in R2), so the dashboard and the assistant read the author's files instead of the minified bundle. Only shown, never run; set only while the version is a draft, and null on editor versions, on CLI versions deployed with `"uploadSource": false`, and on any version older than the column.

### Channels (chat bots)

```
channel (platform, credentials, webhookSecret, → artifact, → organizationLlm?)
 ├── channelConversation   one chat/DM/thread (scope: private | group | channel)
 │    └── channelMessage    a message (role, content, token/latency stats)
 │         └── channelMessageUsage   what the turn exercised (tool/prompt/resource)
 └── channelParticipant    an external user, optionally linked to a Ganju user,
                           and what the bot remembers about them (memory)
```

**`channelWhatsappTemplate`** is a WhatsApp channel's message templates as Meta last reported them: `templateId`, `name`, `language`, `category`, `status` (Meta's: `PENDING`, `APPROVED`, `REJECTED`, `PAUSED`, …), `rejectedReason`, the `components`, the owner's `variableLabels`, `headerResourceId` (the Knowledge file a media header was made with in Ganju, sent when no other file is given) and `syncedAt`. Meta owns the templates; this row is a copy kept fresh by the status webhook and an hourly and daily re-read, so the dashboard and the trigger picker don't call Meta on every load. The business account the templates belong to is `businessAccountId` in the channel's encrypted credentials, checked with Meta (it must list the channel's number) before it's saved.

`platform` is one of `telegram` | `slack` | `whatsapp` | `discord`. `externalIdentity` links a platform user to a Ganju `user` per channel.

- **`channel.config`** is an open bag validated by `CHANNEL_CONFIG`: `debounceMs` (how long a burst is buffered), `participantDailyLimit` (replies per customer in 24 hours; unset = 50, 0 = off), and `participantMemory` (off unless true). Readers go through the `resolve*` helpers in [`channelCustomer.ts`](../packages/utils/src/channelCustomer.ts), which fall back to the default on a malformed value rather than throw.
- **`channelParticipant.marketingOptOutAt`** is when the customer asked to stop promotions (BAJA/STOP, the template's stop button, WhatsApp's own `user_preferences`, or the owner). Broadcasts and Marketing templates skip them; nothing else changes.
- **`broadcast`** → **`broadcastRun`** → **`broadcastRecipient`**: a project's broadcasts (channels, `audience`, `content`, `template`, `schedule` and `timeZone`, `enabled`, `nextRunAt` claimed by the minute's cron, `rotationLast` for rotating content), each sending of one (what it sent, the estimate, the counts), and each customer of a sending (route `message` / `template` / `skipped` with the reason, status from WhatsApp's receipts by `externalMessageId`, the market and estimated USD). Shapes in [`broadcasts.ts`](../packages/utils/src/broadcasts.ts).
- **`channelParticipant.memory`** is `{ facts: { key: value }, updatedAt }`, written by the runner's `remember-customer` tool: at most 25 facts, keys in snake_case, values on one line. Null until the first save; cleared from the conversation view. Personal data — allergies are health data — which is why memory is off by default and only used in private conversations.
- **`channelMessage.metadata`** marks rows the runner wrote without the model, or that started as something other than text: `voiceNote` on a user row that carried audio (mime type, `transcribed`, provider, model, `paidBy`, `durationSeconds` and tokens; `skipped` when the turn didn't run, `tooLong` when it was over the length cap), `voiceNoteUnreadable` on the reply asking the customer to type a note that couldn't be read (`'too_long'` when it asked for shorter parts), and `participantLimit` on the notice that a customer reached the daily limit (that row isn't counted against it). The per-customer count reads assistant rows by `(participant_id, created_at)`, which has its own index.

### Project databases

A project's tables and rows live in its own SQLite Durable Object (see [ARCHITECTURE.md](ARCHITECTURE.md)), not in Postgres. Postgres keeps only the pointer:

- **`artifactDatabase`** — one row per artifact that has a database: `objectName` (the name the object is addressed by: the artifact id at creation), `organizationId`, `name` (what the owner types to delete it), `status` (`CREATING` → `READY`, or `FAILED`; `DELETING` → `PURGING` → `DELETED`, where `PURGING` is the hourly purge's claim on the row, so a restore can't land while it empties the object), the last known `sizeBytes`, `lastReadAt` / `lastWriteAt` (moved at most hourly), the soft-delete fields (`deletedAt`, `deleteAfter`, `deleteBookmark`, `purgedAt`) and the abandoned-database marks. **It is the only list of databases that exist** — Cloudflare can't list a namespace's objects — so nothing cascades into it: `artifactId` is `ON DELETE SET NULL` and `organizationId` has no foreign key. Deleting a project or an organization marks its rows `DELETING` in the same transaction, and the hourly purge empties each object from `objectName` after the grace period.
- **`artifactDatabaseChange`** — schema changes, restores and deletes: who (`actor`), what (`kind`, `target`, `detail`) and the point-in-time `bookmark` from just before, so a change can be undone with one restore.
- **`artifactDatabaseTriggerRun`** — one row per trigger event delivered from the object's outbox: the trigger (`triggerId`, `triggerName`), the `eventId`, table, event and row, the `action` it ran, `status`, `error`, `attempts`, `durationMs`, the `message` it carried, and `startedAt` / `finishedAt`. The trigger's own definition lives in the object, not here.
- **`artifactDatabaseQueryStat`** — the index advice's input: one row per (`databaseId`, `tableName`, `columnName`, `day`) with `queries`, `rowsRead`, `rowsReturned`, `writes` and `rowsWritten`, where `columnName = ''` holds the table's totals. Upserted once per request from the usage tally, kept `DATA_QUERY_STAT_KEEP_DAYS` (35) days. Nothing about a query is stored in the customer's database.
- **`artifactDatabaseIndexAdvice`** — the daily rule's suggestions: `kind` (add an index, or flag one nothing used), the table and column, `status` (`open` or dismissed), the numbers behind it (`queries`, `avgRowsRead`, `avgRowsReturned`, `rowsWritten`), and the `dismissed*` snapshot that keeps a dismissed suggestion hidden until its numbers double.
- **`dataEmailRecipient`** — addresses outside the organization that email triggers may write to: one per (organization, email), with the `token` in the confirm and unsubscribe links, `confirmedAt`, `unsubscribedAt` and `requestedAt`. Members need no row.

The abandoned-database flow (an organization that left Pro and stayed on Free) keeps its marks on `artifactDatabase`: `abandonWarnedAt` (the day 30 email), `abandonRemindedAt` (the day 41 reminder), `deleteReadyAt` (day 44, ready to delete by hand) and `deleteListedAt` (when it first appeared in Ganju's digest, also for a notice that reached nobody). Each email goes out once: its mark is claimed, set only where it is still empty, before the send, and given back if the send reached nobody. A paid plan again, or marks older than the current spell on Free, clear them all.

Inside each object, our own tables sit beside the owner's: `_ganju_meta` (internal schema version, lifecycle, the running export), `_ganju_tables` and `_ganju_columns` (the self-describing metadata), `_ganju_row_log` (row history, 90 days), `_ganju_context` (the actor the history triggers record), `_ganju_queries` (the owner's named queries, with the tables and plan found when each was saved), `_ganju_triggers` (the owner's trigger rules), `_ganju_changes` (the rows a write changed while a trigger listens, emptied before the write commits) and `_ganju_outbox` (trigger events waiting to be delivered, drained by the object's alarm). Every owner table has `id`, `created_at`, `updated_at`, `version`, `created_by`, `updated_by` and a hidden `participant_id`.

### The assistant

The project assistant (the builder) keeps its chats in Postgres; the Durable Object that runs a chat's turn (`BuilderConversation`, one per chat) holds only the turn in progress and what is staged for its next change set.

```
builderConversation (title, status, summary, lastMessageAt, → artifact, → user?)
 ├── builderMessage    one model step or owner message (seq, turnId, role, content, tokens, costMicros, ownKey, cards)
 └── builderChangeSet  what the owner applies and undoes (items, before, status, summary)   — conversationId SET NULL
```

- **`builderConversation.status`** is `idle` | `running`; a turn claims the chat by moving it to `running`, and one older than 20 minutes is treated as stale. **`summary`** is written when a chat whose old steps were stripped is reopened: the turns up to the last stripped message, rebuilt from what was said and the change sets, with no model call.
- **`builderMessage.content`** is the Anthropic content blocks as sent, tool results included as `user` blocks. Each assistant step carries its own usage (`inputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens`) and `costMicros` at list price (a credit is 10,000); `ownKey` marks a step on the organization's own Anthropic key, which used no credits. `cards` is what the owner was shown with the step (change sets, patches, account, secret and file requests). `toolResultsStrippedAt` is set by the 30-day strip, which blanks tool results and tool inputs and drops thinking; the partial index `builder_message_unstripped_idx` covers what is still to strip.
- **`builderChangeSet.items`** is `[{ area, op, target, payload, label, undoable }]` and **`before`** what each applied item replaced, for undo. `status` is `proposed` → `applied` | `failed`, then `undone`; a proposed set a newer one replaces is `discarded`. It outlives its chat (`conversationId` is `ON DELETE SET NULL`), so "why does this exist" survives: deleting a chat, by the owner or the 90-day purge, discards a still-proposed set and drops `payload` and `before`, keeping the labels and summary.
- **Health alerts** keep no table of their own: the last email per project is an `alert_state` row keyed `builder_health:<artifactId>`.

## Billing & metering

**`subscription`** is one row per organization (unique FK, cascade) holding the plan and everything billing needs: `plan`, `status`, the three provider ids (`billingCustomerId` / `billingSubscriptionId` / `billingProductId`), the provider's period (`currentPeriodStart` / `currentPeriodEnd`), `cancelAtPeriodEnd`, and the `customDomain` add-on. The ids are provider-neutral by name because the counters beside them already are. `billingProductId` is a **product**, not a price: the base fee and all four metered rates hang off one product, so the product is what identifies the plan. Plan **limits** are not here — they live in code, in [`PLAN_LIMITS`](../packages/utils/src/constants.ts), so a plan's allowances are the same everywhere and a row cannot disagree with them.

Five axes are billed, and each is a counter plus a mark. Voice notes are counted beside them (`voiceNoteCount`, `voiceNoteSeconds`, `voiceNotePlatformCount`) but never reported to billing. Project data is counted (`dataRowsReadCount`, `dataRowsWrittenCount`, `dataRequestCount`, `peakDataMb`, `dataTriggerRunCount`) and reported in full, not past an allowance, to four Polar meters priced at $0 until real numbers set its price, with its own marks (`reportedDataStorageMb`, `reportedDataRowsRead`, `reportedDataRowsWritten`, `reportedDataTriggerRuns`). Requests are counted but not reported. The assistant's model cost is counted at list price in `builderCostMicros` (our key) and `builderOwnKeyCostMicros` (the organization's own Anthropic key, tracked only); whole credits past the plan's included ones are reported to the `ganju_builder_credits` meter against `reportedBuilderCredits`. `builderCreditCap` is the extra credits a month an admin allows (null is `BUILDER_DEFAULT_CREDIT_CAP`; it only stops new turns, never what was used), `builderLlmId` the Anthropic connection the assistant runs on instead of credits, and `builderAlerts` the switch for the broken-action email. `usagePeriod` keeps both cost counters and the reported credits for a closed period.

| Axis | Counter | Reported mark |
| ---- | ------- | ------------- |
| Channel messages on the customer's own LLM key | `messageCount` | `reportedMessageOverage` |
| Channel messages on our shared key | `sharedMessageCount` | `reportedSharedMessageOverage` |
| Custom tool calls (dispatches into user code) | `toolCallCount` | `reportedToolCallOverage` |
| Embedded storage | `peakEmbeddedMb`, the period's high-water | `reportedEmbeddedOverageMb` |
| Assistant credits past the included ones | `builderCostMicros` (in micro-dollars; a credit is 10,000) | `reportedBuilderCredits` |

- **The counters are columns, not queries.** `mcpRequest` holds one row per call and counting them would answer the same question — but that table is purged on a 90-day retention window, which is shorter than some billing disputes, and an hourly cron scanning every artifact in an organization is a scan where reading one row is a read.
- **The marks are the only memory of what was already billed.** The hourly sweep reports the delta between an axis's counter and its mark, then advances the mark — so a mark that moves without its event landing loses that usage for good, while a mark that stays put costs one retry. Each meter therefore reports independently: one rejected event must not abort the others or strand their marks. Each event also carries a stable `external_id` built from the subscription, meter, period and new mark, so a retry after a failed mark advance deduplicates at the provider rather than double-billing.
- **`messagePeriodStart` is the usage period, and it is not the provider's period.** A rollover zeroes every counter and every mark together. A null value reads as a period that has ended, so `ensureSubscription` stamps it at creation — usage recorded before a row's first budget check would otherwise be discarded.
- **Storage is a level, not a counter**, so `peakEmbeddedMb` records the high-water within the period. Reading storage at period close would miss an organization that held 50GB for three weeks and deleted it on the 28th. The measuring half of the hourly sweep maintains it for every entitled paid org — including one with no provider customer, which is what makes an Enterprise period billable by hand.
- **Only custom tool calls count as tool calls.** A shipped integration or a proxied remote server is one screened fetch from a Worker we already pay for; metering those would bill for something that rounds to zero and turn the tool list into a thing to ration.

`lastBillingEventAt` guards webhook ordering — a delivery describing an older state than the one already applied is ignored rather than reapplied. It holds the subscription's own `modified_at` (falling back to `created_at`) as epoch ms, so ordering follows when the subscription actually changed rather than when a message about it was sent.

`planChangedAt` records when the effective plan last changed (the Polar webhook and `scripts/set-org-plan.mjs` set it); it is what tells an organization that left Pro and stayed on Free, whose databases are read-only, from one that just arrived there.

**`usagePeriod`** is one immutable row per organization per closed period, written by the rollover *before* it zeroes the counters. It carries the three counters, the data counters, `peakEmbeddedMb`, the plan in force, the period bounds, and what was reported to the provider.

Without it the first of the month destroys the evidence for the month just ended, which is what an invoice is written from. It matters most for Enterprise — billed by hand, against real consumption, by clients paying outside the provider entirely — but it is also the only surviving record of what a Pro organization was charged for once its marks reset. Unique on `(organizationId, periodStart)`, so the rollover's insert is idempotent: a retry after a partial rollover finds the row rather than writing a second one.

## Observability & audit tables

| Table                       | What it records                                                                |
| --------------------------- | ------------------------------------------------------------------------------ |
| `mcpSession` / `mcpRequest` | Each MCP client session and individual request (method, tool, latency, errors) |
| `artifactExecution`         | Unified audit of tool/prompt/resource runs (source, actor, channel/user)       |
| `channelMessageUsage`       | Per-message breakdown of what a channel turn used                              |
| `errorLog`                  | Cross-service error capture (service, path, stack, references)                 |

## Conventions

- **IDs** are UUIDv7 text primary keys (`uuid()` default), so they sort roughly by creation time.
- **Timestamps** — most tables have `createdAt` / `updatedAt` (auto-updated); append-only audit tables have only `createdAt`.
- **Counters** on `artifact` / `organization` / `project` are maintained in application code — keep them in sync when you add a create/delete path.
- **Enums** are plain text columns validated against constant arrays in [`packages/utils/src/constants.ts`](../packages/utils/src/constants.ts) (e.g. `STATUS_*`, `CHANNEL_PLATFORMS`, `LLM_PROVIDERS`).
- **Seeded data** — `mcpServerCatalog` rows are inserted out of band, not created through the app UI. `toolGroup` and `toolDefinition` no longer exist: the shipped tool catalog is `TOOL_CATALOG` in [@ganju/utils](../packages/utils/src/toolCatalog.ts), and `artifact_tool.tool_key` names an entry in it.
