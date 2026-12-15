import { Context } from 'hono';
import { and, eq } from 'drizzle-orm';
import { db, utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';

import type { ChannelProblemFound } from '@ganju/utils';
import type { AppEnv } from '../../types';

// Meta calls these when someone removes Ganju's app from their Facebook or
// business settings (deauthorize), or asks Meta to have their data deleted.
// Ganju keeps nothing keyed by the Meta user id they carry, so both check
// the tokens connected through Ganju's app instead: a token Meta reports as
// revoked flags its channel for the owner, and on a deletion request the
// token itself is removed.

const GRAPH = `${utils.constants.WHATSAPP_API_BASE}/${utils.constants.WHATSAPP_API_VERSION}`;

const REVOKED: ChannelProblemFound = {
  kind: 'token',
  text: "Meta: access to Ganju's app was removed for this WhatsApp account, so the token no longer works. Connect the number again with Connect with Meta."
};

const readRequest = async (
  c: Context<AppEnv>,
  secretNames: (
    'META_APP_SECRET' | 'INSTAGRAM_APP_SECRET' | 'MESSENGER_APP_SECRET'
  )[] = ['META_APP_SECRET']
) => {
  const body = await c.req.parseBody().catch(() => ({}));
  const signed = (body as Record<string, unknown>).signed_request;
  if (typeof signed !== 'string') return null;
  for (const name of secretNames) {
    const appSecret = utils.getEnv(c, name);
    if (!appSecret) continue;
    const request = await utils.parseMetaSignedRequest(signed, appSecret);
    if (!request) continue;
    // An old request is a replay: each one starts a sweep.
    const age = Date.now() / 1000 - (request.issued_at ?? 0);
    return Math.abs(age) <= MAX_AGE_SECONDS ? { ...request, name } : null;
  }
  return null;
};

const MAX_AGE_SECONDS = 60 * 60;

// Meta's subcode for a token that ran out on its own.
const EXPIRED_SUBCODE = 463;

// True only when Meta answered that this app's token was revoked: an expired
// one, another app's, or no answer at all leaves the channel alone.
const tokenRevoked = async (
  appId: string,
  appSecret: string,
  token: string
): Promise<boolean> => {
  const response = await fetch(
    `${GRAPH}/debug_token?${new URLSearchParams({
      input_token: token,
      access_token: `${appId}|${appSecret}`
    })}`
  );
  const body = (await response.json().catch(() => ({}))) as {
    data?: {
      is_valid?: boolean;
      app_id?: string;
      expires_at?: number;
      error?: { subcode?: number };
    };
  };
  const data = body.data;
  if (!data || data.is_valid !== false) return false;
  if (data.app_id && String(data.app_id) !== appId) return false;
  if (data.error?.subcode === EXPIRED_SUBCODE) return false;
  return !(data.expires_at && data.expires_at * 1000 < Date.now());
};

/** Channels connected through Ganju's app whose token Meta revoked. */
const sweepRevoked = async (
  c: Context<AppEnv>,
  { removeToken }: { removeToken: boolean }
) => {
  const appId = utils.getEnv(c, 'META_APP_ID');
  const appSecret = utils.getEnv(c, 'META_APP_SECRET');
  if (!appId || !appSecret) return;
  const executor = db.create(c);
  const encryptionKey = utils.getCredentialEncryptionKey(c);
  const rows = await executor
    .select({
      id: db.schema.channel.id,
      credentials: db.schema.channel.credentials
    })
    .from(db.schema.channel)
    .where(
      eq(db.schema.channel.platform, utils.constants.CHANNEL_PLATFORM_WHATSAPP)
    );

  for (const row of rows) {
    try {
      const credentials = JSON.parse(
        utils.decryptString(row.credentials, encryptionKey)
      ) as Record<string, string>;
      // A token pasted by the owner belongs to their own Meta app.
      if (credentials.appSecret !== appSecret || !credentials.accessToken) {
        continue;
      }
      if (!(await tokenRevoked(appId, appSecret, credentials.accessToken))) {
        continue;
      }
      // The owner may have pasted a new token while Meta was being asked.
      const unchanged = and(
        eq(db.schema.channel.id, row.id),
        eq(db.schema.channel.credentials, row.credentials)
      );
      const [current] = await executor
        .select({ id: db.schema.channel.id })
        .from(db.schema.channel)
        .where(unchanged);
      if (!current) continue;
      await db.channels.markChannelProblem(executor, row.id, REVOKED);
      if (removeToken) {
        await executor
          .update(db.schema.channel)
          .set({
            credentials: utils.encryptString(
              JSON.stringify({ ...credentials, accessToken: '' }),
              encryptionKey
            )
          })
          .where(unchanged);
      }
    } catch (error) {
      await dbUtils.handleError(c, error, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: { source: 'meta-callback-sweep', channelId: row.id }
      });
    }
  }
};

const INSTAGRAM_GRAPH = `${utils.constants.INSTAGRAM_GRAPH_BASE}/${utils.constants.INSTAGRAM_API_VERSION}`;

const INSTAGRAM_REVOKED: ChannelProblemFound = {
  kind: 'token',
  text: "Instagram: Ganju's access to this account was removed, so the bot can't read or answer its messages. Connect the account again with Connect with Instagram."
};

// Meta's code for a token it no longer accepts.
const INVALID_TOKEN_CODE = 190;

const MESSENGER_REVOKED: ChannelProblemFound = {
  kind: 'token',
  text: "Messenger: Ganju's access to this Page was removed, so the bot can't read or answer its messages. Connect the Page again with Connect with Facebook."
};

// How each platform's chats ask Meta about a token.
interface ChatSweep {
  platform: string;
  // Asks who the token is; Meta answers with an error once it's revoked.
  whoAmI: string;
  problem: ChannelProblemFound;
  source: string;
}

const INSTAGRAM_SWEEP: ChatSweep = {
  platform: utils.constants.CHANNEL_PLATFORM_INSTAGRAM,
  whoAmI: `${INSTAGRAM_GRAPH}/me?fields=user_id`,
  problem: INSTAGRAM_REVOKED,
  source: 'instagram-callback-sweep'
};

const MESSENGER_SWEEP: ChatSweep = {
  platform: utils.constants.CHANNEL_PLATFORM_MESSENGER,
  whoAmI: `${utils.constants.FACEBOOK_GRAPH_BASE}/${utils.constants.MESSENGER_API_VERSION}/me?fields=id`,
  problem: MESSENGER_REVOKED,
  source: 'messenger-callback-sweep'
};

// True only when Meta answered that the token is no longer accepted before
// its time ran out: no answer at all leaves the channel alone.
const chatTokenRevoked = async (
  sweep: ChatSweep,
  token: string,
  expiresAt: unknown
): Promise<boolean> => {
  const expiry = typeof expiresAt === 'string' ? Date.parse(expiresAt) : NaN;
  if (Number.isFinite(expiry) && expiry < Date.now()) return false;
  const response = await fetch(
    `${sweep.whoAmI}&${new URLSearchParams({ access_token: token })}`
  );
  if (response.ok) {
    await response.body?.cancel();
    return false;
  }
  const body = (await response.json().catch(() => ({}))) as {
    error?: { code?: number; error_subcode?: number };
  };
  return (
    body.error?.code === INVALID_TOKEN_CODE &&
    body.error.error_subcode !== EXPIRED_SUBCODE
  );
};

/**
 * Instagram or Messenger channels whose access Meta no longer accepts. The
 * request names a user, but which of their ids it carries isn't something to
 * lean on, so every token of the platform is asked about instead.
 */
const sweepChatRevoked = async (
  c: Context<AppEnv>,
  sweep: ChatSweep,
  { removeToken }: { removeToken: boolean }
) => {
  const executor = db.create(c);
  const encryptionKey = utils.getCredentialEncryptionKey(c);
  const rows = await executor
    .select({
      id: db.schema.channel.id,
      credentials: db.schema.channel.credentials,
      metadata: db.schema.channel.metadata
    })
    .from(db.schema.channel)
    .where(eq(db.schema.channel.platform, sweep.platform));

  for (const row of rows) {
    try {
      const credentials = JSON.parse(
        utils.decryptString(row.credentials, encryptionKey)
      ) as Record<string, string>;
      if (!credentials.accessToken) continue;
      const expiresAt = (
        row.metadata as { instagram?: { tokenExpiresAt?: unknown } } | null
      )?.instagram?.tokenExpiresAt;
      if (
        !(await chatTokenRevoked(sweep, credentials.accessToken, expiresAt))
      ) {
        continue;
      }
      // The owner may have signed in again while Meta was being asked.
      const unchanged = and(
        eq(db.schema.channel.id, row.id),
        eq(db.schema.channel.credentials, row.credentials)
      );
      const [current] = await executor
        .select({ id: db.schema.channel.id })
        .from(db.schema.channel)
        .where(unchanged);
      if (!current) continue;
      await db.channels.markChannelProblem(executor, row.id, sweep.problem);
      if (removeToken) {
        await executor
          .update(db.schema.channel)
          .set({
            credentials: utils.encryptString(
              JSON.stringify({ ...credentials, accessToken: '' }),
              encryptionKey
            )
          })
          .where(unchanged);
      }
    } catch (error) {
      await dbUtils.handleError(c, error, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: { source: sweep.source, channelId: row.id }
      });
    }
  }
};

const INSTAGRAM_SECRETS = ['INSTAGRAM_APP_SECRET', 'META_APP_SECRET'] as const;

const instagramDeauthorize = async (c: Context<AppEnv>) => {
  const request = await readRequest(c, [...INSTAGRAM_SECRETS]);
  if (!request) return c.json({ error: 'Invalid signed_request' }, 400);
  console.log('instagram-deauthorize-signed-with', request.name);
  c.executionCtx.waitUntil(
    sweepChatRevoked(c, INSTAGRAM_SWEEP, { removeToken: false })
  );
  return c.json({ ok: true });
};

const instagramDataDeletion = async (c: Context<AppEnv>) => {
  const request = await readRequest(c, [...INSTAGRAM_SECRETS]);
  if (!request) return c.json({ error: 'Invalid signed_request' }, 400);
  console.log('instagram-data-deletion-signed-with', request.name);
  const apiUrl = utils.getEnv(c, 'NEXT_PUBLIC_API_URL');
  if (!apiUrl) throw new Error('Missing env: NEXT_PUBLIC_API_URL');
  c.executionCtx.waitUntil(
    sweepChatRevoked(c, INSTAGRAM_SWEEP, { removeToken: true })
  );
  const code = utils.generateRandomToken(16);
  return c.json({
    url: `${apiUrl}/meta/data-deletion/${code}`,
    confirmation_code: code
  });
};

// Ganju's Meta app runs WhatsApp and Messenger; a separate Messenger app
// (a test one) only its Pages.
const sweepFor = (
  c: Context<AppEnv>,
  name: string,
  options: { removeToken: boolean }
) =>
  Promise.all([
    name === 'META_APP_SECRET' ? sweepRevoked(c, options) : null,
    sweepChatRevoked(c, MESSENGER_SWEEP, options)
  ]);

const APP_SECRETS = ['META_APP_SECRET', 'MESSENGER_APP_SECRET'] as const;

const deauthorize = async (c: Context<AppEnv>) => {
  const request = await readRequest(c, [...APP_SECRETS]);
  if (!request) return c.json({ error: 'Invalid signed_request' }, 400);
  c.executionCtx.waitUntil(sweepFor(c, request.name, { removeToken: false }));
  return c.json({ ok: true });
};

const dataDeletion = async (c: Context<AppEnv>) => {
  const request = await readRequest(c, [...APP_SECRETS]);
  if (!request) return c.json({ error: 'Invalid signed_request' }, 400);
  const apiUrl = utils.getEnv(c, 'NEXT_PUBLIC_API_URL');
  if (!apiUrl) throw new Error('Missing env: NEXT_PUBLIC_API_URL');
  c.executionCtx.waitUntil(sweepFor(c, request.name, { removeToken: true }));
  const code = utils.generateRandomToken(16);
  return c.json({
    url: `${apiUrl}/meta/data-deletion/${code}`,
    confirmation_code: code
  });
};

// Meta shows this link to the person who asked. No request is stored, so the
// page says what Ganju does with one rather than what happened to this one.
const dataDeletionStatus = (c: Context<AppEnv>) => {
  const code = (c.req.param('code') ?? '').replace(/[^A-Za-z0-9_-]/g, '');
  return c.html(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ganju data deletion</title>
<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;line-height:1.5;color:#1f2328;background:#fff}code{background:#f2f2f2;padding:2px 4px;border-radius:4px}</style>
</head>
<body>
<h1>Data deletion request</h1>
<p>Confirmation code: <code>${code}</code>. Status: <strong>received</strong>.</p>
<p>Ganju keeps no Facebook or Instagram profile data about the person who connected an account. It keeps only the access token Meta issued to Ganju's app, which stops working when the app is removed. Ganju deletes that token once Meta confirms the access was removed, usually within minutes, and asks the business that owns the channel to reconnect it. To confirm it is gone, write to <a href="mailto:hello@ganju.ai">hello@ganju.ai</a> with this code.</p>
<p>Messages a business's customers exchanged with its bot belong to that business. To have them deleted, ask the business, or write to <a href="mailto:hello@ganju.ai">hello@ganju.ai</a> and we will pass the request on.</p>
<h2 lang="es">Solicitud de eliminación de datos</h2>
<p lang="es">Código de confirmación: <code>${code}</code>. Estado: <strong>recibida</strong>.</p>
<p lang="es">Ganju no guarda datos del perfil de Facebook o Instagram de quien conectó una cuenta. Solo guarda el token de acceso que Meta le dio a la app de Ganju, que deja de funcionar cuando se quita la app. Ganju elimina ese token cuando Meta confirma que el acceso se quitó, normalmente en minutos, y le pide al negocio dueño del canal volver a conectarlo. Para confirmar que ya no existe, escribe a <a href="mailto:hello@ganju.ai">hello@ganju.ai</a> con este código.</p>
<p lang="es">Los mensajes que los clientes de un negocio intercambiaron con su bot pertenecen a ese negocio. Para eliminarlos, pídeselo al negocio o escribe a <a href="mailto:hello@ganju.ai">hello@ganju.ai</a> y le pasamos la solicitud.</p>
<p><a href="https://ganju.ai/privacy/">Privacy Policy</a> · <a href="https://ganju.ai/es/privacidad/" lang="es">Política de privacidad</a></p>
</body>
</html>`);
};

export const MetaCallbackController = {
  deauthorize,
  dataDeletion,
  dataDeletionStatus,
  instagramDeauthorize,
  instagramDataDeletion
};
