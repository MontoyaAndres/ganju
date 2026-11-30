import { Context } from 'hono';
import { z } from 'zod';
import { utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';

import { createChannel } from './index';
import type { AppEnv } from '../../types';

// Connecting a WhatsApp number through Meta's own signup window instead of
// pasting a token. With the WhatsApp Business app option, the number stays on
// the app on the business's phone (coexistence) while the bot answers on it.
// Runs on Ganju's Meta app: META_APP_ID, META_APP_SECRET and the signup
// configuration (META_WHATSAPP_SIGNUP_CONFIG_ID) from its dashboard.

const GRAPH = `${utils.constants.WHATSAPP_API_BASE}/${utils.constants.WHATSAPP_API_VERSION}`;

const signupApp = (c: Context<AppEnv>) => {
  const appId = utils.getEnv(c, 'META_APP_ID');
  const appSecret = utils.getEnv(c, 'META_APP_SECRET');
  const configId = utils.getEnv(c, 'META_WHATSAPP_SIGNUP_CONFIG_ID');
  return appId && appSecret && configId ? { appId, appSecret, configId } : null;
};

/** What the dashboard needs to open the signup window, when it's set up. */
const config = async (c: Context<AppEnv>) => {
  const app = signupApp(c);
  return c.json(
    app
      ? { available: true, appId: app.appId, configId: app.configId }
      : {
          available: false
        }
  );
};

const CONNECT_BODY = z.object({
  code: z.string().min(1),
  businessAccountId: z.string().regex(/^\d+$/),
  phoneNumberId: z.string().regex(/^\d+$/),
  // Meta said the number came from the WhatsApp Business app.
  coexistence: z.boolean().optional(),
  llmId: z.uuid().nullable().optional()
});

const graph = async (
  path: string,
  init: { method?: string; token?: string; body?: unknown } = {}
): Promise<Record<string, any>> => {
  const response = await fetch(`${GRAPH}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      ...(init.body ? { 'Content-Type': 'application/json' } : {})
    },
    body: init.body ? JSON.stringify(init.body) : undefined
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok || data.error) {
    throw new Error(
      `Meta ${path.split('?')[0]}: ${data.error?.message || response.status}`
    );
  }
  return data;
};

/**
 * The signup finished in the browser: trade its code for the business's
 * token, create the channel, and send the account's webhooks to it. The app
 * may serve other numbers at its own callback, so the account gets its own.
 */
const connect = async (c: Context<AppEnv>) => {
  const app = signupApp(c);
  if (!app) {
    return c.json({ error: 'Connecting with Meta is not set up here.' }, 400);
  }
  const body = CONNECT_BODY.parse(await c.req.json());
  // A number that isn't on the WhatsApp Business app also needs registering
  // with a PIN, which this doesn't do yet.
  if (!body.coexistence) {
    return c.json(
      {
        error:
          'Only a number on the WhatsApp Business app can be connected this way for now. Connect other numbers with a token.'
      },
      400
    );
  }
  // Checked before Meta's code is spent: it works once.
  const values = await utils.Schema.CHANNEL_CREATE.parseAsync({
    platform: utils.constants.CHANNEL_PLATFORM_WHATSAPP,
    credentials: {},
    llmId: body.llmId ?? null,
    projectId: c.req.param('projectId'),
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });
  const apiUrl = utils.getEnv(c, 'NEXT_PUBLIC_API_URL');
  if (!apiUrl) throw new Error('Missing env: NEXT_PUBLIC_API_URL');

  const exchanged = await graph(
    `/oauth/access_token?${new URLSearchParams({
      client_id: app.appId,
      client_secret: app.appSecret,
      code: body.code
    })}`
  );
  const accessToken = String(exchanged.access_token || '');
  if (!accessToken) throw new Error('Meta returned no access token.');

  const verifyToken = utils.generateRandomToken(32);
  // Meta's code is spent by now, so a refusal here says to start over.
  let channel: Awaited<ReturnType<typeof createChannel>>;
  try {
    channel = await createChannel(c, {
      ...values,
      credentials: {
        accessToken,
        phoneNumberId: body.phoneNumberId,
        verifyToken,
        appSecret: app.appSecret,
        businessAccountId: body.businessAccountId
      }
    });
  } catch (error) {
    if (utils.isPlanLimitError(error)) throw error;
    return c.json(
      {
        error: `${error instanceof Error ? error.message : 'The channel could not be created.'} Fix that and select Connect with Meta again.`
      },
      400
    );
  }

  const problems: string[] = [];
  // Meta checks the callback with a GET right away, so the channel exists
  // first.
  await graph(`/${body.businessAccountId}/subscribed_apps`, {
    method: 'POST',
    token: accessToken,
    body: {
      override_callback_uri: `${apiUrl}/channel/${channel.id}/webhook/whatsapp`,
      verify_token: verifyToken
    }
  }).catch(error => {
    problems.push('webhook');
    return report(c, error, channel.id, 'whatsapp-signup-webhook');
  });

  // A number on the WhatsApp Business app shares its contacts and up to six
  // months of chats once, only when asked within a day of connecting.
  for (const syncType of ['smb_app_state_sync', 'history']) {
    await graph(`/${body.phoneNumberId}/smb_app_data`, {
      method: 'POST',
      token: accessToken,
      body: { messaging_product: 'whatsapp', sync_type: syncType }
    }).catch(error => {
      problems.push(syncType);
      return report(c, error, channel.id, 'whatsapp-signup-sync');
    });
  }

  return c.json({ ...channel, problems });
};

const report = (
  c: Context<AppEnv>,
  error: unknown,
  channelId: string,
  source: string
) =>
  dbUtils.handleError(c, error, {
    service: utils.constants.SERVICE_NAME_API,
    metadata: { source, channelId }
  });

export const WhatsappSignupController = { config, connect };
