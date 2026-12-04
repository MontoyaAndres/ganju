import { eq } from 'drizzle-orm';
import { db } from '@ganju/db';
import { utils } from '@ganju/utils';

// types
import type { Context } from 'hono';
import type { AppEnv } from '../types';

const AUTHORIZE_PATH = '/auth/oauth2/authorize';
const TOKEN_PATH = '/auth/oauth2/token';

const readResource = async (c: Context<AppEnv>): Promise<string | null> => {
  const url = new URL(c.req.url);
  if (c.req.method === 'GET' && url.pathname === AUTHORIZE_PATH) {
    return url.searchParams.get('resource');
  }
  if (c.req.method !== 'POST' || url.pathname !== TOKEN_PATH) return null;

  // Read from a clone: the untouched body still has to reach better-auth.
  const raw = await c.req.raw
    .clone()
    .text()
    .catch(() => '');
  if (!raw) return null;
  try {
    if ((c.req.header('content-type') ?? '').includes('application/json')) {
      const parsed = JSON.parse(raw) as { resource?: unknown };
      return typeof parsed.resource === 'string' ? parsed.resource : null;
    }
    return new URLSearchParams(raw).get('resource');
  } catch {
    return null;
  }
};

/**
 * MCP clients ask for a token for `https://<mcp-host>/<slug>` (RFC 8707), the
 * resource each artifact advertises. The OAuth provider only accepts
 * resources that have an `oauth_resource` row, and slugs come and go, so the
 * row is added here, on the first authorize or token request that names an
 * existing artifact.
 */
export const ensureMcpResource = async (c: Context<AppEnv>) => {
  const resource = await readResource(c);
  if (!resource) return;

  const mcpUrl = utils.getEnv(c, 'NEXT_PUBLIC_MCP_URL');
  if (!mcpUrl) return;

  let slug: string;
  try {
    const parsed = new URL(resource);
    if (parsed.origin !== new URL(mcpUrl).origin) return;
    if (parsed.search || parsed.hash || resource !== parsed.href) return;
    slug = parsed.pathname.slice(1);
  } catch {
    return;
  }
  if (slug.includes('/')) return;

  const dbInstance = db.create(c);
  if (slug) {
    const [artifact] = await dbInstance
      .select({ id: db.schema.artifact.id })
      .from(db.schema.artifact)
      .where(eq(db.schema.artifact.slug, slug))
      .limit(1);
    if (!artifact) return;
  }

  await dbInstance
    .insert(db.schema.oauthResource)
    .values({ identifier: resource, name: resource })
    .onConflictDoNothing({ target: db.schema.oauthResource.identifier });
};
