import { utils } from '@ganju/utils';

const GRAPH = `${utils.constants.WHATSAPP_API_BASE}/${utils.constants.WHATSAPP_API_VERSION}`;

/**
 * Stops Meta sending a removed channel its WhatsApp account's events. Only
 * where Connect with Meta pointed the account at this channel: an account
 * the owner wired in their own Meta app, or one another channel took over
 * since, is left as it is. True when the account was unsubscribed.
 */
export const unsubscribeWhatsappAccount = async (
  credentials: { accessToken?: string; businessAccountId?: string },
  channelId: string
): Promise<boolean> => {
  const { accessToken, businessAccountId } = credentials;
  if (!accessToken || !businessAccountId) return false;
  const url = `${GRAPH}/${businessAccountId}/subscribed_apps`;
  const headers = { Authorization: `Bearer ${accessToken}` };
  const listed = await fetch(url, { headers });
  const body = (await listed.json().catch(() => ({}))) as {
    data?: Array<{ override_callback_uri?: string }>;
    error?: { message?: string };
  };
  if (!listed.ok || body.error) {
    throw new Error(
      `Meta subscribed_apps: ${body.error?.message || listed.status}`
    );
  }
  const own = (body.data ?? []).some(app =>
    app.override_callback_uri?.includes(`/channel/${channelId}/webhook/`)
  );
  if (!own) return false;
  const removed = await fetch(url, { method: 'DELETE', headers });
  const result = (await removed.json().catch(() => ({}))) as {
    error?: { message?: string };
  };
  if (!removed.ok || result.error) {
    throw new Error(
      `Meta subscribed_apps delete: ${result.error?.message || removed.status}`
    );
  }
  return true;
};
