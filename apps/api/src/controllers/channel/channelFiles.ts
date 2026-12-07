import { Context } from 'hono';
import { v7 as uuid } from 'uuid';
import { utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';

import { readChannelFile } from '../../utils';
import { MediaTooLarge } from './voiceNotes';

import type { FileReader } from '../../utils';
import type { ChannelFileRecord } from '@ganju/utils';
import type { RunUserMessage } from './runner';
import type { VoiceNoteDownload } from './voiceNotes';
import type { AppEnv } from '../../types';

// Images and documents on every channel, once the project has them on. Each
// platform finds the file in its payload and holds it in the buffer by
// reference, like a voice note; here it is downloaded, kept for the team, and
// read into a summary and the content the bot answers from.

// Who reads a turn's files: the organization's Google key when it has one,
// with ours behind it if that call fails.
export interface ChannelFileReaders {
  primary: FileReader | null;
  fallback: FileReader | null;
}

export interface ChannelFileContext {
  channel: { id: string; platform: string };
  organizationId: string;
  projectId: string;
  conversationId: string;
  locale?: string | null;
  // False keeps the file for the team without calling a model.
  read: boolean;
  // How long a model may take over the turn's files, when someone is waiting
  // to see the message rather than for an answer. A file not read in time is
  // still kept, so the team can open it. Past twice this, the caller has
  // recorded the files as not downloaded, and nothing more is stored.
  readWithinMs?: number;
}

// Under its own prefix, so the bucket's lifecycle rule can expire files with
// the messages they came on, and erasure can find them by organization. A
// channel's files share one prefix, so removing it is a single listing.
export const channelFilePrefix = (
  organizationId: string,
  projectId?: string,
  channelId?: string
) =>
  [
    utils.constants.CHANNEL_FILE_KEY_PREFIX,
    organizationId,
    projectId,
    channelId
  ]
    .filter(Boolean)
    .join('/') + '/';

class ReadTimedOut extends Error {}

// Run a model call until `ms` runs out, then stop it: left running, its
// tokens would be spent with nothing recorded.
const within = async <T>(
  run: (signal?: AbortSignal) => Promise<T>,
  ms: number | null
): Promise<T> => {
  if (ms == null) return run();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => {
            controller.abort();
            reject(new ReadTimedOut());
          },
          Math.max(0, ms)
        );
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Download, keep and read the files in a turn's messages. A file is recorded
 * on its message under CHANNEL_FILE_METADATA_KEY whatever happens to it, so
 * the team sees it was sent; only one that was read has content for the bot.
 *
 * One file at a time: each is held whole, then again as base64 for the
 * model, and a burst of large ones together would not fit in memory. A model
 * reads the first CHANNEL_FILE_MAX_READ_PER_TURN; the rest are only kept.
 */
export const readChannelFiles = async (
  c: Context<AppEnv>,
  context: ChannelFileContext,
  messages: RunUserMessage[],
  download: VoiceNoteDownload,
  readers: ChannelFileReaders
): Promise<RunUserMessage[]> => {
  const deadline =
    context.readWithinMs != null ? Date.now() + context.readWithinMs : null;
  const givenUpAt =
    context.readWithinMs != null ? Date.now() + context.readWithinMs * 2 : null;
  let modelReads = 0;
  const out: RunUserMessage[] = [];

  for (const message of messages) {
    const file = message.file;
    if (!file) {
      out.push(message);
      continue;
    }
    const name = utils.cleanChannelFileName(file.name);
    const record: ChannelFileRecord = {
      name,
      mimeType: utils.bareMimeType(file.mimeType) || null,
      size: file.size ?? null,
      kind: utils.channelFileKind(file.mimeType, file.name),
      read: false
    };

    try {
      if (file.size != null && file.size > utils.CHANNEL_FILE_MAX_BYTES) {
        throw new MediaTooLarge();
      }
      const downloaded = await download(file, utils.CHANNEL_FILE_MAX_BYTES);
      const mimeType =
        record.mimeType ||
        utils.bareMimeType(downloaded.mimeType) ||
        'application/octet-stream';
      record.mimeType = mimeType;
      record.size = downloaded.bytes.byteLength;
      record.kind ??= utils.channelFileKind(mimeType, file.name);

      // The caller stopped waiting and wrote the row without a file: one
      // stored now would have nothing pointing to it.
      if (givenUpAt != null && Date.now() >= givenUpAt) {
        throw new ReadTimedOut();
      }
      const key = `${channelFilePrefix(context.organizationId, context.projectId, context.channel.id)}${context.conversationId}/${uuid()}`;
      await c.env.STORAGE_BUCKET.put(key, downloaded.bytes, {
        httpMetadata: { contentType: mimeType }
      });
      record.key = key;

      if (!record.kind) {
        record.unsupported = true;
      } else if (!context.read) {
        record.skipped = true;
      } else if (record.kind === 'text') {
        Object.assign(record, utils.readTextChannelFile(downloaded.bytes), {
          read: true
        });
      } else if (
        record.kind === 'pdf' &&
        (utils.pdfPageCount(downloaded.bytes) ?? 0) >
          utils.CHANNEL_FILE_MAX_PDF_PAGES
      ) {
        record.tooLarge = true;
      } else if (
        modelReads >= utils.CHANNEL_FILE_MAX_READ_PER_TURN ||
        (deadline != null && Date.now() >= deadline)
      ) {
        record.skipped = true;
      } else {
        modelReads++;
        const primary = readers.primary || readers.fallback;
        if (!primary) throw new Error('No key to read files with');
        const input = {
          bytes: downloaded.bytes,
          mimeType: utils.channelFileModelMimeType(
            record.kind,
            mimeType,
            file.name
          ),
          language: utils.channelFileSummaryLanguage(context.locale)
        };
        const remaining = () =>
          deadline != null ? deadline - Date.now() : null;
        let used = primary;
        let reading;
        try {
          reading = await within(
            signal => readChannelFile(primary, input, signal),
            remaining()
          );
        } catch (error) {
          const fallback =
            primary === readers.primary ? readers.fallback : null;
          if (!fallback || error instanceof ReadTimedOut) throw error;
          await dbUtils.handleError(c, error, {
            service: utils.constants.SERVICE_NAME_API,
            metadata: {
              source: 'channel-file-own-key',
              platform: context.channel.platform,
              channelId: context.channel.id
            }
          });
          used = fallback;
          record.fallback = true;
          reading = await within(
            signal => readChannelFile(fallback, input, signal),
            remaining()
          );
        }
        Object.assign(record, {
          read: true,
          summary: reading.summary,
          content: reading.content,
          provider: 'google',
          model: reading.model,
          paidBy: used.paidBy,
          tokensIn: reading.tokensIn,
          tokensOut: reading.tokensOut
        });
      }
    } catch (error) {
      if (error instanceof MediaTooLarge) {
        // A file of a kind the bot never reads is told so, not asked for a
        // smaller one.
        if (record.kind) record.tooLarge = true;
        else record.unsupported = true;
      } else if (error instanceof ReadTimedOut) {
        record.skipped = true;
      } else {
        await dbUtils.handleError(c, error, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'channel-file',
            platform: context.channel.platform,
            channelId: context.channel.id,
            externalMessageId: message.externalMessageId
          }
        });
      }
    }

    out.push({
      ...message,
      file: null,
      metadata: {
        ...message.metadata,
        [utils.CHANNEL_FILE_METADATA_KEY]: record
      }
    });
  }
  return out;
};

// A file in a turn that won't run, and that nobody is reading the chat for:
// recorded as sent, not downloaded.
export const markChannelFileSkipped = (
  message: RunUserMessage
): RunUserMessage =>
  message.file
    ? {
        ...message,
        file: null,
        metadata: {
          ...message.metadata,
          [utils.CHANNEL_FILE_METADATA_KEY]: {
            name: utils.cleanChannelFileName(message.file.name),
            mimeType: utils.bareMimeType(message.file.mimeType) || null,
            size: message.file.size ?? null,
            kind: utils.channelFileKind(
              message.file.mimeType,
              message.file.name
            ),
            read: false,
            skipped: true
          } satisfies ChannelFileRecord
        }
      }
    : message;
