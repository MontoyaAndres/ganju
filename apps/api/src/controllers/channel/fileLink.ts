import { Context } from 'hono';
import { utils } from '@ganju/utils';

import { channelFileLinkSecret } from '@ganju/containers';
import type { ChannelFileLink } from '@ganju/containers';
import type { AppEnv } from '../../types';

// A Knowledge file handed to a platform that only takes files by URL. The
// link is the authority: signed, short-lived, and naming one stored file.
const serve = async (c: Context<AppEnv>) => {
  const cryptoSecret = utils.getEnv(c, 'CRYPTO_SECRET');
  const secret = cryptoSecret ? channelFileLinkSecret(cryptoSecret) : null;
  const token = c.req.param('token') ?? '';
  const link = secret
    ? await utils.verifySignedToken<ChannelFileLink>(
        token,
        utils.constants.SIGNED_PURPOSE_CHANNEL_FILE,
        secret
      )
    : null;
  if (!link?.key) return c.text('Not found', 404);
  const object = await c.env.STORAGE_BUCKET.get(link.key);
  if (!object) return c.text('Not found', 404);
  return new Response(object.body as unknown as BodyInit, {
    headers: {
      'Content-Type': link.type || 'application/octet-stream',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(link.name || 'file')}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
};

export const ChannelFileLinkController = { serve };
