import { and, eq, sql } from 'drizzle-orm';
import { db } from '@ganju/db';
import { utils } from '@ganju/utils';

import type { EnvSource } from '@ganju/utils';
import type { Bindings } from '../types';

type ApiEnvSource = EnvSource & { env: Bindings };

// An Instagram Login token lasts 60 days and can be refreshed once it's a day
// old, but never after it expires: a missed refresh means the owner connects
// again. Run hourly, so a failed run is retried long before that.

const REVOKED_OR_EXPIRED = 190;

export const runInstagramTokenRefresh = async (
  source: ApiEnvSource,
  now = new Date()
): Promise<{ refreshed: number; failed: number }> => {
  const result = { refreshed: 0, failed: 0 };
  const executor = db.create(source);
  const encryptionKey = utils.getCredentialEncryptionKey(source);
  const due = new Date(
    now.getTime() + utils.constants.INSTAGRAM_TOKEN_REFRESH_BEFORE_MS
  ).toISOString();
  const rows = await executor
    .select({
      id: db.schema.channel.id,
      credentials: db.schema.channel.credentials
    })
    .from(db.schema.channel)
    .where(
      and(
        eq(
          db.schema.channel.platform,
          utils.constants.CHANNEL_PLATFORM_INSTAGRAM
        ),
        sql`${db.schema.channel.metadata}->'instagram'->>'tokenExpiresAt' < ${due}`
      )
    );

  for (const row of rows) {
    try {
      const credentials = JSON.parse(
        utils.decryptString(row.credentials, encryptionKey)
      ) as { accessToken: string; accountId: string };
      // Removed after a data deletion request: only signing in again helps.
      if (!credentials.accessToken) continue;
      const response = await fetch(
        `${utils.constants.INSTAGRAM_GRAPH_BASE}/refresh_access_token?${new URLSearchParams(
          {
            grant_type: 'ig_refresh_token',
            access_token: credentials.accessToken
          }
        )}`
      ).catch(() => null);
      const body = (await response?.json().catch(() => ({}))) as {
        access_token?: string;
        expires_in?: number;
        error?: { code?: number; message?: string };
      };
      if (!response?.ok || !body?.access_token) {
        result.failed += 1;
        // Only a token Meta says is gone needs the owner; anything else is
        // tried again next hour.
        if (body?.error?.code === REVOKED_OR_EXPIRED) {
          await db.channels.markChannelProblem(executor, row.id, {
            kind: 'token',
            text: `Instagram: ${body.error.message ?? 'the access expired or was removed.'} Connect the account again with Connect Instagram.`
          });
        } else {
          console.error('instagram-token-refresh-failed', row.id, body?.error);
        }
        continue;
      }
      const expiresAt = new Date(
        now.getTime() + (Number(body.expires_in) || 60 * 24 * 3600) * 1000
      ).toISOString();
      await executor
        .update(db.schema.channel)
        .set({
          credentials: utils.encryptString(
            JSON.stringify({ ...credentials, accessToken: body.access_token }),
            encryptionKey
          ),
          metadata: sql`jsonb_set(coalesce(${db.schema.channel.metadata}::jsonb, '{}'::jsonb), '{instagram,tokenExpiresAt}', ${JSON.stringify(expiresAt)}::jsonb)::json`
        })
        // Only if nobody connected it again in the meantime.
        .where(
          and(
            eq(db.schema.channel.id, row.id),
            eq(db.schema.channel.credentials, row.credentials)
          )
        );
      result.refreshed += 1;
    } catch (error) {
      result.failed += 1;
      console.error('instagram-token-refresh-failed', row.id, error);
    }
  }
  return result;
};

export const runCommentPrune = (source: ApiEnvSource): Promise<void> =>
  db.channels
    .pruneComments(db.create(source))
    .catch(error => console.error('comment-prune-failed', error));
