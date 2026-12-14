import { utils } from '@ganju/utils';
import type {
  ChannelMediaFile,
  ChannelMediaSender,
  DiscordSendRequest,
  SlackSendRequest,
  TelegramSendRequest
} from '@ganju/utils';

import { getResourceHandler } from './index';
import type { ResourceHandlerCallerEnv } from './index';

export interface ChannelMediaEnv extends ResourceHandlerCallerEnv {
  // Only what is read here, so each app's own R2 typings fit.
  STORAGE_BUCKET: {
    get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  };
  CRYPTO_SECRET?: string;
  NEXT_PUBLIC_API_URL?: string;
}

export interface ChannelFileLink {
  key: string;
  type: string;
  name: string;
}

// Signed with a key every worker that sends files already holds, kept apart
// from its other use by the prefix.
export const channelFileLinkSecret = (cryptoSecret: string) =>
  `channel-file-link:${cryptoSecret}`;

/** A signed link to a stored file, served by the API's /channel-file route. */
export const channelFileLink = async (
  env: Pick<ChannelMediaEnv, 'CRYPTO_SECRET' | 'NEXT_PUBLIC_API_URL'>,
  file: ChannelMediaFile
): Promise<string> => {
  if (!env.CRYPTO_SECRET || !env.NEXT_PUBLIC_API_URL) {
    throw new ChannelMediaError('File links are not set up here.', true);
  }
  const name = file.fileName || file.title || 'file';
  const token = await utils.mintSignedToken<ChannelFileLink>(
    utils.constants.SIGNED_PURPOSE_CHANNEL_FILE,
    { key: file.fileKey, type: file.mimeType, name },
    channelFileLinkSecret(env.CRYPTO_SECRET),
    utils.constants.CHANNEL_FILE_LINK_TTL_MS
  );
  return `${env.NEXT_PUBLIC_API_URL}/channel-file/${token}/${encodeURIComponent(name)}`;
};

const { ChannelMediaError } = utils;

/**
 * Sends project files to customers through the resource-handler container.
 * One sender per run: a file uploaded to a WhatsApp number once is reused
 * for every customer of the run.
 */
export const createChannelMediaSender = (
  env: ChannelMediaEnv
): ChannelMediaSender => {
  const mediaIds = new Map<string, Promise<string>>();

  const read = async (file: ChannelMediaFile) => {
    const object = await env.STORAGE_BUCKET.get(file.fileKey);
    if (!object) {
      throw new ChannelMediaError(
        `The file ${file.title} has no stored copy; upload it again in Knowledge.`,
        true
      );
    }
    return new Blob([await object.arrayBuffer()], { type: file.mimeType });
  };

  const post = async (
    path: string,
    metadata: unknown,
    file: ChannelMediaFile,
    // The Slack route names its file part differently.
    field = 'file'
  ) => {
    const form = new FormData();
    form.append('metadata', JSON.stringify(metadata));
    form.append(field, await read(file), file.fileName || file.title || 'file');
    const response = await getResourceHandler(env).fetch(
      `http://resource-handler${path}`,
      { method: 'POST', body: form }
    );
    const body = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!response.ok) {
      const error = body.error as
        string | { message?: string; error_user_msg?: string } | undefined;
      const detail =
        typeof error === 'string'
          ? error
          : (error?.error_user_msg ?? error?.message ?? body.description);
      throw new ChannelMediaError(
        `The file ${file.title} wasn't sent${detail ? `: ${String(detail).slice(0, 300)}` : '.'}`,
        response.status === 413 || response.status === 400
      );
    }
    return body;
  };

  return {
    fileLink: file => channelFileLink(env, file),
    whatsappMediaId: (sender, file) => {
      const key = `${sender.phoneNumberId}:${file.id}`;
      let id = mediaIds.get(key);
      if (!id) {
        id = post(
          '/whatsapp/upload',
          {
            accessToken: sender.accessToken,
            phoneNumberId: sender.phoneNumberId
          },
          file
        ).then(body => String(body.id));
        // A failed upload is tried again by the next customer.
        id.catch(() => mediaIds.delete(key));
        mediaIds.set(key, id);
      }
      return id;
    },
    send: async (target, file) => {
      if (target.platform === 'telegram') {
        const metadata: TelegramSendRequest = {
          botToken: target.botToken,
          chatId: Number(target.chatId),
          caption: target.caption?.slice(0, 1024)
        };
        const body = await post('/telegram/send', metadata, file);
        const result = body.result as { message_id?: number } | undefined;
        return String(result?.message_id ?? '');
      }
      if (target.platform === 'discord') {
        const metadata: DiscordSendRequest = {
          botToken: target.botToken,
          channelId: target.chatId,
          content: target.caption?.slice(
            0,
            utils.constants.DISCORD_MESSAGE_LIMIT
          )
        };
        const body = await post('/discord/send', metadata, file);
        return String(body.id ?? '');
      }
      const metadata: SlackSendRequest = {
        accessToken: target.botToken,
        operation: 'upload-file',
        channel: target.chatId,
        title: file.title,
        initialComment: target.caption
      };
      const body = await post('/slack/send', metadata, file, 'attachment');
      return String(body.id ?? '');
    }
  };
};
