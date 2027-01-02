import { z } from 'zod';

import { constants } from './constants';
import { isAllowedLlmBaseUrl, requiresLlmBaseUrl } from './llmBaseUrl';
import { isReservedSlug, isValidSlugFormat } from './slug';
import { isBlockedUrl } from './ssrf';
import { isReservedToolName } from './reservedToolName';
import { slugifyTitle } from './slugifyTitle';
import { TOOL_EFFECTS } from './toolConfirmation';
import {
  PARTICIPANT_DAILY_LIMIT_MAX,
  PARTICIPANT_DAILY_LIMIT_OFF
} from './channelCustomer';
import {
  HANDBACK_AFTER_HOURS_MAX,
  HANDBACK_KEYWORD_MAX,
  HANDOFF_ALERT_NUMBERS_MAX,
  TEAM_NUMBERS_MAX
} from './channelHandoff';
import {
  COMMENT_DAILY_LIMIT_MAX,
  COMMENT_KEYWORD_MAX,
  COMMENT_KEYWORDS_MAX,
  COMMENT_MESSAGE_MAX_BYTES,
  COMMENT_PUBLIC_REPLY_MAX
} from './instagramComments';
import {
  DATA_ACCESS_LEVELS,
  DATA_COLUMN_TYPES,
  DATA_MAX_COLUMNS,
  DATA_MAX_DESCRIPTION,
  DATA_MAX_ENUM_VALUES,
  DATA_MAX_INSERT_ROWS,
  DATA_MAX_LABEL,
  DATA_IMPACT_MAX_IDS,
  DATA_MAX_PAGE,
  DATA_MAX_WRITE_OPERATIONS,
  DATA_ON_DELETE
} from './dataTypes';
import {
  WHATSAPP_TEMPLATE_BODY_MAX,
  WHATSAPP_TEMPLATE_BUTTON_MAX,
  WHATSAPP_TEMPLATE_BUTTONS_MAX,
  WHATSAPP_TEMPLATE_CATEGORIES,
  WHATSAPP_TEMPLATE_EXAMPLE_MAX,
  WHATSAPP_TEMPLATE_FOOTER_MAX,
  WHATSAPP_TEMPLATE_HEADER_FORMATS,
  WHATSAPP_TEMPLATE_HEADER_MAX,
  WHATSAPP_TEMPLATE_LABEL_MAX,
  WHATSAPP_TEMPLATE_NAME_MAX,
  WHATSAPP_TEMPLATE_VARIABLES_MAX
} from './whatsappTemplates';

// A prompt title becomes a slash command; it must not collide with a command
// the channel runner handles itself (e.g. `/link`).
const PROMPT_TITLE = z
  .string()
  .min(3)
  .max(200)
  .refine(
    title => !constants.RESERVED_BOT_COMMANDS.includes(slugifyTitle(title)),
    { message: 'This title is reserved as a bot command' }
  );

const SCHEMA_DEFINITION = z.object({
  type: z.enum(constants.SCHEMA_DEFINITION_TYPES),
  properties: z.record(z.string(), z.any()).optional(),
  required: z.array(z.string()).optional(),
  items: z.any().optional(),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  minLength: z.number().optional(),
  maxLength: z.number().optional(),
  pattern: z.string().optional(),
  enum: z.array(z.any()).optional()
});

const ORGANIZATION_CREATE = z.object({
  userId: z.uuid(),
  name: z.string().min(3).max(100),
  projectName: z.string().min(3).max(100),
  projectDescription: z.string().max(500)
});

const ORGANIZATION_CREATE_VIEW = z.object({
  name: z.string().min(3).max(100),
  projectName: z.string().min(3).max(100),
  projectDescription: z.string().max(500)
});

// Each setting is saved on its own — the name from its form, the switches the
// moment they're flipped — so every field is optional, but not all at once.
const ORGANIZATION_UPDATE = z
  .object({
    id: z.uuid(),
    userId: z.uuid(),
    name: z.string().min(3).max(100).optional(),
    requireToolConfirmation: z.boolean().optional()
  })
  .refine(
    value =>
      value.name !== undefined || value.requireToolConfirmation !== undefined,
    { message: 'Nothing to update' }
  );

const ORGANIZATION_GET = z.object({
  id: z.uuid(),
  userId: z.uuid()
});

const AUTH_USER_GET = z.object({
  userId: z.uuid()
});

const PROJECT_CREATE = z.object({
  userId: z.uuid(),
  organizationId: z.uuid(),
  name: z.string().min(3).max(100),
  description: z.string().max(500).optional()
});

const PROJECT_CREATE_VIEW = PROJECT_CREATE.omit({
  userId: true,
  organizationId: true
});

const PROJECT_UPDATE = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid(),
  name: z.string().min(3).max(100),
  description: z.string().max(500).optional()
});

const PROJECT_BOT_INSTRUCTIONS = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid(),
  botInstructions: z
    .string()
    .trim()
    .max(constants.BOT_INSTRUCTIONS_MAX_LENGTH)
});

const PROJECT_GET = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  userId: z.uuid()
});

// Trim + lowercase before validating so invitations match regardless of how
// the inviter typed the address (membership lookups compare lowercased email).
const INVITATION_EMAIL = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Enter a valid email address' }).max(254));

// Marketing-site contact form. `company_url` is a honeypot — a hidden field
// real users leave empty; the controller drops the submission if it's filled.
const CONTACT_MESSAGE = z.object({
  name: z.string().trim().min(1).max(constants.CONTACT_MAX_NAME_LENGTH),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(
      z
        .email({ message: 'Enter a valid email address' })
        .max(constants.CONTACT_MAX_EMAIL_LENGTH)
    ),
  message: z
    .string()
    .trim()
    .min(constants.CONTACT_MIN_MESSAGE_LENGTH)
    .max(constants.CONTACT_MAX_MESSAGE_LENGTH),
  company_url: z.string().optional()
});

const ORGANIZATION_INVITATION_CREATE = z.object({
  email: INVITATION_EMAIL,
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ORGANIZATION_INVITATION_CREATE_VIEW = ORGANIZATION_INVITATION_CREATE.omit(
  {
    userId: true,
    organizationId: true
  }
);

const ORGANIZATION_INVITATION_LIST = z.object({
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ORGANIZATION_INVITATION_REMOVE = z.object({
  invitationId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const PROJECT_INVITATION_CREATE = z.object({
  email: INVITATION_EMAIL,
  // Support members only answer conversations.
  role: z
    .enum([constants.USER_ROLE_ADMIN, constants.USER_ROLE_SUPPORT])
    .optional(),
  userId: z.uuid(),
  organizationId: z.uuid(),
  projectId: z.uuid()
});

const PROJECT_INVITATION_CREATE_VIEW = PROJECT_INVITATION_CREATE.omit({
  userId: true,
  organizationId: true,
  projectId: true
});

const PROJECT_INVITATION_LIST = z.object({
  userId: z.uuid(),
  organizationId: z.uuid(),
  projectId: z.uuid()
});

const PROJECT_INVITATION_REMOVE = z.object({
  invitationId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid(),
  projectId: z.uuid()
});

// Invitee acting on one of their own pending invitations. No org/project id —
// the invitation is matched to the caller by id + session email.
const INVITATION_RESPOND = z.object({
  invitationId: z.uuid(),
  userId: z.uuid(),
  action: z.enum(constants.INVITATION_RESPONSES)
});

const TOOL_APPROVAL_GET = z.object({
  approvalId: z.uuid()
});

const TOOL_APPROVAL_DECIDE = z.object({
  approvalId: z.uuid(),
  decision: z.enum(constants.TOOL_APPROVAL_DECISIONS)
});

const INVITATION_GET_BY_TOKEN = z.object({
  token: z.string().min(8).max(128)
});

const ORGANIZATION_MEMBER_LIST = z.object({
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ORGANIZATION_MEMBER_REMOVE = z.object({
  memberUserId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const PROJECT_MEMBER_LIST = z.object({
  userId: z.uuid(),
  organizationId: z.uuid(),
  projectId: z.uuid()
});

const PROJECT_MEMBER_REMOVE = z.object({
  memberUserId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid(),
  projectId: z.uuid()
});

const ARTIFACT_CREATE_PROMPT = z.object({
  title: PROMPT_TITLE,
  description: z.string().max(1000).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(constants.ROLE_MESSAGES),
        content: z.string()
      })
    )
    .min(1),
  schema: SCHEMA_DEFINITION,
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_UPDATE_PROMPT = z.object({
  promptId: z.uuid(),
  title: PROMPT_TITLE,
  description: z.string().max(1000).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(constants.ROLE_MESSAGES),
        content: z.string()
      })
    )
    .min(1),
  schema: SCHEMA_DEFINITION,
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_REMOVE_PROMPT = z.object({
  promptId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_GET_PROMPT = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const CRAWL_CONFIG = z.object({
  maxPages: z
    .number()
    .int()
    .min(1)
    .max(constants.CRAWL_MAX_PAGES_LIMIT)
    .default(constants.CRAWL_DEFAULT_MAX_PAGES),
  maxDepth: z
    .number()
    .int()
    .min(0)
    .max(constants.CRAWL_MAX_DEPTH_LIMIT)
    .default(constants.CRAWL_DEFAULT_MAX_DEPTH)
});

const ARTIFACT_CREATE_WEBSITE_VIEW = z.object({
  title: z.string().min(3).max(200),
  uri: z
    .url('Enter a valid URL')
    .refine(
      v => /^https?:\/\//i.test(v),
      'Only http and https URLs are supported'
    )
    .refine(
      v => !isBlockedUrl(v),
      "This address points to a private network and can't be crawled"
    ),
  description: z.string().optional(),
  maxPages: z.number().int().min(1).max(constants.CRAWL_MAX_PAGES_LIMIT),
  maxDepth: z.number().int().min(0).max(constants.CRAWL_MAX_DEPTH_LIMIT)
});

const ARTIFACT_CREATE_WEBSITE = z.object({
  title: z.string().min(3).max(200),
  uri: z
    .url('Enter a valid URL')
    .refine(
      v => /^https?:\/\//i.test(v),
      'Only http and https URLs are supported'
    )
    .refine(
      v => !isBlockedUrl(v),
      "This address points to a private network and can't be crawled"
    ),
  description: z.string().optional(),
  crawlConfig: z.object({
    maxPages: z.number().int().min(1).max(constants.CRAWL_MAX_PAGES_LIMIT),
    maxDepth: z.number().int().min(0).max(constants.CRAWL_MAX_DEPTH_LIMIT)
  }),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_UPDATE_WEBSITE_VIEW = z.object({
  title: z.string().min(3).max(200),
  description: z.string().optional()
});

const ARTIFACT_UPDATE_WEBSITE = ARTIFACT_UPDATE_WEBSITE_VIEW.extend({
  resourceId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const GOOGLE_DRIVE_ITEM = z.object({
  fileId: z.string(),
  name: z.string(),
  mimeType: z.string(),
  isFolder: z.boolean().default(false),
  iconLink: z.string().optional(),
  webViewLink: z.string().optional(),
  modifiedTime: z.string().optional(),
  size: z.coerce.number().int().optional()
});

const ARTIFACT_CREATE_GOOGLE_DRIVE_VIEW = z.object({
  items: z.array(GOOGLE_DRIVE_ITEM)
});

const ARTIFACT_CREATE_GOOGLE_DRIVE = ARTIFACT_CREATE_GOOGLE_DRIVE_VIEW.extend({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_SYNC_GOOGLE_DRIVE = z.object({
  resourceId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ONE_DRIVE_ITEM = z.object({
  itemId: z.string(),
  driveId: z.string().optional(),
  name: z.string(),
  mimeType: z.string().optional(),
  isFolder: z.boolean().default(false),
  webUrl: z.string().optional(),
  lastModifiedDateTime: z.string().optional(),
  size: z.coerce.number().int().optional()
});

const ARTIFACT_CREATE_ONE_DRIVE_VIEW = z.object({
  items: z.array(ONE_DRIVE_ITEM)
});

const ARTIFACT_CREATE_ONE_DRIVE = ARTIFACT_CREATE_ONE_DRIVE_VIEW.extend({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_SYNC_ONE_DRIVE = z.object({
  resourceId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// A knowledge item uploaded from a Data row: which file column it was for,
// and whether it is indexed for search too (the column's searchable switch).
const DATA_ATTACHMENT_METADATA = z.object({
  table: z.string().min(1).max(64),
  column: z.string().min(1).max(64),
  index: z.boolean()
});

const ARTIFACT_CREATE_RESOURCE = z.object({
  title: z.string().min(3).max(200),
  uri: z.string(),
  type: z
    .enum(constants.RESOURCE_TYPES)
    .default(constants.RESOURCE_TYPE_STATIC),
  sourceType: z
    .enum(constants.RESOURCE_SOURCE_TYPES)
    .default(constants.RESOURCE_SOURCE_TYPE_FILE),
  description: z.string().max(1000).optional(),
  mimeType: z.enum(constants.MIMETYPES, {
    message: 'Unsupported mime type'
  }),
  content: z.string().optional(),
  size: z
    .number()
    .int()
    .min(0)
    .max(constants.MAX_FILE_SIZE, {
      message: `File size exceeds the ${constants.MAX_FILE_SIZE / (1024 * 1024)}MB limit`
    })
    .optional(),
  encoding: z.string().max(50).optional(),
  fileKey: z.string().optional(),
  fileName: z.string().optional(),
  annotations: z
    .object({
      audience: z.array(z.enum(constants.ROLE_MESSAGES)).optional(),
      priority: z.number().min(0).max(1).optional(),
      lastModified: z.string().datetime().optional()
    })
    .optional(),
  icons: z
    .array(
      z.object({
        src: z.string(),
        mimeType: z.string().optional(),
        sizes: z.array(z.string()).optional(),
        theme: z.enum(constants.RESOURCE_ICON_THEMES).optional()
      })
    )
    .optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  crawlConfig: CRAWL_CONFIG.optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_UPDATE_RESOURCE = z.object({
  resourceId: z.uuid(),
  title: z.string().min(3).max(200),
  uri: z.string(),
  type: z
    .enum(constants.RESOURCE_TYPES)
    .default(constants.RESOURCE_TYPE_STATIC),
  sourceType: z
    .enum(constants.RESOURCE_SOURCE_TYPES)
    .default(constants.RESOURCE_SOURCE_TYPE_FILE),
  description: z.string().max(1000).optional(),
  mimeType: z.enum(constants.MIMETYPES, {
    message: 'Unsupported mime type'
  }),
  content: z.string().optional(),
  size: z
    .number()
    .int()
    .min(0)
    .max(constants.MAX_FILE_SIZE, {
      message: `File size exceeds the ${constants.MAX_FILE_SIZE / (1024 * 1024)}MB limit`
    })
    .optional(),
  encoding: z.string().max(50).optional(),
  fileKey: z.string().optional(),
  fileName: z.string().optional(),
  annotations: z
    .object({
      audience: z.array(z.enum(constants.ROLE_MESSAGES)).optional(),
      priority: z.number().min(0).max(1).optional(),
      lastModified: z.string().datetime().optional()
    })
    .optional(),
  icons: z
    .array(
      z.object({
        src: z.string(),
        mimeType: z.string().optional(),
        sizes: z.array(z.string()).optional(),
        theme: z.enum(constants.RESOURCE_ICON_THEMES).optional()
      })
    )
    .optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_GET_RESOURCE = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_GET_RESOURCE_BY_ID = z.object({
  resourceId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// The knowledge items a Data file column can link, newest first.
const ARTIFACT_PICK_RESOURCE = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid(),
  q: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  // Only files a channel can send as a photo, video or document.
  media: z
    .enum(['1', 'true'])
    .optional()
    .transform(v => v !== undefined),
  // Only spreadsheets and CSV, for a table's sheet source.
  tabular: z
    .enum(['1', 'true'])
    .optional()
    .transform(v => v !== undefined)
});

const ARTIFACT_REMOVE_RESOURCE = z.object({
  resourceId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const DATA_DATABASE_GET = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// The name is what the owner types to delete it; it defaults to the
// project's slug. `replaceDeleted` starts over while a deleted database is
// still in its grace period, giving up the chance to restore it.
const DATA_DATABASE_CREATE = DATA_DATABASE_GET.extend({
  name: z.string().trim().min(1).max(100).optional(),
  replaceDeleted: z.boolean().optional()
});

const DATA_DATABASE_DELETE = DATA_DATABASE_GET.extend({
  confirmName: z.string().min(1)
});

// The bodies and query strings of the Data API. Each one is what a client
// sends; the route schemas below add the path's ids. The database object
// checks every rule again (names, types, relations), so these describe the
// shape and leave the meaning to it.
const DATA_IDENTIFIER = z.string().min(1).max(63);
const DATA_DEFAULT_VALUE = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null()
]);
const DATA_TEXT = (max: number) => z.string().max(max).nullable().optional();

const DATA_COLUMN_INPUT = z.strictObject({
  name: DATA_IDENTIFIER,
  type: z.enum(DATA_COLUMN_TYPES),
  label: DATA_TEXT(DATA_MAX_LABEL),
  description: DATA_TEXT(DATA_MAX_DESCRIPTION),
  required: z.boolean().optional(),
  unique: z.boolean().optional(),
  filterable: z.boolean().optional(),
  searchable: z.boolean().optional(),
  personal: z.boolean().optional(),
  values: z.array(z.string().min(1)).max(DATA_MAX_ENUM_VALUES).optional(),
  table: DATA_IDENTIFIER.optional(),
  onDelete: z.enum(DATA_ON_DELETE).optional(),
  min: z.number().nullable().optional(),
  default: DATA_DEFAULT_VALUE.optional()
});

// The CLI's schema file holds a list of these.
// A spreadsheet or CSV in the project's knowledge the table's rows come
// from, matched by `key`. Null stops syncing.
const DATA_TABLE_SOURCE = z.strictObject({
  uri: z.string().min(1).max(2048),
  sheet: z.string().trim().min(1).max(100).nullable().optional(),
  key: DATA_IDENTIFIER
});

const DATA_TABLE_INPUT = z.strictObject({
  name: DATA_IDENTIFIER,
  label: DATA_TEXT(DATA_MAX_LABEL),
  description: DATA_TEXT(DATA_MAX_DESCRIPTION),
  displayColumn: DATA_IDENTIFIER.nullable().optional(),
  access: z.enum(DATA_ACCESS_LEVELS).optional(),
  customerScoped: z.boolean().optional(),
  history: z.boolean().optional(),
  source: DATA_TABLE_SOURCE.nullable().optional(),
  columns: z.array(DATA_COLUMN_INPUT).max(DATA_MAX_COLUMNS)
});

const DATA_TABLE_PATCH = DATA_TABLE_INPUT.omit({ columns: true }).partial();

// A null puts the setting back to its default.
const DATA_COLUMN_PATCH = DATA_COLUMN_INPUT.partial();

const DATA_TABLE_DROP_BODY = z.strictObject({ confirmName: z.string().min(1) });

const DATA_ROW_VALUES = z.record(z.string(), z.unknown());

// A JSON value carried in a query string, e.g. `where={"status":"open"}`.
const DATA_JSON_PARAM = z.string().transform((text, ctx) => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    ctx.addIssue({
      code: 'custom',
      message: 'This is JSON, e.g. {"status":"open"}'
    });
    return z.NEVER;
  }
});

// A comma-separated list in a query string: `sort=-created_at,name`.
const DATA_LIST_PARAM = z.string().transform(text =>
  text
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
);

const DATA_ROW_LIST_QUERY = z.strictObject({
  where: DATA_JSON_PARAM.optional(),
  sort: DATA_LIST_PARAM.optional(),
  include: DATA_LIST_PARAM.optional(),
  limit: z.coerce.number().int().min(1).max(DATA_MAX_PAGE).optional(),
  cursor: z.string().max(2000).optional(),
  q: z.string().max(500).optional(),
  timeZone: z.string().max(64).optional()
});

const DATA_ROW_GET_QUERY = DATA_ROW_LIST_QUERY.pick({
  include: true,
  timeZone: true
});

const DATA_ROW_CREATE_BODY = z.union([
  z.strictObject({ values: DATA_ROW_VALUES }),
  z.strictObject({
    rows: z.array(DATA_ROW_VALUES).min(1).max(DATA_MAX_INSERT_ROWS)
  })
]);

const DATA_ROW_VERSION = z.number().int().min(1);

// `set` takes values, or relative changes such as { "stock": { "decrement": 2 } }.
const DATA_ROW_UPDATE_BODY = z.strictObject({
  set: DATA_ROW_VALUES,
  version: DATA_ROW_VERSION.optional()
});

const DATA_ROW_DELETE_BODY = z.strictObject({
  version: DATA_ROW_VERSION.optional()
});

const DATA_ROW_ID = z.coerce.number().int().min(1);

// Without `ids`, every row of the table.
const DATA_DELETE_PREVIEW_BODY = z.strictObject({
  ids: z.array(z.number().int().min(1)).min(1).max(DATA_IMPACT_MAX_IDS).optional()
});

const DATA_WRITE_TARGET = {
  table: DATA_IDENTIFIER,
  id: z
    .union([
      z.number().int().min(1),
      z.strictObject({ $ref: z.number().int().min(0) })
    ])
    .optional(),
  where: z.record(z.string(), z.unknown()).optional(),
  expect: z.number().int().min(0).optional(),
  version: DATA_ROW_VERSION.optional()
};

// Applied together or not at all. A later step can use an earlier insert's
// id as { "$ref": <step> }.
const DATA_WRITE_OPERATION = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('insert'),
    table: DATA_IDENTIFIER,
    values: DATA_ROW_VALUES.optional(),
    rows: z.array(DATA_ROW_VALUES).min(1).max(DATA_MAX_INSERT_ROWS).optional()
  }),
  z.strictObject({
    op: z.literal('update'),
    ...DATA_WRITE_TARGET,
    set: DATA_ROW_VALUES
  }),
  z.strictObject({ op: z.literal('delete'), ...DATA_WRITE_TARGET })
]);

const DATA_WRITE_BODY = z.strictObject({
  operations: z
    .array(DATA_WRITE_OPERATION)
    .min(1)
    .max(DATA_MAX_WRITE_OPERATIONS)
});

const DATA_ROW_HISTORY_QUERY = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.coerce.number().int().min(1).optional(),
  timeZone: z.string().max(64).optional()
});

// A time within the last 30 days, or a bookmark this API handed out (a drop,
// a type change, or the restore to undo).
const DATA_RESTORE_POINT_BODY = z.union([
  z.strictObject({
    timestamp: z.union([z.iso.datetime({ offset: true }), z.number().int()])
  }),
  z.strictObject({ bookmark: z.string().min(1).max(200) })
]);

// The database's own settings. `timeZone` is an IANA zone (America/Bogota),
// or null for UTC: datetimes come back in it for callers that send none.
const DATA_DATABASE_PATCH = z.strictObject({
  timeZone: z
    .string()
    .max(100)
    .refine(zone => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }, 'Use an IANA time zone, such as America/Bogota.')
    .nullable()
});

const DATA_EXPORT_BODY = z.strictObject({
  format: z.enum(['jsonl', 'csv']).optional()
});

const DATA_EXPORT_QUERY = z.strictObject({
  exportId: z.uuid().optional()
});

// Without `table`, the export's schema.json.
const DATA_EXPORT_FILE_QUERY = z.strictObject({
  exportId: z.uuid(),
  table: DATA_IDENTIFIER.optional()
});

const DATA_CHANGE_LIST_QUERY = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.uuid().optional()
});

// Named queries: a SELECT the owner writes once, with named parameters
// (`:from`), checked to only read when it is saved.
const DATA_QUERY_PARAM = z.strictObject({
  name: DATA_IDENTIFIER,
  type: z.enum(['text', 'integer', 'decimal', 'boolean', 'date', 'datetime']),
  description: z.string().max(300).nullish(),
  required: z.boolean().optional()
});

const DATA_QUERY_INPUT = z.strictObject({
  name: DATA_IDENTIFIER,
  description: z.string().max(300).nullish(),
  sql: z.string().min(1).max(10_000),
  params: z.array(DATA_QUERY_PARAM).max(20).optional(),
  // Channel bots may run it from data-query.
  assistant: z.boolean().optional()
});

const DATA_QUERY_RUN_BODY = z.strictObject({
  params: z.record(z.string(), z.unknown()).optional(),
  limit: z.number().int().min(1).max(500).optional(),
  timeZone: z.string().max(100).optional()
});

// A trigger, as the dashboard, the API and ganju.json's "triggers" write it:
// a table, an event, an optional condition and exactly one action. The
// object checks the rest (columns, fields used in texts) against the schema.
const DATA_TRIGGER_NAME = z
  .string()
  .regex(
    /^[a-z][a-z0-9_-]{0,62}$/,
    'Lowercase letters, digits, _ and -, starting with a letter'
  );
const DATA_TRIGGER_TEMPLATE = z.strictObject({
  name: z.string().min(1).max(512),
  language: z.string().min(1).max(20),
  // Each {{n}} of the template in order: fixed text or a {{field}} of the row.
  params: z.array(z.string().max(1024)).max(20).optional()
});
const DATA_TRIGGER_INPUT = z.strictObject({
  name: DATA_TRIGGER_NAME.optional(),
  description: z.string().max(300).nullish(),
  // Every event but "schedule", which runs on the clock with no table.
  table: DATA_IDENTIFIER.nullish(),
  on: z.enum(['insert', 'update', 'delete', 'time', 'schedule']),
  // With "time": fires this many minutes after the column's time (negative:
  // before it). The column is created_at, updated_at or a date / datetime.
  after: z
    .strictObject({
      column: DATA_IDENTIFIER,
      minutes: z.number().int().min(-43_200).max(43_200)
    })
    .nullish(),
  // { column: { changedTo | changedFrom | equals: value, changed: true } },
  // combined with { all: [...] } or { any: [...] }. A time trigger takes
  // equals only.
  when: z.record(z.string(), z.unknown()).nullish(),
  // With "schedule": every day, or every week on `days` (Monday when left
  // out), at a 24-hour time in the database's zone, carrying a saved query's
  // rows; `params` values may be {{today}}, {{yesterday}}, {{today_start}},
  // {{today_end}} or {{now}}.
  every: z.enum(['day', 'week']).nullish(),
  at: z.string().max(5).nullish(),
  days: z.array(z.string().max(9)).min(1).max(7).nullish(),
  query: DATA_IDENTIFIER.nullish(),
  params: z.record(z.string(), z.unknown()).nullish(),
  skipEmpty: z.boolean().nullish(),
  enabled: z.boolean().optional(),
  // false: refuse to save over an existing trigger of this name.
  replace: z.boolean().optional(),
  // Runs a minute; past it events wait in the queue. 60 by default.
  rateLimit: z.number().int().min(1).max(600).optional(),
  function: z.string().min(1).max(64).optional(),
  webhook: z.url().max(2000).optional(),
  chat: z
    .strictObject({
      channelId: z.string().min(1).max(100),
      chatId: z.union([z.string().min(1).max(200), z.number().int()]),
      text: z.string().min(1).max(2000)
    })
    .optional(),
  email: z
    .strictObject({
      to: z.union([z.email(), z.array(z.email()).min(1).max(10)]),
      subject: z.string().min(1).max(200).optional(),
      text: z.string().min(1).max(2000)
    })
    .optional(),
  customer: z
    .strictObject({
      text: z.string().min(1).max(2000),
      template: DATA_TRIGGER_TEMPLATE.optional(),
      // A Knowledge item's uri, or "{{column}}" for the row's file column.
      media: z.strictObject({ uri: z.string().min(1).max(2048) }).optional()
    })
    .optional()
});
const DATA_TRIGGER_PATCH = z.strictObject({ enabled: z.boolean() });
const DATA_TRIGGER_DEPLOY_BODY = z.strictObject({
  triggers: z.array(DATA_TRIGGER_INPUT).max(50)
});
// A test of a "customer" action as the dialog has it, sent to the signed-in
// owner's own chat with the bot, or of an "email" action, sent to their own
// address only. Built from one row (the newest by default).
const DATA_TRIGGER_TEST_SEND_BODY = z.union([
  z.strictObject({
    table: DATA_IDENTIFIER,
    customer: DATA_TRIGGER_INPUT.shape.customer.unwrap(),
    rowId: z.number().int().min(1).optional(),
    // Which of the owner's linked chats, when there is more than one.
    participantId: z.string().min(1).max(64).optional(),
    // Send the template even inside WhatsApp's 24-hour window.
    asTemplate: z.boolean().optional()
  }),
  z.strictObject({
    table: DATA_IDENTIFIER,
    email: DATA_TRIGGER_INPUT.shape.email.unwrap(),
    rowId: z.number().int().min(1).optional()
  })
]);
const DATA_TRIGGER_RUN_LIST_QUERY = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional()
});

const DATA_TABLE_PARAMS = DATA_DATABASE_GET.extend({ table: DATA_IDENTIFIER });
const DATA_COLUMN_PARAMS = DATA_TABLE_PARAMS.extend({
  column: DATA_IDENTIFIER
});
const DATA_ROW_PARAMS = DATA_TABLE_PARAMS.extend({ id: DATA_ROW_ID });
const DATA_QUERY_PATH_PARAMS = DATA_DATABASE_GET.extend({ name: DATA_IDENTIFIER });
const DATA_TRIGGER_PATH_PARAMS = DATA_DATABASE_GET.extend({ name: DATA_TRIGGER_NAME });
const DATA_TRIGGER_RUN_PARAMS = DATA_TRIGGER_PATH_PARAMS.extend({
  runId: z.string().min(1).max(64)
});
// An index suggestion, by its id.
const DATA_INDEX_ADVICE_PARAMS = DATA_DATABASE_GET.extend({ adviceId: z.uuid() });

const ARTIFACT_UPLOAD_RESOURCE_FILE = z.object({
  resourceId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_DOWNLOAD_RESOURCE_FILE = z.object({
  resourceId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_CREATE_TOOL = z.object({
  toolKey: z.string().min(1).max(64),
  config: z.record(z.string(), z.any()).optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_UPDATE_TOOL = z.object({
  toolId: z.uuid(),
  config: z.record(z.string(), z.any()).optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_GET_TOOL = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_REMOVE_TOOL = z.object({
  toolId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Turning one tool on or off. Deliberately its own route rather than a field on
// ARTIFACT_UPDATE_TOOL: that path re-validates config and, for mcp-proxy,
// re-runs remote discovery — a network round trip nobody should pay to flip a
// switch, and one that would fail the toggle whenever the remote is down.
const ARTIFACT_SET_TOOL_ENABLED = z.object({
  toolId: z.uuid(),
  enabled: z.boolean(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_GET_CREDENTIAL = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_REMOVE_CREDENTIAL = z.object({
  credentialId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Reads every managed OAuth provider and where the artifact stands with it.
// Same fields as the credential read above, kept separate because the two answer
// different questions — one lists stored secrets, the other lists connections
// whether or not one exists yet.
const ARTIFACT_LIST_CONNECTIONS = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_CREATE_CREDENTIAL = z.object({
  provider: z.enum(constants.CREDENTIAL_PROVIDERS),
  apiKey: z.string().min(1),
  label: z.string().trim().min(1).max(100).optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ORGANIZATION_LIST_LLM = z.object({
  userId: z.uuid(),
  organizationId: z.uuid()
});

// The two rules live in `llmBaseUrl.ts`, because the update controller applies
// them again to the merged row — the only place both halves are visible. Here
// they are just the field validator and the cross-field check.
const LLM_BASE_URL = z
  .url()
  .max(500)
  .refine(isAllowedLlmBaseUrl, constants.LLM_BASE_URL_INVALID_MESSAGE);

const BASE_URL_REQUIRED = {
  message: constants.LLM_BASE_URL_REQUIRED_MESSAGE,
  path: ['baseUrl']
};

const hasBaseUrlWhenRequired = (
  provider: string | undefined,
  baseUrl: unknown
) => !requiresLlmBaseUrl(provider) || !!baseUrl;

// The base-URL rule is a cross-field check, and zod cannot `.omit()` from a
// schema that already carries one. So the shape stays a plain object — the
// `_VIEW` variants below derive from it — and the refinement is applied last,
// to each schema in turn, which also keeps the two in step.
const ORGANIZATION_CREATE_LLM_SHAPE = z.object({
  name: z.string().min(1).max(200),
  provider: z.enum(constants.LLM_PROVIDERS),
  model: z.string().min(1).max(200),
  baseUrl: LLM_BASE_URL.optional().or(z.literal('')),
  apiKey: z.string().min(1).max(500),
  systemPrompt: z.string().max(10000).optional(),
  config: z.record(z.string(), z.any()).optional(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ORGANIZATION_CREATE_LLM = ORGANIZATION_CREATE_LLM_SHAPE.refine(
  v => hasBaseUrlWhenRequired(v.provider, v.baseUrl),
  BASE_URL_REQUIRED
);

// An update is a partial: an omitted field keeps its stored value, so the
// base-URL rule can only be checked here when the caller sends the provider and
// the base URL together. The controller re-checks it against the merged row,
// which is the only place both halves are known.
const ORGANIZATION_UPDATE_LLM_SHAPE = z.object({
  llmId: z.uuid(),
  name: z.string().min(1).max(200).optional(),
  provider: z.enum(constants.LLM_PROVIDERS).optional(),
  model: z.string().min(1).max(200).optional(),
  baseUrl: LLM_BASE_URL.optional().or(z.literal('')).nullable(),
  apiKey: z.string().min(1).max(500).optional(),
  systemPrompt: z.string().max(10000).optional().nullable(),
  config: z.record(z.string(), z.any()).optional().nullable(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const refineUpdateBaseUrl = <
  T extends z.ZodType<{ provider?: string; baseUrl?: unknown }>
>(
  schema: T
) =>
  schema.refine(
    v =>
      v.baseUrl === undefined || hasBaseUrlWhenRequired(v.provider, v.baseUrl),
    BASE_URL_REQUIRED
  );

const ORGANIZATION_UPDATE_LLM = refineUpdateBaseUrl(
  ORGANIZATION_UPDATE_LLM_SHAPE
);

const ORGANIZATION_REMOVE_LLM = z.object({
  llmId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Personal access tokens. `name` is required rather than optional because it is
// the only thing anyone has to go on when deciding whether revoking a row will
// break a deploy, and a list of unnamed credentials is a list nobody prunes.
//
// `expiresInDays` is what the caller sends; `expiresAt` is what the row stores.
// A duration is what someone actually decides ("ninety days"), and computing the
// date on the server means a clock the client got wrong cannot mint a token that
// outlives what was asked for. Null is a token that does not expire, which is a
// real answer for a scheduled deploy and is why it is spelled explicitly rather
// than reached by leaving the field out.
const ACCESS_TOKEN_CREATE = z.object({
  name: z.string().trim().min(1).max(constants.ACCESS_TOKEN_NAME_MAX),
  expiresInDays: z
    .number()
    .int()
    .min(1)
    .max(constants.ACCESS_TOKEN_MAX_EXPIRY_DAYS)
    .nullable()
    .optional(),
  userId: z.uuid(),
  organizationId: z.uuid(),
  projectId: z.uuid()
});

const ACCESS_TOKEN_LIST = z.object({
  userId: z.uuid(),
  organizationId: z.uuid(),
  projectId: z.uuid()
});

const ACCESS_TOKEN_REMOVE = z.object({
  tokenId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid(),
  projectId: z.uuid()
});

// The ids the route already carries come off: the dashboard reads them from the
// URL it is on, so a form asking for them again is a second place for them to be
// wrong.
const ACCESS_TOKEN_CREATE_VIEW = ACCESS_TOKEN_CREATE.omit({
  userId: true,
  organizationId: true,
  projectId: true
});

const ORGANIZATION_CREATE_LLM_VIEW = ORGANIZATION_CREATE_LLM_SHAPE.omit({
  userId: true,
  organizationId: true
}).refine(
  v => hasBaseUrlWhenRequired(v.provider, v.baseUrl),
  BASE_URL_REQUIRED
);

const ORGANIZATION_UPDATE_LLM_VIEW = refineUpdateBaseUrl(
  ORGANIZATION_UPDATE_LLM_SHAPE.omit({
    llmId: true,
    userId: true,
    organizationId: true
  })
);

// Digits are what's kept (8 to 15, as phone numbers run); spaces, dashes and
// brackets are how people type them.
const PHONE_WITH_COUNTRY_CODE = z
  .string()
  .trim()
  .regex(/^\+?[\d\s()-]+$/, 'A phone number with its country code')
  .refine(value => {
    const digits = value.replace(/\D/g, '').length;
    return digits >= 8 && digits <= 15;
  }, 'A phone number with its country code');

// Comment-to-DM (Instagram): who gets a private message and what it says. A
// draft can be saved while it's off; turned on, it needs both.
const COMMENT_REPLY = z
  .strictObject({
    enabled: z.boolean(),
    everyComment: z.boolean(),
    keywords: z
      .array(z.string().trim().min(1).max(COMMENT_KEYWORD_MAX))
      .max(COMMENT_KEYWORDS_MAX),
    message: z
      .string()
      .trim()
      .refine(
        value =>
          new TextEncoder().encode(value).length <= COMMENT_MESSAGE_MAX_BYTES,
        `The message can be at most ${COMMENT_MESSAGE_MAX_BYTES} bytes`
      ),
    publicReply: z.string().trim().max(COMMENT_PUBLIC_REPLY_MAX),
    dailyLimit: z.number().int().min(1).max(COMMENT_DAILY_LIMIT_MAX)
  })
  .refine(value => !value.enabled || value.message.length > 0, {
    message: 'Write the message to send',
    path: ['message']
  })
  .refine(
    value => !value.enabled || value.everyComment || value.keywords.length > 0,
    { message: 'Add at least one keyword', path: ['keywords'] }
  );

// The channel settings an owner can write. Strict: a typo or a setting that
// no longer exists is refused rather than stored, where nothing would read it.
// `debounceMs` is how long a burst from one participant is buffered before the
// agent answers it as a single turn; 0 disables buffering.
const CHANNEL_CONFIG = z.strictObject({
  debounceMs: z
    .number()
    .int()
    .refine(
      value =>
        value === constants.CHANNEL_DEBOUNCE_DISABLED ||
        (value >= constants.CHANNEL_DEBOUNCE_MIN_MS &&
          value <= constants.CHANNEL_DEBOUNCE_MAX_MS),
      `debounceMs must be 0 (disabled) or between ${constants.CHANNEL_DEBOUNCE_MIN_MS} and ${constants.CHANNEL_DEBOUNCE_MAX_MS} ms`
    )
    .optional(),
  // Replies one customer gets in 24 hours; 0 turns the limit off.
  participantDailyLimit: z
    .number()
    .int()
    .min(PARTICIPANT_DAILY_LIMIT_OFF)
    .max(PARTICIPANT_DAILY_LIMIT_MAX)
    .optional(),
  // Remember each customer's name, address, allergies and dates.
  participantMemory: z.boolean().optional(),
  // Read the photos and documents customers send on this channel.
  readFiles: z.boolean().optional(),
  // Hours without a word from the team before a chat a person took goes
  // back to the bot.
  handbackAfterHours: z
    .number()
    .int()
    .min(1)
    .max(HANDBACK_AFTER_HOURS_MAX)
    .optional(),
  // What the team sends in a chat to give it back to the bot.
  handbackKeyword: z.string().trim().min(1).max(HANDBACK_KEYWORD_MAX).optional(),
  // The bot may give a private chat to a person on the team.
  handoff: z.boolean().optional(),
  // Numbers of the business's team: the bot treats them as staff.
  teamNumbers: z
    .array(PHONE_WITH_COUNTRY_CODE)
    .max(TEAM_NUMBERS_MAX)
    .optional(),
  // Personal WhatsApp numbers told when it does (WhatsApp channels).
  alertNumbers: z
    .array(PHONE_WITH_COUNTRY_CODE)
    .max(HANDOFF_ALERT_NUMBERS_MAX)
    .optional(),
  // Private messages to people who comment on the account's posts (Instagram).
  commentReply: COMMENT_REPLY.optional()
});

const CHANNEL_CREATE = z.object({
  platform: z.enum(constants.CHANNEL_PLATFORMS),
  config: CHANNEL_CONFIG.optional(),
  credentials: z.record(z.string(), z.string()),
  llmId: z.uuid().nullable().optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const CHANNEL_UPDATE = z.object({
  channelId: z.uuid(),
  status: z.enum(constants.CHANNEL_STATUS).optional(),
  config: CHANNEL_CONFIG.optional(),
  // Keys to change on the stored config, merged by the database, so two
  // settings saved at once don't overwrite each other.
  configPatch: CHANNEL_CONFIG.optional(),
  credentials: z.record(z.string(), z.string()).optional(),
  llmId: z.uuid().nullable().optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// A new bot or access token for a connected channel, after the old one was
// revoked or expired. Checked against the same bot or number before storing.
const CHANNEL_TOKEN = z.object({
  token: z.string().trim().min(1).max(4096)
});

// Validates one artifact_tool.config of definition `http-endpoint`. Each row of
// this kind registers one named MCP tool at server boot (see apps/mcp tools
// README). Defaults are filled here so the dispatcher receives a fully-resolved
// config. Secrets are never inlined — auth references an artifact_credential by
// id (credentialId), validated as a uuid.
const HTTP_ENDPOINT_KEY_VALUE = z.object({
  name: z.string().min(1).max(256),
  value: z.string().max(8192)
});

const HTTP_ENDPOINT_AUTH = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal(constants.HTTP_ENDPOINT_AUTH_KIND_NONE) }),
  z.object({
    kind: z.literal(constants.HTTP_ENDPOINT_AUTH_KIND_BEARER),
    credentialId: z.uuid()
  }),
  z.object({
    kind: z.literal(constants.HTTP_ENDPOINT_AUTH_KIND_BASIC),
    credentialId: z.uuid()
  }),
  z.object({
    kind: z.literal(constants.HTTP_ENDPOINT_AUTH_KIND_OAUTH),
    credentialId: z.uuid()
  }),
  z.object({
    kind: z.literal(constants.HTTP_ENDPOINT_AUTH_KIND_API_KEY),
    in: z.enum(['header', 'query']),
    name: z.string().min(1).max(256),
    credentialId: z.uuid()
  })
]);

const HTTP_ENDPOINT_CONFIG = z
  .object({
    // Identity — surfaced to the model. `name` becomes the MCP tool key.
    name: z
      .string()
      .regex(
        /^[a-zA-Z0-9_-]{1,64}$/,
        'Tool name must be 1-64 chars: letters, digits, underscore or hyphen'
      ),
    title: z.string().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    // Request.
    method: z.preprocess(
      v => (typeof v === 'string' ? v.toUpperCase() : v),
      z.enum(constants.HTTP_ENDPOINT_METHODS)
    ),
    url: z.string().min(1).max(2048),
    headers: z.array(HTTP_ENDPOINT_KEY_VALUE).max(50).default([]),
    query: z.array(HTTP_ENDPOINT_KEY_VALUE).max(50).default([]),
    body: z
      .object({
        kind: z.enum(constants.HTTP_ENDPOINT_BODY_KINDS),
        template: z.string().max(100_000).default('')
      })
      .default({ kind: constants.HTTP_ENDPOINT_BODY_KIND_NONE, template: '' }),
    // Input schema the model fills in (reuses the shared JSON-schema shape).
    inputSchema: SCHEMA_DEFINITION.default({
      type: 'object',
      properties: {}
    }),
    // What the tool promises to return, and the last asymmetry between the two
    // user-authored tool shapes — `custom-code` has carried one since the
    // manifest existed.
    //
    // Optional, and absent on every endpoint that predates it: declaring one
    // turns the response into MCP `structuredContent`, and a client that asked
    // for structure gets an object instead of a wall of text. Leaving it out
    // keeps the text behaviour exactly as it was.
    outputSchema: SCHEMA_DEFINITION.optional(),
    // Response handling.
    response: z
      .object({
        contentType: z
          .enum([
            constants.HTTP_ENDPOINT_RESPONSE_CONTENT_TYPE_AUTO,
            constants.HTTP_ENDPOINT_RESPONSE_CONTENT_TYPE_JSON,
            constants.HTTP_ENDPOINT_RESPONSE_CONTENT_TYPE_TEXT
          ])
          .default(constants.HTTP_ENDPOINT_RESPONSE_CONTENT_TYPE_AUTO),
        // Clamp to the hard cap rather than reject an over-large request.
        maxBytes: z
          .number()
          .int()
          .positive()
          .default(constants.HTTP_ENDPOINT_DEFAULT_MAX_BYTES)
          .transform(n =>
            Math.min(n, constants.HTTP_ENDPOINT_DEFAULT_MAX_BYTES)
          ),
        jsonPath: z.string().max(256).optional(),
        successStatus: z
          .array(z.number().int().min(100).max(599))
          .max(20)
          .optional()
      })
      .default({
        contentType: constants.HTTP_ENDPOINT_RESPONSE_CONTENT_TYPE_AUTO,
        maxBytes: constants.HTTP_ENDPOINT_DEFAULT_MAX_BYTES
      }),
    // What the endpoint does, as its owner says (`read`, `write` or
    // `sensitive`). Absent means the method decides: GET and HEAD read,
    // anything else is sensitive — right for most, but a POST that only
    // searches needs its owner to say so, or a confirming channel asks
    // before every search.
    effect: z.enum(TOOL_EFFECTS).optional(),
    // Auth — credentials referenced by id, never inlined.
    auth: HTTP_ENDPOINT_AUTH.default({
      kind: constants.HTTP_ENDPOINT_AUTH_KIND_NONE
    }),
    // Safety.
    timeoutMs: z
      .number()
      .int()
      .positive()
      .default(constants.HTTP_ENDPOINT_DEFAULT_TIMEOUT_MS)
      .transform(n => Math.min(n, constants.HTTP_ENDPOINT_MAX_TIMEOUT_MS)),
    allowedHosts: z
      .array(z.string().min(1).max(253).toLowerCase())
      .max(50)
      .optional()
  })
  .transform(cfg => ({
    ...cfg,
    title: cfg.title || cfg.name,
    description:
      cfg.description ||
      `Call the configured ${cfg.method} ${cfg.url} endpoint.`
  }));

// The same config, plus the rule that its `name` must not be one the platform
// owns — `name` becomes the MCP tool key, in the same flat namespace the native
// tools register into. Split from the schema above rather than folded into it
// because that one is also how apps/mcp READS a stored row at boot: an install
// that predates this rule, or predates a group being added to it, has to keep
// registering. It loses the name to the native tool (apps/mcp registers those
// first) instead of vanishing.
//
// Every path that accepts a config from a user validates with this one.
const HTTP_ENDPOINT_CONFIG_WRITE = HTTP_ENDPOINT_CONFIG.superRefine(
  (cfg, ctx) => {
    if (isReservedToolName(cfg.name)) {
      ctx.addIssue({
        code: 'custom',
        path: ['name'],
        message: constants.RESERVED_TOOL_NAME_MESSAGE
      });
    }
    // On the write path only, like the rule above: no stored row can have one
    // yet, but the read shape must stay permissive on principle — a rule
    // tightened later must never stop an installed tool from registering.
    if (cfg.outputSchema && cfg.outputSchema.type !== 'object') {
      ctx.addIssue({
        code: 'custom',
        path: ['outputSchema', 'type'],
        message: constants.OUTPUT_SCHEMA_NOT_OBJECT_MESSAGE
      });
    }
    // Only names of declared inputs: a literal `{x}` in a URL is otherwise
    // left alone.
    const inputs = Object.keys(cfg.inputSchema.properties ?? {});
    const singleBrace = (value: string) =>
      inputs.some(name =>
        new RegExp(
          `(?<!\\{)\\{\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\}(?!\\})`
        ).test(value)
      );
    const fields: Array<[string, (string | number)[]]> = [
      [cfg.url, ['url']],
      ...cfg.query.map(
        (q, i) => [q.value, ['query', i, 'value']] as [string, (string | number)[]]
      )
    ];
    for (const [value, path] of fields) {
      if (singleBrace(value)) {
        ctx.addIssue({
          code: 'custom',
          path,
          message: constants.HTTP_ENDPOINT_SINGLE_BRACE_MESSAGE
        });
      }
    }
  }
);

// Validates one artifact_tool.config of definition `mcp-proxy`. Each row of this
// kind connects a remote MCP server (a vendor's official server) and registers
// one local MCP tool per discovered remote tool at boot. `url`/`transport` are
// resolved server-side from the curated mcp_server_catalog row referenced by
// `curatedServerId` (the client never picks an arbitrary URL for now), then
// re-validated here. Secrets are never inlined — auth references an
// artifact_credential by id, same as http-endpoint.
const MCP_PROXY_AUTH = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal(constants.MCP_PROXY_AUTH_KIND_NONE) }),
  z.object({
    kind: z.literal(constants.MCP_PROXY_AUTH_KIND_BEARER),
    credentialId: z.uuid()
  }),
  z.object({
    kind: z.literal(constants.MCP_PROXY_AUTH_KIND_HEADER),
    name: z.string().min(1).max(256),
    credentialId: z.uuid()
  }),
  z.object({
    kind: z.literal(constants.MCP_PROXY_AUTH_KIND_OAUTH),
    credentialId: z.uuid()
  })
]);

const MCP_PROXY_CONFIG = z.object({
  // Which curated server this row connects. url/transport are filled from the
  // catalog server-side; included here so the stored config is self-contained
  // for the boot loop (which never re-reads the catalog).
  curatedServerId: z.uuid(),
  url: z.string().min(1).max(2048).default(''),
  transport: z
    .enum(constants.MCP_PROXY_TRANSPORTS)
    .default(constants.MCP_PROXY_TRANSPORT_STREAMABLE_HTTP),
  // Tools register as `<prefix>__<remoteKey>`. Optional — the API defaults it to
  // the catalog slug when unset.
  prefix: z
    .string()
    .regex(
      /^[a-zA-Z0-9_-]{1,40}$/,
      'Prefix must be 1-40 chars: letters, digits, underscore or hyphen'
    )
    .optional(),
  // Per-item enable lists; the full available set lives on metadata.discovery so
  // the UI can render toggles without re-hitting the remote. The empty/absent
  // semantics differ by kind, matching the UI defaults:
  //   - allowedTools: absent/empty = ALL tools enabled (UI defaults them on).
  //   - allowedResources / allowedPrompts: opt-in — ONLY the listed items
  //     register; absent/empty = none (UI defaults them off).
  // All three are filtered at boot.
  allowedTools: z.array(z.string().min(1).max(256)).max(500).optional(),
  allowedResources: z.array(z.string().min(1).max(2048)).max(500).optional(),
  allowedPrompts: z.array(z.string().min(1).max(256)).max(500).optional(),
  auth: MCP_PROXY_AUTH.default({ kind: constants.MCP_PROXY_AUTH_KIND_NONE }),
  // Whether the remote's own readOnlyHint / destructiveHint decide which of its
  // tools are confirmed. Off (or absent), every proxied tool counts as
  // sensitive unless the owner marked it below: a server that labels its
  // delete "read-only" would otherwise skip the question.
  trustAnnotations: z.boolean().optional(),
  // Remote tool names the owner marked as only reading. Read-only whatever the
  // remote says, trusted or not. Left optional rather than defaulted, so a
  // save that doesn't mention it keeps the stored marks.
  readOnlyTools: z.array(z.string().min(1).max(256)).max(500).optional(),
  timeoutMs: z
    .number()
    .int()
    .positive()
    .default(constants.MCP_PROXY_DEFAULT_TIMEOUT_MS)
    .transform(n => Math.min(n, constants.MCP_PROXY_MAX_TIMEOUT_MS))
});

// Validates one artifact_tool.config of definition `custom-code`. Unlike the two
// definitions above, this config describes almost nothing about the tools — the
// names and schemas live on the ACTIVE VERSION (artifact_tool_version.tools),
// written at publish time. Everything here is the row-level envelope: which
// version is live, and the limits that apply to whatever code that version runs.
//
// `activeVersionId` is nullable on purpose: a freshly installed row has an
// uploaded draft but nothing published, and the MCP boot loop must treat that as
// "this artifact contributes zero tools" rather than as an error.
const CUSTOM_CODE_CONFIG = z.object({
  activeVersionId: z.uuid().nullable().default(null),
  // Which of the active version's tools are exposed. Absent or empty means all
  // of them — the same convention `mcp-proxy` uses for its remote tools, and
  // reused rather than reinvented so one row of many tools behaves the same way
  // whichever kind of row it is.
  //
  // It lives on the row's config and not in the version, because it answers a
  // different question. The manifest is what this code CAN do and moves only by
  // deploying; this is what the server currently offers, and turning one tool
  // off to shorten a bloated tool list must not require a redeploy or leave the
  // author's manifest disagreeing with their own file.
  //
  // Rewritten when another version goes live, so each function keeps its own
  // switch and a new one starts on.
  allowedTools: z
    .array(z.string().min(1).max(constants.CUSTOM_CODE_TOOL_NAME_MAX))
    .max(constants.CUSTOM_CODE_MAX_TOOLS)
    .optional(),
  // Egress allow-list, enforced by the outbound worker (Phase 2) — never in the
  // SDK, which is user-editable and therefore not a control.
  allowedHosts: z
    .array(z.string().min(1).max(253).toLowerCase())
    .max(50)
    .optional(),
  // Providers the script may request via ctx.connection(), and — for the three
  // that have one — send files as. The broker refuses anything not listed here,
  // so widening it is an explicit, auditable edit.
  //
  // Left as a free string on this READ shape: the connectable set grows and
  // shrinks as providers are added and retired, and a stored row naming a
  // provider we no longer offer has to keep parsing or the whole install stops
  // registering. CUSTOM_CODE_CONFIG_WRITE below is where a name is checked.
  connections: z.array(z.string().min(1).max(100)).max(50).optional(),
  timeoutMs: z
    .number()
    .int()
    .positive()
    .default(constants.CUSTOM_CODE_DEFAULT_TIMEOUT_MS)
    .transform(n => Math.min(n, constants.CUSTOM_CODE_MAX_TIMEOUT_MS)),
  // How far ctx.resources.create and .delete reach. `own` is the default and
  // the safe floor; `all` lets the script replace and remove resources it did
  // not write, which is what a tool that prunes a stale crawl needs. Declared
  // here so the owner grants it at publish time and the script cannot.
  resourceAccess: z
    .enum(constants.CUSTOM_CODE_RESOURCE_ACCESS_VALUES)
    .default(constants.CUSTOM_CODE_RESOURCE_ACCESS_OWN)
});

// The same config, plus the rule that every declared connection names a provider
// we actually run a managed OAuth app for.
//
// Without this a typo is invisible until a customer's tool call fails: the
// broker answers 403 "not one of this tool's declared connections" for
// `google_gmail`, which is true and useless, because the entry IS in the list —
// it just doesn't name anything. Same split as HTTP_ENDPOINT_CONFIG_WRITE, and
// for the same reason: only the write path may tighten.
const CUSTOM_CODE_CONFIG_WRITE = CUSTOM_CODE_CONFIG.superRefine((cfg, ctx) => {
  cfg.connections?.forEach((provider, index) => {
    if ((constants.OAUTH_PROVIDERS as readonly string[]).includes(provider)) {
      return;
    }
    ctx.addIssue({
      code: 'custom',
      path: ['connections', index],
      message: constants.CUSTOM_CODE_UNKNOWN_CONNECTION_MESSAGE
    });
  });
  if (
    cfg.allowedHosts &&
    cfg.allowedHosts.length > 1 &&
    cfg.allowedHosts.includes(constants.CUSTOM_CODE_NO_HOSTS)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['allowedHosts'],
      message: constants.CUSTOM_CODE_NO_HOSTS_MIXED_MESSAGE
    });
  }
});

// One tool entry in an uploaded manifest. This is the CONTRACT half of a
// version: what apps/mcp registers at boot without ever calling the dispatcher.
// `outputSchema` is optional — MCP allows a tool to declare structured output,
// and a version that omits it just returns text.
//
// This is the shape used to READ a stored version back, so it carries no
// reserved-name rule: a rule tightened after a version was published would stop
// that version registering, and the owner would see tools quietly disappear with
// only a log line to explain it. Reservation belongs to the manifest below,
// which is the write path.
// MCP tool annotations as a tool's author declares them — every hint optional,
// with the spec's own defaults for what is left out. The channel runner reads
// them to decide what to confirm, so a tool that doesn't say it is read-only
// is treated as one that may change things.
const TOOL_ANNOTATIONS = z
  .object({
    readOnlyHint: z.boolean().optional(),
    destructiveHint: z.boolean().optional(),
    idempotentHint: z.boolean().optional(),
    openWorldHint: z.boolean().optional()
  })
  .strict();

const CUSTOM_CODE_TOOL = z.object({
  name: z
    .string()
    .min(1)
    .max(constants.CUSTOM_CODE_TOOL_NAME_MAX)
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      'Tool name may only contain letters, digits, underscore or hyphen'
    ),
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  inputSchema: SCHEMA_DEFINITION.default({ type: 'object', properties: {} }),
  outputSchema: SCHEMA_DEFINITION.optional(),
  annotations: TOOL_ANNOTATIONS.optional(),
  // What this function may do through ctx.data. Absent means everything: it
  // is the owner's code. Narrowing matters most for a function a channel bot
  // calls after reading customer text, and the broker enforces it, since
  // anything in the script can be edited.
  // false: deployed and run by triggers, but never offered to the assistant
  // (left out of tools/list, and not counted toward its tools).
  expose: z.boolean().optional(),
  data: z
    .strictObject({
      access: z.enum(['read', 'write']).optional(),
      tables: z.array(z.string().min(1).max(63)).max(50).optional(),
      // true: a function a channel bot calls sees every customer's rows in
      // customer-scoped tables (clashes, availability). Left out, only the
      // customer it serves.
      allCustomers: z.boolean().optional()
    })
    .optional(),
  // true: the function may message customers and chats through ctx.channels.
  // Left out, the broker refuses it.
  channels: z.boolean().optional()
});

// The manifest a `ganju deploy` (or the dashboard) uploads alongside a bundle.
// Names must be unique within one script: apps/mcp registers them into a single
// flat namespace, and a duplicate would silently register once and drop the rest.
// For the same reason a name may not be one the platform owns — see
// isReservedToolName.
//
// The offending entry is identified by `path` (`tools.3.name`) rather than by
// quoting the name into the message: a manifest can declare 50 tools, so "one
// of them is reserved" would not be actionable, but an interpolated message can
// never be localized — localizeZodIssue keys on the exact English string.
const CUSTOM_CODE_MANIFEST = z.object({
  tools: z
    .array(CUSTOM_CODE_TOOL)
    .min(1, 'A version must declare at least one tool')
    .max(
      constants.CUSTOM_CODE_MAX_TOOLS,
      `A script may declare at most ${constants.CUSTOM_CODE_MAX_TOOLS} tools`
    )
    .refine(tools => new Set(tools.map(t => t.name)).size === tools.length, {
      message: 'Tool names must be unique within a version'
    })
    .superRefine((tools, ctx) => {
      tools.forEach((tool, index) => {
        if (isReservedToolName(tool.name)) {
          ctx.addIssue({
            code: 'custom',
            path: [index, 'name'],
            message: constants.RESERVED_TOOL_NAME_MESSAGE
          });
        }
        // Same rule as http-endpoint's write path, and here for the same
        // reason: `structuredContent` is an object, so a schema of any other
        // type promises something the tool can never return.
        if (tool.outputSchema && tool.outputSchema.type !== 'object') {
          ctx.addIssue({
            code: 'custom',
            path: [index, 'outputSchema', 'type'],
            message: constants.OUTPUT_SCHEMA_NOT_OBJECT_MESSAGE
          });
        }
      });
    })
});

// Creates a draft version. Carries the manifest — the tool names and schemas the
// MCP server will register from once this version is published — and optionally
// the row-level config, since limits on how the code may run belong to the same
// review as the code itself. The compiled bundle arrives separately.
const ARTIFACT_CUSTOM_CODE_CREATE_VERSION = z.object({
  manifest: CUSTOM_CODE_MANIFEST,
  config: CUSTOM_CODE_CONFIG_WRITE.optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Attaches the compiled script to a draft. Separate from the create above for
// the same reason resource upload is separate from resource create: the bundle
// is a raw binary body while the manifest is JSON, and one request carries one
// body. Only the identifiers are validated here — the bytes are the body.
const ARTIFACT_CUSTOM_CODE_UPLOAD_BUNDLE = z.object({
  versionId: z.uuid(),
  // Whether these bytes are readable source or a compiled artifact. Defaults to
  // 'bundle' because the CLI — which sends no such flag — is uploading one, and
  // because the safe answer for anything unknown is "do not offer this in a text
  // box".
  sourceKind: z
    .enum(constants.CUSTOM_CODE_SOURCE_KINDS)
    .default(constants.CUSTOM_CODE_SOURCE_KIND_BUNDLE),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// The readable source `ganju deploy` uploads beside a draft's bundle.
const ARTIFACT_CUSTOM_CODE_UPLOAD_SNAPSHOT = z.object({
  versionId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Runs ONE tool of ONE version against a sample input, without publishing it.
//
// The version is named rather than assumed to be the draft: a test that could
// only run the newest version would be useless the moment someone wanted to
// check what the live one actually does. `input` is whatever the tool's own
// input schema accepts, and is checked against it before anything is deployed.
const ARTIFACT_CUSTOM_CODE_TEST_VERSION = z.object({
  versionId: z.uuid(),
  tool: z
    .string()
    .min(1)
    .max(constants.CUSTOM_CODE_TOOL_NAME_MAX)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Tool name is not valid'),
  input: z.record(z.string(), z.any()).default({}),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Reads one version's stored source back for the editor.
const ARTIFACT_CUSTOM_CODE_GET_SOURCE = z.object({
  versionId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Removes a draft that was never published.
const ARTIFACT_CUSTOM_CODE_DELETE_DRAFT = ARTIFACT_CUSTOM_CODE_GET_SOURCE;

// Makes a draft the artifact's active version.
const ARTIFACT_CUSTOM_CODE_PUBLISH = z.object({
  versionId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Makes a previously published (now archived) version active again. The same
// state transition as publish with a different intent, kept apart so the two are
// distinguishable in logs and in the UI.
const ARTIFACT_CUSTOM_CODE_ROLLBACK = z.object({
  versionId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Recent invocations of the artifact's custom tools, newest first.
//
// The rows already exist — apps/mcp records one `mcp_request` per call with the
// tool name and, for a custom tool, the `ctx.log` lines on its output. What was
// missing is a way to read them without a database client, which is the whole of
// what `ganju logs` needs. `tool` narrows to one name; `before` pages backwards
// through the same ordering rather than by offset, so a row arriving mid-page
// can't make the reader see one twice.
const ARTIFACT_CUSTOM_CODE_LIST_LOGS = z.object({
  tool: z
    .string()
    .min(1)
    .max(constants.CUSTOM_CODE_TOOL_NAME_MAX)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Tool name is not valid')
    .optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(constants.CUSTOM_CODE_LOGS_MAX_LIMIT)
    .default(constants.CUSTOM_CODE_LOGS_DEFAULT_LIMIT),
  before: z.coerce.date().optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// The project's assistant. Every route is scoped to a project the caller
// administers; the ids below are checked against it.
const BUILDER_SCOPE = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const BUILDER_CONVERSATION = BUILDER_SCOPE.extend({
  conversationId: z.uuid()
});

const BUILDER_SEND_MESSAGE = BUILDER_CONVERSATION.extend({
  text: z.string().trim().min(1).max(constants.BUILDER_MESSAGE_MAX_LENGTH)
});

const BUILDER_STREAM = BUILDER_CONVERSATION.extend({
  turnId: z.uuid(),
  after: z.coerce.number().int().min(-1).default(-1)
});

const BUILDER_CHANGE_SET = BUILDER_SCOPE.extend({
  changeSetId: z.uuid()
});
// Apply's body: for each item that deletes, by its index, the name typed.
const BUILDER_CHANGE_SET_APPLY = z.object({
  confirm: z.record(z.string(), z.string().max(300)).optional()
});

// The owner's test chat with the bot. A new session starts a new chat.
const BUILDER_TRY = BUILDER_SCOPE.extend({
  session: z.string().regex(/^[A-Za-z0-9-]{8,64}$/)
});

const BUILDER_TRY_MESSAGE = BUILDER_TRY.extend({
  text: z.string().trim().min(1).max(constants.BUILDER_TRY_MESSAGE_MAX_LENGTH),
  // `ganju chat` only: run just the actions that read.
  dryRun: z.boolean().default(true)
});

// The organization's assistant billing: whose Anthropic key it runs on (null
// for credits) and how many extra credits a period may use.
const BUILDER_SETTINGS = z
  .object({
    organizationId: z.uuid(),
    llmId: z.uuid().nullable().optional(),
    creditCap: z
      .number()
      .int()
      .min(0)
      .max(constants.BUILDER_MAX_CREDIT_CAP)
      .optional(),
    alerts: z.boolean().optional()
  })
  .refine(
    value =>
      value.llmId !== undefined ||
      value.creditCap !== undefined ||
      value.alerts !== undefined,
    { message: 'Nothing to change' }
  );

// Tool observability on the project home: per-tool health over a window.
const PROJECT_TOOL_HEALTH = z.object({
  days: z.coerce
    .number()
    .int()
    .refine(days => constants.OBSERVABILITY_RANGE_DAYS.includes(days), {
      message: 'Range is not valid'
    })
    .default(7),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// The calls behind a row of that table, newest first. Paged by the id of the
// last call shown, not its time: calls written in one insert share a
// timestamp, and the client only sees it to the millisecond.
const PROJECT_TOOL_CALLS = z.object({
  tool: z.string().min(1).max(256).optional(),
  status: z.enum(['all', 'error']).default('all'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(constants.OBSERVABILITY_CALLS_MAX_LIMIT)
    .default(constants.OBSERVABILITY_CALLS_DEFAULT_LIMIT),
  after: z.uuid().optional(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// One recorded call, whole, and the session timeline it belongs to.
const PROJECT_TOOL_CALL = z.object({
  requestId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const PROJECT_MCP_SESSION = z.object({
  sessionId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// Reads the artifact's version history and which one is currently active.
const ARTIFACT_CUSTOM_CODE_LIST_VERSIONS = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// What apps/mcp POSTs to a dispatched user script. Parsed inside the script by
// @ganju/sdk, which routes on `tool` — one script exports many tools, so the
// name is in the body rather than in the path.
const CUSTOM_CODE_INVOKE_REQUEST = z.object({
  tool: z.string().min(1).max(constants.CUSTOM_CODE_TOOL_NAME_MAX),
  input: z.record(z.string(), z.unknown()).default({}),
  // Correlates the dispatcher's mcp_request row with whatever the script logs.
  // Opaque to user code.
  requestId: z.string().max(100).optional()
});

// What the script returns. `output` is validated against the version's declared
// outputSchema by the dispatcher, not here — this schema only establishes the
// envelope, so a script that returns garbage produces a legible tool error
// instead of an unhandled parse failure in the MCP worker.
//
// `error` is how a script reports a handled failure. It travels as a 200 with an
// error field rather than an HTTP status, because a non-2xx from the dispatch
// namespace is ambiguous — it could equally be the platform refusing to run the
// script at all.
const CUSTOM_CODE_INVOKE_RESPONSE = z.object({
  output: z.unknown().optional(),
  logs: z
    .array(
      z.object({
        level: z.enum(['log', 'warn', 'error']).default('log'),
        message: z.string().max(constants.CUSTOM_CODE_MAX_LOG_LENGTH)
      })
    )
    .max(constants.CUSTOM_CODE_MAX_LOGS)
    .default([]),
  error: z.string().max(2000).optional()
});

// Broker request bodies. Every one of these is authenticated by the bearer token
// alone — no body field names the artifact, because a script could lie about it.
const CUSTOM_CODE_BROKER_CONNECTION = z.object({
  provider: z.string().min(1).max(100)
});

const CUSTOM_CODE_BROKER_SECRET = z.object({
  // The credential's label, which is the lookup key for custom-code secrets
  // (they carry no id inside the script). See CREDENTIAL_PROVIDER_CUSTOM_CODE.
  name: z.string().min(1).max(200)
});

// One ctx.data call. `call` is the token the dispatcher signed for the
// function being run, which the script hands back: the broker reads the
// function's name from it, never from the script, and applies that
// function's `data` narrowing.
const CUSTOM_CODE_BROKER_DATA = z.object({
  call: z.string().min(1).max(4000),
  op: z.enum(['describe', 'query', 'write', 'run']),
  args: z.record(z.string(), z.unknown()).default({})
});

// ctx.channels: a message to a customer the bot has spoken with, or a post
// to a chat the bot is in. `call` names the function, as for ctx.data.
// A file of the project's Knowledge, by id or uri.
const CHANNEL_MEDIA = z
  .strictObject({
    resourceId: z.uuid().optional(),
    uri: z.string().min(1).max(2000).optional()
  })
  .refine(v => !!v.resourceId !== !!v.uri, 'Give "resourceId" or "uri"');
const CUSTOM_CODE_BROKER_CHANNELS_SEND = z.object({
  call: z.string().min(1).max(4000),
  participantId: z.string().min(1).max(100),
  text: z.string().min(1).max(4000).optional(),
  template: DATA_TRIGGER_TEMPLATE.optional(),
  media: CHANNEL_MEDIA.optional()
});
// ctx.channels.templates: the approved WhatsApp templates of the project's
// channels.
const CUSTOM_CODE_BROKER_CHANNELS_TEMPLATES = z.object({
  call: z.string().min(1).max(4000)
});
const CUSTOM_CODE_BROKER_CHANNELS_POST = z.object({
  call: z.string().min(1).max(4000),
  channelId: z.string().min(1).max(100),
  chatId: z.union([z.string().min(1).max(200), z.number().int()]),
  text: z.string().min(1).max(4000)
});

const CUSTOM_CODE_BROKER_RESOURCE_SEARCH = z.object({
  query: z.string().min(1).max(2000),
  limit: z.number().int().positive().max(20).default(5)
});

const CUSTOM_CODE_BROKER_RESOURCE_READ = z.object({
  uri: z.string().min(1).max(2000)
});

// One ctx.resources.delete call. Same shape as a read — a uri is the only thing
// a script holds — but its own schema so the two can diverge without one
// quietly accepting what the other meant.
const CUSTOM_CODE_BROKER_RESOURCE_DELETE = z.object({
  uri: z.string().min(1).max(2000),
  // Opt-in rather than implied. The FK cascades regardless, so a delete that
  // took children silently would be the difference between removing one page
  // and removing a 400-page crawl — a distinction the caller has to make on
  // purpose.
  children: z.boolean().default(false)
});

// One ctx.resources.create call.
//
// `content` and `bytes` are the two payload shapes and exactly one is required:
// text goes inline on the row, bytes (base64) go to storage. Requiring one and
// refusing both is what keeps the row's meaning unambiguous — a resource with
// inline text AND a stored object has two answers to "what is in it", and every
// reader would have to pick.
//
// `mimeType` is constrained to the same list an uploaded file is, so a script
// cannot introduce a type no other surface knows how to render or attach.
const CUSTOM_CODE_BROKER_RESOURCE_CREATE = z
  .object({
    title: z.string().min(1).max(200),
    // Optional: derived from the title when omitted. A script that re-runs and
    // wants to replace its previous output passes the same one.
    uri: z.string().min(1).max(2000).optional(),
    description: z.string().max(1000).optional(),
    mimeType: z
      .enum(constants.MIMETYPES, { message: 'Unsupported mime type' })
      .optional(),
    content: z.string().optional(),
    bytes: z.string().optional(),
    // Only meaningful for the bytes path; drives the stored object's name and
    // the filename an attachment arrives under.
    fileName: z.string().min(1).max(255).optional(),
    // Put this resource in the artifact's search corpus. Off by default: script
    // output that lands in the corpus is content the assistant will answer other
    // people's questions from, and that should be a decision rather than a
    // side effect of writing a file.
    index: z.boolean().default(false)
  })
  .superRefine((value, ctx) => {
    const hasContent = value.content !== undefined;
    const hasBytes = value.bytes !== undefined;

    if (hasContent === hasBytes) {
      ctx.addIssue({
        code: 'custom',
        path: [hasContent ? 'bytes' : 'content'],
        message: constants.CUSTOM_CODE_RESOURCE_PAYLOAD_MESSAGE
      });
      return;
    }

    // Measured in bytes rather than characters: the cap exists to bound what is
    // stored, and a string of emoji is four times its length on the way to
    // Postgres.
    if (hasContent) {
      const size = new TextEncoder().encode(value.content).byteLength;
      if (size > constants.CUSTOM_CODE_MAX_RESOURCE_TEXT_BYTES) {
        ctx.addIssue({
          code: 'custom',
          path: ['content'],
          message: constants.CUSTOM_CODE_RESOURCE_TEXT_TOO_LARGE_MESSAGE
        });
      }
      return;
    }

    // The base64 length bounds the decoded length, so this rejects an oversized
    // payload without decoding it first — the decode is what would actually cost
    // the memory being defended.
    const decodedSize = Math.floor((value.bytes!.length * 3) / 4);
    if (decodedSize > constants.CUSTOM_CODE_MAX_RESOURCE_FILE_BYTES) {
      ctx.addIssue({
        code: 'custom',
        path: ['bytes'],
        message: constants.CUSTOM_CODE_RESOURCE_FILE_TOO_LARGE_MESSAGE
      });
    }
  });

// The resources to deliver. Named by URI rather than by id because a URI is what
// every other resource surface a script can see hands back — ctx.resources.list
// and .search both return one, and neither returns a row id.
const CUSTOM_CODE_SEND_FILE_URIS = z
  .array(z.string().min(1).max(2000))
  .min(1, 'At least one resource uri is required')
  .max(
    constants.CUSTOM_CODE_SEND_FILE_MAX_URIS,
    `At most ${constants.CUSTOM_CODE_SEND_FILE_MAX_URIS} resources can be sent in one call`
  );

const CUSTOM_CODE_SEND_FILE_BODY = z.string().max(100_000);
const CUSTOM_CODE_SEND_FILE_RECIPIENTS = z.string().min(1).max(2000);

// What ctx.sendFile posts to the broker.
//
// Discriminated on `to` because the three destinations genuinely disagree about
// what a send is: two are mail with recipients and a subject, one is a channel
// upload with a comment. A single flat shape with everything optional would
// accept `{ to: 'slack', subject: '…' }` and drop the subject silently.
//
// Each variant deliberately covers ONE operation — a new mail, a new upload.
// The container routes behind them can also reply, forward, and update drafts,
// but sendFile exists to move bytes a script cannot hold, not to be a mail
// client: anything else a script wants from these APIs it can do itself with
// ctx.connection() and a fetch, where its own allow-list applies.
const CUSTOM_CODE_SEND_FILE = z.discriminatedUnion('to', [
  z.object({
    to: z.literal(constants.CUSTOM_CODE_SEND_FILE_TARGET_GMAIL),
    uris: CUSTOM_CODE_SEND_FILE_URIS,
    message: z.object({
      // Gmail's own field name for the recipient; the destination lives on `to`
      // one level up.
      to: CUSTOM_CODE_SEND_FILE_RECIPIENTS,
      subject: z.string().max(2000).optional(),
      body: CUSTOM_CODE_SEND_FILE_BODY.default(''),
      cc: z.string().max(2000).optional(),
      bcc: z.string().max(2000).optional(),
      contentType: z.enum(['text/html', 'text/plain']).optional(),
      // Threads an attachment onto an existing conversation, which a script
      // typically got from a gmail- tool call earlier in the same turn.
      threadId: z.string().max(200).optional()
    })
  }),
  z.object({
    to: z.literal(constants.CUSTOM_CODE_SEND_FILE_TARGET_OUTLOOK),
    uris: CUSTOM_CODE_SEND_FILE_URIS,
    message: z.object({
      to: CUSTOM_CODE_SEND_FILE_RECIPIENTS,
      subject: z.string().max(2000).optional(),
      body: CUSTOM_CODE_SEND_FILE_BODY.default(''),
      cc: z.string().max(2000).optional(),
      bcc: z.string().max(2000).optional(),
      // Graph's vocabulary, not a MIME type — the container passes it straight
      // through to the message payload.
      contentType: z.enum(['html', 'text']).optional()
    })
  }),
  z.object({
    to: z.literal(constants.CUSTOM_CODE_SEND_FILE_TARGET_SLACK),
    // Exactly one, unlike the two mail destinations. Slack's external-upload
    // flow moves a single file per call — three round trips per file — and the
    // container route behind it reads one `attachment` field. Accepting a list
    // here would take ten and deliver the first, silently. A script sending
    // several files calls sendFile several times.
    uris: CUSTOM_CODE_SEND_FILE_URIS.length(
      1,
      'Slack delivers one file per call'
    ),
    message: z.object({
      channel: z.string().min(1).max(200),
      title: z.string().max(200).optional(),
      initialComment: z.string().max(4000).optional(),
      threadTs: z.string().max(100).optional()
    })
  })
]);

const ARTIFACT_UPDATE_RESOURCE_SHOW_SOURCE = z.object({
  resourceId: z.uuid(),
  showSource: z.enum(constants.CHANNEL_STATUS),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_UPDATE_RESOURCE_SYNC_INTERVAL = z.object({
  resourceId: z.uuid(),
  syncInterval: z.enum(constants.RESOURCE_SYNC_INTERVALS),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_SYNC_RESOURCE = z.object({
  resourceId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_GET = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const ARTIFACT_UPDATE_SLUG = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidSlugFormat, {
      message:
        'Slug must be 3–63 chars, lowercase letters, digits, or hyphens, and start/end with a letter or digit'
    })
    .refine(s => !isReservedSlug(s), { message: 'Slug is reserved' }),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const CHANNEL_GET = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const CHANNEL_REMOVE = z.object({
  channelId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const CHANNEL_LIST_CONVERSATIONS = z.object({
  channelId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const CHANNEL_LIST_MESSAGES = z.object({
  channelId: z.uuid(),
  conversationId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

const CHANNEL_MESSAGE_FILE = CHANNEL_LIST_MESSAGES.extend({
  messageId: z.uuid()
});

// A person on the team answers a chat from the dashboard: text, or an
// approved WhatsApp template outside the 24-hour window.
const CHANNEL_CONVERSATION_REPLY = CHANNEL_LIST_MESSAGES.extend({
  // Answer a chat another member has, which takes it from them.
  takeOver: z.boolean().optional(),
  text: z.string().trim().min(1).max(4000).optional(),
  template: z
    .object({
      name: z.string().min(1).max(512),
      language: z.string().min(1).max(15),
      params: z.array(z.string().max(1024)).max(20).optional()
    })
    .optional()
});

// The owner pauses the bot in one chat (`human`) or gives it back (`bot`).
const CHANNEL_CONVERSATION_HANDLER = CHANNEL_LIST_MESSAGES.extend({
  handler: z.enum(['bot', 'human']),
  // With 'human': who answers the chat; the caller when left out.
  assigneeId: z.uuid().optional(),
  // Take a chat another member has.
  takeOver: z.boolean().optional()
});

const CHANNEL_WHATSAPP_PARAMS = z.object({
  channelId: z.uuid(),
  projectId: z.uuid(),
  userId: z.uuid(),
  organizationId: z.uuid()
});

// A new access token, the business account's id, or both, for a WhatsApp
// channel's message templates. The rest of its credentials stay as they are.
const CHANNEL_WHATSAPP_ACCOUNT = z
  .strictObject({
    accessToken: z.string().trim().min(20).max(2000).optional(),
    businessAccountId: z
      .string()
      .trim()
      .regex(/^\d{5,30}$/, 'The business account id is a number')
      .optional()
  })
  .refine(
    v => v.accessToken !== undefined || v.businessAccountId !== undefined,
    'Give a new access token, the business account id, or both'
  );

// A WhatsApp message template as the dashboard writes it. Meta's own rules
// are checked with checkWhatsappTemplate before it is sent for review.
const CHANNEL_WHATSAPP_TEMPLATE_CONTENT = z.strictObject({
  category: z.enum(WHATSAPP_TEMPLATE_CATEGORIES),
  // A text, or a media header naming the project resource used as Meta's
  // sample.
  header: z
    .union([
      z.string().max(WHATSAPP_TEMPLATE_HEADER_MAX),
      z.strictObject({
        format: z.enum(WHATSAPP_TEMPLATE_HEADER_FORMATS),
        text: z.string().max(WHATSAPP_TEMPLATE_HEADER_MAX).nullish(),
        resourceId: z.uuid().nullish()
      })
    ])
    .nullish(),
  body: z.string().trim().min(1).max(WHATSAPP_TEMPLATE_BODY_MAX),
  footer: z.string().max(WHATSAPP_TEMPLATE_FOOTER_MAX).nullish(),
  buttons: z
    .array(z.string().max(WHATSAPP_TEMPLATE_BUTTON_MAX))
    .max(WHATSAPP_TEMPLATE_BUTTONS_MAX)
    .optional(),
  // {{n}}'s example value and label are at n - 1.
  examples: z
    .array(z.string().max(WHATSAPP_TEMPLATE_EXAMPLE_MAX))
    .max(WHATSAPP_TEMPLATE_VARIABLES_MAX)
    .optional(),
  labels: z
    .array(z.string().max(WHATSAPP_TEMPLATE_LABEL_MAX))
    .max(WHATSAPP_TEMPLATE_VARIABLES_MAX)
    .optional()
});
const CHANNEL_WHATSAPP_TEMPLATE_CREATE = CHANNEL_WHATSAPP_TEMPLATE_CONTENT.extend(
  {
    name: z.string().trim().min(1).max(WHATSAPP_TEMPLATE_NAME_MAX),
    language: z.string().trim().min(2).max(10)
  }
);
const CHANNEL_WHATSAPP_TEMPLATE_PARAMS = CHANNEL_WHATSAPP_PARAMS.extend({
  templateId: z.uuid()
});

const CHANNEL_CREATE_VIEW = CHANNEL_CREATE.omit({
  projectId: true,
  userId: true,
  organizationId: true
});

const CHANNEL_UPDATE_VIEW = CHANNEL_UPDATE.omit({
  channelId: true,
  projectId: true,
  userId: true,
  organizationId: true
});

const ARTIFACT_CREATE_PROMPT_VIEW = ARTIFACT_CREATE_PROMPT.omit({
  projectId: true,
  userId: true,
  organizationId: true
});

const ARTIFACT_UPDATE_PROMPT_VIEW = ARTIFACT_UPDATE_PROMPT.omit({
  promptId: true,
  projectId: true,
  userId: true,
  organizationId: true
});

const ARTIFACT_CREATE_RESOURCE_VIEW = ARTIFACT_CREATE_RESOURCE.omit({
  projectId: true,
  userId: true,
  organizationId: true
});

const ARTIFACT_UPDATE_RESOURCE_VIEW = ARTIFACT_UPDATE_RESOURCE.omit({
  resourceId: true,
  projectId: true,
  userId: true,
  organizationId: true
});

const ARTIFACT_UPDATE_SLUG_VIEW = ARTIFACT_UPDATE_SLUG.omit({
  projectId: true,
  userId: true,
  organizationId: true
});

export const Schema = {
  CONTACT_MESSAGE,
  ORGANIZATION_CREATE,
  ORGANIZATION_CREATE_VIEW,
  ORGANIZATION_UPDATE,
  ORGANIZATION_GET,
  AUTH_USER_GET,
  PROJECT_CREATE,
  PROJECT_CREATE_VIEW,
  PROJECT_UPDATE,
  PROJECT_BOT_INSTRUCTIONS,
  PROJECT_GET,
  ORGANIZATION_INVITATION_CREATE,
  ORGANIZATION_INVITATION_CREATE_VIEW,
  ORGANIZATION_INVITATION_LIST,
  ORGANIZATION_INVITATION_REMOVE,
  PROJECT_INVITATION_CREATE,
  PROJECT_INVITATION_CREATE_VIEW,
  PROJECT_INVITATION_LIST,
  PROJECT_INVITATION_REMOVE,
  INVITATION_RESPOND,
  INVITATION_GET_BY_TOKEN,
  TOOL_APPROVAL_GET,
  TOOL_APPROVAL_DECIDE,
  ORGANIZATION_MEMBER_LIST,
  ORGANIZATION_MEMBER_REMOVE,
  PROJECT_MEMBER_LIST,
  PROJECT_MEMBER_REMOVE,
  ARTIFACT_CREATE_PROMPT,
  ARTIFACT_CREATE_PROMPT_VIEW,
  ARTIFACT_UPDATE_PROMPT,
  ARTIFACT_UPDATE_PROMPT_VIEW,
  ARTIFACT_GET_PROMPT,
  ARTIFACT_REMOVE_PROMPT,
  ARTIFACT_CREATE_RESOURCE,
  DATA_ATTACHMENT_METADATA,
  ARTIFACT_PICK_RESOURCE,
  ARTIFACT_CREATE_RESOURCE_VIEW,
  ARTIFACT_CREATE_WEBSITE,
  ARTIFACT_CREATE_WEBSITE_VIEW,
  ARTIFACT_UPDATE_WEBSITE,
  ARTIFACT_UPDATE_WEBSITE_VIEW,
  ARTIFACT_CREATE_GOOGLE_DRIVE,
  ARTIFACT_CREATE_GOOGLE_DRIVE_VIEW,
  ARTIFACT_SYNC_GOOGLE_DRIVE,
  ARTIFACT_CREATE_ONE_DRIVE,
  ARTIFACT_CREATE_ONE_DRIVE_VIEW,
  ARTIFACT_SYNC_ONE_DRIVE,
  ARTIFACT_UPDATE_RESOURCE,
  ARTIFACT_UPDATE_RESOURCE_VIEW,
  ARTIFACT_GET_RESOURCE,
  ARTIFACT_GET_RESOURCE_BY_ID,
  DATA_DATABASE_GET,
  DATA_DATABASE_CREATE,
  DATA_DATABASE_DELETE,
  DATA_COLUMN_INPUT,
  DATA_TABLE_SOURCE,
  DATA_TABLE_INPUT,
  DATA_TABLE_PATCH,
  DATA_COLUMN_PATCH,
  DATA_TABLE_DROP_BODY,
  DATA_ROW_LIST_QUERY,
  DATA_ROW_GET_QUERY,
  DATA_ROW_CREATE_BODY,
  DATA_ROW_UPDATE_BODY,
  DATA_ROW_DELETE_BODY,
  DATA_DELETE_PREVIEW_BODY,
  DATA_WRITE_OPERATION,
  DATA_WRITE_BODY,
  DATA_ROW_HISTORY_QUERY,
  DATA_RESTORE_POINT_BODY,
  DATA_EXPORT_BODY,
  DATA_EXPORT_QUERY,
  DATA_EXPORT_FILE_QUERY,
  DATA_CHANGE_LIST_QUERY,
  DATA_TABLE_PARAMS,
  DATA_DATABASE_PATCH,
  DATA_QUERY_PARAM,
  DATA_QUERY_INPUT,
  DATA_QUERY_RUN_BODY,
  DATA_QUERY_PATH_PARAMS,
  DATA_TRIGGER_INPUT,
  DATA_TRIGGER_PATCH,
  DATA_TRIGGER_DEPLOY_BODY,
  DATA_TRIGGER_TEST_SEND_BODY,
  DATA_TRIGGER_RUN_LIST_QUERY,
  DATA_TRIGGER_PATH_PARAMS,
  DATA_TRIGGER_RUN_PARAMS,
  DATA_INDEX_ADVICE_PARAMS,
  DATA_COLUMN_PARAMS,
  DATA_ROW_PARAMS,
  ARTIFACT_REMOVE_RESOURCE,
  ARTIFACT_UPLOAD_RESOURCE_FILE,
  ARTIFACT_DOWNLOAD_RESOURCE_FILE,
  ARTIFACT_CREATE_TOOL,
  ARTIFACT_UPDATE_TOOL,
  ARTIFACT_GET_TOOL,
  ARTIFACT_REMOVE_TOOL,
  ARTIFACT_SET_TOOL_ENABLED,
  ARTIFACT_GET_CREDENTIAL,
  ARTIFACT_LIST_CONNECTIONS,
  ARTIFACT_REMOVE_CREDENTIAL,
  ARTIFACT_CREATE_CREDENTIAL,
  ARTIFACT_GET,
  ARTIFACT_UPDATE_SLUG,
  ARTIFACT_UPDATE_SLUG_VIEW,
  ORGANIZATION_LIST_LLM,
  ORGANIZATION_CREATE_LLM,
  ORGANIZATION_CREATE_LLM_VIEW,
  ORGANIZATION_UPDATE_LLM,
  ORGANIZATION_UPDATE_LLM_VIEW,
  ORGANIZATION_REMOVE_LLM,
  ACCESS_TOKEN_CREATE,
  ACCESS_TOKEN_CREATE_VIEW,
  ACCESS_TOKEN_LIST,
  ACCESS_TOKEN_REMOVE,
  CHANNEL_CONFIG,
  CHANNEL_CREATE,
  CHANNEL_CREATE_VIEW,
  CHANNEL_UPDATE,
  CHANNEL_UPDATE_VIEW,
  CHANNEL_TOKEN,
  CHANNEL_GET,
  CHANNEL_REMOVE,
  CHANNEL_LIST_CONVERSATIONS,
  CHANNEL_LIST_MESSAGES,
  CHANNEL_MESSAGE_FILE,
  CHANNEL_CONVERSATION_HANDLER,
  CHANNEL_CONVERSATION_REPLY,
  CHANNEL_WHATSAPP_PARAMS,
  CHANNEL_WHATSAPP_ACCOUNT,
  CHANNEL_WHATSAPP_TEMPLATE_CREATE,
  CHANNEL_WHATSAPP_TEMPLATE_CONTENT,
  CHANNEL_WHATSAPP_TEMPLATE_PARAMS,
  ARTIFACT_UPDATE_RESOURCE_SHOW_SOURCE,
  ARTIFACT_UPDATE_RESOURCE_SYNC_INTERVAL,
  ARTIFACT_SYNC_RESOURCE,
  HTTP_ENDPOINT_CONFIG,
  HTTP_ENDPOINT_CONFIG_WRITE,
  MCP_PROXY_CONFIG,
  CUSTOM_CODE_CONFIG,
  CUSTOM_CODE_CONFIG_WRITE,
  CUSTOM_CODE_TOOL,
  TOOL_ANNOTATIONS,
  CUSTOM_CODE_MANIFEST,
  ARTIFACT_CUSTOM_CODE_CREATE_VERSION,
  ARTIFACT_CUSTOM_CODE_UPLOAD_BUNDLE,
  ARTIFACT_CUSTOM_CODE_UPLOAD_SNAPSHOT,
  ARTIFACT_CUSTOM_CODE_GET_SOURCE,
  ARTIFACT_CUSTOM_CODE_DELETE_DRAFT,
  ARTIFACT_CUSTOM_CODE_TEST_VERSION,
  ARTIFACT_CUSTOM_CODE_PUBLISH,
  ARTIFACT_CUSTOM_CODE_ROLLBACK,
  ARTIFACT_CUSTOM_CODE_LIST_LOGS,
  BUILDER_SCOPE,
  BUILDER_CONVERSATION,
  BUILDER_SEND_MESSAGE,
  BUILDER_STREAM,
  BUILDER_CHANGE_SET,
  BUILDER_CHANGE_SET_APPLY,
  BUILDER_TRY,
  BUILDER_TRY_MESSAGE,
  BUILDER_SETTINGS,
  ARTIFACT_CUSTOM_CODE_LIST_VERSIONS,
  PROJECT_TOOL_HEALTH,
  PROJECT_TOOL_CALLS,
  PROJECT_TOOL_CALL,
  PROJECT_MCP_SESSION,
  CUSTOM_CODE_INVOKE_REQUEST,
  CUSTOM_CODE_INVOKE_RESPONSE,
  CUSTOM_CODE_BROKER_CONNECTION,
  CUSTOM_CODE_BROKER_SECRET,
  CUSTOM_CODE_BROKER_DATA,
  CUSTOM_CODE_BROKER_CHANNELS_SEND,
  CUSTOM_CODE_BROKER_CHANNELS_POST,
  CUSTOM_CODE_BROKER_CHANNELS_TEMPLATES,
  CUSTOM_CODE_BROKER_RESOURCE_SEARCH,
  CUSTOM_CODE_BROKER_RESOURCE_READ,
  CUSTOM_CODE_BROKER_RESOURCE_CREATE,
  CUSTOM_CODE_BROKER_RESOURCE_DELETE,
  CUSTOM_CODE_SEND_FILE
};

// Fully-resolved http-endpoint config (post-parse, defaults applied).
export type HttpEndpointToolConfig = z.infer<typeof HTTP_ENDPOINT_CONFIG>;

// Fully-resolved mcp-proxy config (post-parse, defaults applied).
export type McpProxyToolConfig = z.infer<typeof MCP_PROXY_CONFIG>;

// Fully-resolved custom-code config (post-parse, defaults applied). Holds the
// pointer to the active version plus the row-level limits — never the tools.
export type CustomCodeToolConfig = z.infer<typeof CUSTOM_CODE_CONFIG>;

// One tool a custom-code version declares. Persisted verbatim on
// artifact_tool_version.tools, which is what the MCP boot loop reads — the same
// configure-time-discovery trick mcp-proxy uses, except the source of truth is
// the user's manifest rather than a remote server.
export type CustomCodeToolManifest = z.infer<typeof CUSTOM_CODE_TOOL>;

// The full manifest uploaded with a bundle.
export type CustomCodeManifest = z.infer<typeof CUSTOM_CODE_MANIFEST>;

// One ctx.sendFile call, after parsing. The SDK's SendFileOptions is the same
// union written by hand — it can't import this one, because @ganju/sdk is
// bundled into every uploaded script and reaching the barrel would ship zod
// with it.
export type CustomCodeSendFile = z.infer<typeof CUSTOM_CODE_SEND_FILE>;

// One ctx.resources.create call, after parsing. Same split as above: the SDK
// declares the input shape by hand so it never has to import zod.
export type CustomCodeCreateResource = z.infer<
  typeof CUSTOM_CODE_BROKER_RESOURCE_CREATE
>;

// One remote tool discovered from a proxied MCP server. Stored on
// artifact_tool.metadata.discovery at configure-time so the stateless MCP boot
// loop can register the tool without a remote round-trip.
export interface McpProxyDiscoveredTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: unknown;
  // The remote's own annotations, passed through at registration. Absent on
  // discoveries made before they were recorded — the tool then counts as one
  // that may change things until the server is discovered again.
  annotations?: z.infer<typeof TOOL_ANNOTATIONS>;
}

// One remote resource discovered from a proxied MCP server. Identified by uri;
// registration is deferred, so this is currently only surfaced to the UI for
// enable/disable selection.
export interface McpProxyDiscoveredResource {
  uri: string;
  name?: string;
  title?: string;
  description?: string;
  mimeType?: string;
}

// One remote prompt discovered from a proxied MCP server. Identified by name.
// `arguments` (from the remote's prompts/list) drives the local prompt's
// argument schema at boot — MCP prompt arguments are always strings.
export interface McpProxyDiscoveredPrompt {
  name: string;
  title?: string;
  description?: string;
  arguments?: { name: string; description?: string; required?: boolean }[];
}

// The discovery payload persisted on artifact_tool.metadata.discovery — the
// FULL set of items the remote exposes (the enabled subset lives in config's
// allowed* lists). Tools, resources, and prompts are all registered at boot
// (resources/prompts only for the opt-in subset named in the allow-lists).
export interface McpProxyDiscovery {
  discoveredAt: string;
  serverInfo?: { name?: string; version?: string };
  tools: McpProxyDiscoveredTool[];
  resources?: McpProxyDiscoveredResource[];
  prompts?: McpProxyDiscoveredPrompt[];
}
