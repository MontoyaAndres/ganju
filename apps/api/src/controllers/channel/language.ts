import { and, desc, eq } from 'drizzle-orm';
import { db } from '@ganju/db';
import { utils } from '@ganju/utils';

// Earlier messages read when the newest say nothing about the language (a
// photo alone, a number, "ok").
const RECENT_MESSAGES = 10;

/**
 * The language for the replies the runner writes itself (a file too large,
 * the daily limit, an error): the one the customer writes in, from what they
 * just sent or their recent messages in the chat, then what the platform says
 * about them. Never fails: an unreadable history falls back to the platform.
 */
export const replyLanguage = async (
  dbInstance: ReturnType<typeof db.create>,
  chat: { conversationId: string } | { channelId: string; externalId: string },
  typedNewestFirst: string[],
  platformLocale?: string | null
): Promise<string> => {
  for (const text of typedNewestFirst) {
    const language = utils.detectTextLanguage(text);
    if (language) return language;
  }
  try {
    const message = db.schema.channelMessage;
    const conversation = db.schema.channelConversation;
    const rows = await dbInstance
      .select({ content: message.content })
      .from(message)
      .innerJoin(conversation, eq(conversation.id, message.conversationId))
      .where(
        and(
          eq(message.role, utils.constants.ROLE_MESSAGE_USER),
          'conversationId' in chat
            ? eq(conversation.id, chat.conversationId)
            : and(
                eq(conversation.channelId, chat.channelId),
                eq(conversation.externalConversationId, chat.externalId)
              )
        )
      )
      .orderBy(desc(message.createdAt))
      .limit(RECENT_MESSAGES);
    return utils.customerLanguage(
      [...typedNewestFirst, ...rows.map(row => row.content || '')],
      platformLocale
    );
  } catch {
    return utils.customerLanguage(typedNewestFirst, platformLocale);
  }
};
