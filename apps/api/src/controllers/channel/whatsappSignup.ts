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
  // What the window reported. It doesn't always: then they're read from
  // what the business granted.
  businessAccountId: z.string().regex(/^\d+$/).optional(),
  phoneNumberId: z.string().regex(/^\d+$/).optional(),
  // Whether the window said the number came from the WhatsApp Business app.
  coexistence: z.boolean().optional(),
  llmId: z.uuid().nullable().optional(),
  // The page the window was opened from.
  pageUrl: z.string().max(2000).optional()
});

// Meta ties a code to the redirect_uri of the dialog that issued it, and
// which one the SDK's window used isn't documented: none, an empty one, or
// the page. A code refused for that reason isn't spent, so each is tried.
const pageRedirects = (pageUrl?: string, webUrl?: string): string[] => {
  const candidates = [''];
  try {
    const page = new URL(pageUrl || '');
    if (webUrl && page.origin === new URL(webUrl).origin) {
      candidates.push(`${page.origin}${page.pathname}`, `${page.origin}/`);
    }
  } catch {
    // No page sent, or not ours: only the empty one.
  }
  return [...new Set(candidates)];
};

const REDIRECT_MISMATCH = /redirect_uri|verification code/i;

const exchangeCode = async (
  app: { appId: string; appSecret: string },
  code: string,
  redirects: string[]
) => {
  const tokenPath = (redirectUri?: string) =>
    `/oauth/access_token?${new URLSearchParams({
      client_id: app.appId,
      client_secret: app.appSecret,
      code,
      ...(redirectUri === undefined ? {} : { redirect_uri: redirectUri })
    })}`;
  let firstError: unknown;
  for (const redirectUri of [undefined, ...redirects]) {
    try {
      return await graph(tokenPath(redirectUri));
    } catch (error) {
      firstError ??= error;
      if (!REDIRECT_MISMATCH.test(String((error as Error)?.message))) {
        throw error;
      }
    }
  }
  throw firstError;
};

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
      `Meta ${path.split('?')[0]}: ${data.error?.message || response.status}` +
        (data.error?.code
          ? ` (code ${data.error.code}/${data.error.error_subcode ?? '-'})`
          : '')
    );
  }
  return data;
};

const NOT_ON_APP =
  'Only a number on the WhatsApp Business app can be connected this way for now. Connect other numbers with a token.';

// Pages of 100 numbers read per account.
const NUMBER_PAGES = 5;

interface FoundNumber {
  businessAccountId: string;
  phoneNumberId: string;
  // Meta says the number is also on the WhatsApp Business app.
  // False only when Meta said so; null when it couldn't be asked.
  onApp: boolean | null;
}

/**
 * The account and number the business connected: as the window reported
 * them, or read from what the token was granted when it didn't say.
 */
const findNumber = async (
  app: { appId: string; appSecret: string },
  accessToken: string,
  body: { businessAccountId?: string; phoneNumberId?: string }
): Promise<FoundNumber | { error: string }> => {
  if (body.businessAccountId && body.phoneNumberId) {
    // Only whether it is on the app is left to ask; not knowing isn't a
    // reason to fail a signup the window reported in full.
    const number = await graph(
      `/${body.phoneNumberId}?fields=id,is_on_biz_app`,
      { token: accessToken }
    ).catch(() => null);
    return {
      businessAccountId: body.businessAccountId,
      phoneNumberId: body.phoneNumberId,
      onApp:
        typeof number?.is_on_biz_app === 'boolean' ? number.is_on_biz_app : null
    };
  }
  const numbers: FoundNumber[] = [];
  try {
    let accounts = body.businessAccountId ? [body.businessAccountId] : [];
    if (accounts.length === 0) {
      const debug = await graph(
        `/debug_token?${new URLSearchParams({
          input_token: accessToken,
          access_token: `${app.appId}|${app.appSecret}`
        })}`
      );
      const scopes = (debug.data?.granular_scopes ?? []) as Array<{
        scope?: string;
        target_ids?: string[];
      }>;
      accounts = [
        ...new Set(
          scopes
            .filter(scope => scope.scope?.startsWith('whatsapp_business'))
            .flatMap(scope => scope.target_ids ?? [])
        )
      ];
    }
    for (const account of accounts) {
      let after: string | undefined;
      for (let page = 0; page < NUMBER_PAGES; page++) {
        const listed = await graph(
          `/${account}/phone_numbers?${new URLSearchParams({
            fields: 'id,is_on_biz_app',
            limit: '100',
            ...(after ? { after } : {})
          })}`,
          { token: accessToken }
        );
        for (const number of (listed.data ?? []) as Array<{
          id?: string;
          is_on_biz_app?: boolean;
        }>) {
          if (!number.id) continue;
          if (body.phoneNumberId && number.id !== body.phoneNumberId) continue;
          numbers.push({
            businessAccountId: account,
            phoneNumberId: number.id,
            onApp: number.is_on_biz_app === true
          });
        }
        after = listed.paging?.next ? listed.paging?.cursors?.after : undefined;
        if (!after) break;
      }
    }
  } catch (error) {
    console.error('whatsapp-signup-lookup-failed', error);
    return {
      error:
        "Ganju couldn't read which WhatsApp number Meta shared. Select Connect with Meta again."
    };
  }
  // Several granted numbers: the one on the app is the one just connected.
  const onApp = numbers.filter(number => number.onApp);
  const pick =
    numbers.length === 1 ? numbers[0] : onApp.length === 1 ? onApp[0] : null;
  if (pick) return pick;
  return {
    error:
      numbers.length === 0
        ? "Meta didn't share a WhatsApp number with Ganju. Select Connect with Meta again and finish every step."
        : 'Meta shared more than one WhatsApp number. Select Connect with Meta again and pick only the one to connect.'
  };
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
  if (body.coexistence === false) {
    return c.json({ error: NOT_ON_APP }, 400);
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

  const exchanged = await exchangeCode(
    app,
    body.code,
    pageRedirects(body.pageUrl, utils.getEnv(c, 'NEXT_PUBLIC_WEB_URL'))
  );
  const accessToken = String(exchanged.access_token || '');
  if (!accessToken) throw new Error('Meta returned no access token.');

  const found = await findNumber(app, accessToken, body);
  if ('error' in found) return c.json({ error: found.error }, 400);
  if (found.onApp === false && !body.coexistence) {
    return c.json({ error: NOT_ON_APP }, 400);
  }

  const verifyToken = utils.generateRandomToken(32);
  // Meta's code is spent by now, so a refusal here says to start over.
  let channel: Awaited<ReturnType<typeof createChannel>>;
  try {
    channel = await createChannel(c, {
      ...values,
      credentials: {
        accessToken,
        phoneNumberId: found.phoneNumberId,
        verifyToken,
        appSecret: app.appSecret,
        businessAccountId: found.businessAccountId
      }
    });
  } catch (error) {
    if (utils.isPlanLimitError(error)) throw error;
    // Logged, and worded by the handler: a refusal the owner can act on
    // keeps its message, anything else reads as a plain failure.
    const handled = await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'whatsapp-signup-create' }
    });
    const reason =
      handled.status < 500 && typeof handled.body.error === 'string'
        ? handled.body.error
        : 'The channel could not be created.';
    return c.json(
      { error: `${reason} Select Connect with Meta again.` },
      handled.status < 500 ? 400 : 500
    );
  }

  const problems: string[] = [];
  // Meta checks the callback with a GET right away, so the channel exists
  // first.
  await graph(`/${found.businessAccountId}/subscribed_apps`, {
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
    await graph(`/${found.phoneNumberId}/smb_app_data`, {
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
