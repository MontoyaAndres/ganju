// Files a function, a trigger or a broadcast sends to a customer: a project
// resource, sent by the resource-handler container so large files never sit
// in a worker. The database layer decides what goes out; this is how.

/** A project resource with a stored file. */
export interface ChannelMediaFile {
  id: string;
  title: string;
  mimeType: string;
  fileKey: string;
  fileName: string | null;
  size: number | null;
}

export interface ChannelMediaSender {
  /**
   * The file in the number's WhatsApp media store, uploaded once per sender
   * and reused: Meta keeps an id 30 days.
   */
  whatsappMediaId(
    sender: { accessToken: string; phoneNumberId: string },
    file: ChannelMediaFile
  ): Promise<string>;
  /** Sends the file in a Telegram, Discord or Slack chat; the message's id. */
  send(
    target: {
      platform: 'telegram' | 'discord' | 'slack';
      botToken: string;
      chatId: string;
      caption?: string;
    },
    file: ChannelMediaFile
  ): Promise<string>;
  /**
   * A short-lived public link to the file, for platforms that only take
   * files by URL (Instagram).
   */
  fileLink(file: ChannelMediaFile): Promise<string>;
}

/** `final`: the same file will fail again (too big, a refused type). */
export class ChannelMediaError extends Error {
  readonly final: boolean;

  constructor(message: string, final = false) {
    super(message);
    this.name = 'ChannelMediaError';
    this.final = final;
  }
}

export type ChannelMediaKind = 'image' | 'video' | 'document';

/** How WhatsApp sends a file: as an image, a video or a document. */
export const channelMediaKind = (mimeType: string): ChannelMediaKind => {
  const type = mimeType.split(';')[0].trim().toLowerCase();
  if (type === 'image/jpeg' || type === 'image/png') return 'image';
  if (type === 'video/mp4' || type === 'video/3gpp') return 'video';
  return 'document';
};

/** The line the bot's history gets for a file sent with a message. */
export const channelMediaNote = (kind: ChannelMediaKind, title: string) =>
  `[${kind}: ${title}]`;
