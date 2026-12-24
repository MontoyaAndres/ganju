import { JsonSchema } from '@ganju/utils';
import { Database } from '@ganju/db';
import { R2Bucket } from '@cloudflare/workers-types';

import type { Bindings } from '../types';
import type { BootResource } from '../utils';

export interface ToolCredential {
  provider: string;
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: Date | null;
  scopes?: string | null;
  needsReauth?: boolean;
  id?: string;
  metadata?: unknown;
}

export interface PromptInventoryArgument {
  name: string;
  description?: string;
  required: boolean;
}

export interface PromptInventoryItem {
  // The MCP prompt name as registered on the server — the artifact_prompt id for
  // user-authored prompts, or `<prefix>__<remote>` for proxied ones. This is what
  // an MCP client passes to prompts/get.
  name: string;
  title: string;
  description?: string;
  // Where the prompt comes from: a user-authored artifact prompt, or a proxied
  // prompt surfaced from a connected mcp-proxy server.
  source: 'artifact' | 'mcp-proxy';
  // The chat slash command that invokes this prompt (e.g. `/summarize`), the same
  // one `resolveSlashPrompt` matches on every channel. Null when the title has no
  // slug-able characters, so it can't be invoked by command. Text typed after the
  // command fills the first argument below.
  command: string | null;
  arguments: PromptInventoryArgument[];
}

export interface ToolContext {
  config: Record<string, unknown>;
  credentials: ToolCredential[];
  resources: BootResource[];
  prompts: PromptInventoryItem[];
  channelPlatform: string | null;
  // False for a person's own MCP client: only the channel runner sends files.
  deliversFiles: boolean;
  bucket: R2Bucket;
  env: Bindings;
  db: Database;
  artifactId: string;
  embedQuery: (text: string) => Promise<number[] | null>;
  // Set only for an internal search eval overriding the reranker default.
  rerank?: boolean;
}

export interface ToolDefinition {
  title: string;
  // Reads `context.resources` (a resource by uri, an attachment). Every other
  // call boots without the artifact's resource list, which on a crawled site
  // is most of what boot would otherwise send over the wire.
  usesResources?: true;
  description: string;
  // Sent instead of `description` to people's own MCP clients. Connector
  // directories reject wording that pushes the model to call a tool; channel
  // bots need that push.
  clientDescription?: string;
  // Not listed to people's own MCP clients, where it could do nothing.
  channelBotsOnly?: true;
  schema: JsonSchema;
  outputSchema?: JsonSchema;
  configSchema?: JsonSchema;
  // `_meta` carries the untrusted-content flag (see untrustedResult).
  handler: (
    args: Record<string, unknown>,
    context: ToolContext
  ) => Promise<{
    content: Array<{ type: 'text'; text: string }>;
    _meta?: Record<string, unknown>;
  }>;
}
