import { Context } from 'hono';
import { and, desc, eq, getTableColumns, ilike, or, sql } from 'drizzle-orm';
import type { AnyColumn } from 'drizzle-orm';
import { v7 as uuid } from 'uuid';
import { z } from 'zod';
import { createChannelMediaSender } from '@ganju/containers';
import { db, utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';
import type { DbExecutor } from '@ganju/db';
import type { PendingToolConfirmations } from '@ganju/utils';

import {
  handleTelegramWebhook,
  handleTelegramDebouncedBatch,
  registerTelegramWebhook,
  getTelegramBotInfo
} from './telegram';
import {
  handleSlackWebhook,
  handleSlackDebouncedBatch,
  getSlackBotInfo
} from './slack';
import {
  handleDiscordInteraction,
  handleDiscordIngest,
  handleDiscordDebouncedBatch,
  getDiscordBotInfo,
  startGateway,
  stopGateway
} from './discord';
import {
  handleWhatsappWebhook,
  handleWhatsappVerification,
  handleWhatsappDebouncedBatch,
  getWhatsappBotInfo
} from './whatsapp';
import { unsubscribeWhatsappAccount } from './whatsappDisconnect';

import type { TelegramBotInfo } from './telegram';
import type { SlackBotInfo } from './slack';
import type { DiscordBotInfo } from './discord';
import type { WhatsappBotInfo } from './whatsapp';
import { loadCommandPrompts } from './proxiedPrompts';
import { claimBufferedBatch } from './debounce';
import { assertNoChannelConflict } from './conflicts';
import {
  getInstagramAccount,
  handleInstagramDebouncedBatch,
  syncInstagramComments
} from './instagram';
import { noteChannelReceives } from './health';
import { getMessengerPage, handleMessengerDebouncedBatch } from './messenger';
import { loadProjectChannel } from './projectChannel';
import { channelFilePrefix } from './channelFiles';
import { subscribeWhatsappApp } from './whatsappTemplates';
import {
  registerTelegramBotCommands,
  registerDiscordCommands,
  Plan
} from '../../utils';

import type {
  BufferedChannelMessage,
  ChannelBufferEnvelope
} from '@ganju/utils';
import type { AppEnv } from '../../types';

const list = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.CHANNEL_GET.parseAsync({
    projectId: c.req.param('projectId'),
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });

  const dbInstance = db.create(c);

  const artifact = await dbInstance.query.artifact.findFirst({
    where: eq(db.schema.artifact.projectId, currentValues.projectId),
    with: { channels: true }
  });

  if (!artifact) throw new Error('Artifact not found for the project');

  return c.json(
    artifact.channels
      .filter(
        channel => channel.platform !== utils.constants.CHANNEL_PLATFORM_TEST
      )
      .map(({ credentials: _c, webhookSecret: _w, ...rest }) => ({
        ...rest,
        hasCredentials: true
      }))
  );
};

const create = async (c: Context<AppEnv>) => {
  const body = await c.req.json();
  const currentValues = await utils.Schema.CHANNEL_CREATE.parseAsync({
    ...body,
    projectId: c.req.param('projectId'),
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });
  // Its token, expiry and webhook subscription come from the sign-in.
  if (currentValues.platform === utils.constants.CHANNEL_PLATFORM_INSTAGRAM) {
    return c.json(
      { error: 'Instagram is connected with Connect with Instagram.' },
      400
    );
  }
  if (currentValues.platform === utils.constants.CHANNEL_PLATFORM_MESSENGER) {
    return c.json(
      { error: 'Messenger is connected with Connect with Facebook.' },
      400
    );
  }
  return c.json(await createChannel(c, currentValues));
};

type ChannelCreateValues = Awaited<
  ReturnType<typeof utils.Schema.CHANNEL_CREATE.parseAsync>
>;

export const createChannel = async (
  c: Context<AppEnv>,
  currentValues: ChannelCreateValues
) => {
  const dbInstance = db.create(c);
  const encryptionKey = utils.getCredentialEncryptionKey(c);

  const rawSecret = uuid().replace(/-/g, '') + uuid().replace(/-/g, '');
  const hashedSecret = await utils.sha256Hex(rawSecret);
  const apiUrl = utils.getEnv(c, 'NEXT_PUBLIC_API_URL');

  if (!apiUrl) throw new Error('Missing env: NEXT_PUBLIC_API_URL');

  let platformMetadata: Record<string, unknown> | null = null;
  let telegramBotInfo: TelegramBotInfo | null = null;
  let slackBotInfo: SlackBotInfo | null = null;
  let discordBotInfo: DiscordBotInfo | null = null;
  let whatsappBotInfo: WhatsappBotInfo | null = null;
  let instagramAccount: Awaited<ReturnType<typeof getInstagramAccount>> | null =
    null;
  if (currentValues.platform === utils.constants.CHANNEL_PLATFORM_TELEGRAM) {
    telegramBotInfo = await getTelegramBotInfo(
      currentValues.credentials.botToken
    );
    platformMetadata = { telegram: { bot: telegramBotInfo } };
  } else if (
    currentValues.platform === utils.constants.CHANNEL_PLATFORM_SLACK
  ) {
    if (
      !currentValues.credentials.botToken ||
      !currentValues.credentials.signingSecret
    ) {
      throw new Error(
        'Slack channels require both a bot token and a signing secret.'
      );
    }
    // Verifies the bot token and gives us the bot identity for the card +
    // duplicate-connection detection. The signing secret can't be verified
    // until Slack signs the first webhook, so we store it as-is.
    slackBotInfo = await getSlackBotInfo(currentValues.credentials.botToken);
    platformMetadata = { slack: { bot: slackBotInfo } };
  } else if (
    currentValues.platform === utils.constants.CHANNEL_PLATFORM_DISCORD
  ) {
    if (
      !currentValues.credentials.botToken ||
      !currentValues.credentials.applicationId ||
      !currentValues.credentials.publicKey
    ) {
      throw new Error(
        'Discord channels require a bot token, an application id, and the application public key.'
      );
    }
    // Verifies the bot token and gives us the bot identity for the card +
    // duplicate-connection detection. The public key is verified later when
    // Discord signs the first interaction, so we store it as-is.
    discordBotInfo = await getDiscordBotInfo(
      currentValues.credentials.botToken
    );
    discordBotInfo.applicationId = currentValues.credentials.applicationId;
    platformMetadata = { discord: { bot: discordBotInfo } };
  } else if (
    currentValues.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP
  ) {
    if (
      !currentValues.credentials.accessToken ||
      !currentValues.credentials.phoneNumberId ||
      !currentValues.credentials.verifyToken ||
      !currentValues.credentials.appSecret
    ) {
      throw new Error(
        'WhatsApp channels require an access token, a phone number id, a webhook verify token, and the app secret.'
      );
    }
    // Verifies the access token can act for the number and gives us the bot
    // identity for the card + duplicate-connection detection. The verify token
    // and app secret can't be checked until Meta calls the webhook, so they're
    // stored as-is.
    whatsappBotInfo = await getWhatsappBotInfo(
      currentValues.credentials.accessToken,
      currentValues.credentials.phoneNumberId
    );
    platformMetadata = { whatsapp: { bot: whatsappBotInfo } };
    // Message templates belong to the business account. The token usually
    // tells which one; when it can't, the templates page asks for it.
    if (!currentValues.credentials.businessAccountId?.trim()) {
      const found = await db.whatsappTemplates
        .detectBusinessAccount(
          currentValues.credentials.accessToken,
          currentValues.credentials.phoneNumberId
        )
        .catch(() => null);
      delete currentValues.credentials.businessAccountId;
      if (found?.businessAccountId) {
        currentValues.credentials.businessAccountId = found.businessAccountId;
      }
    }
  }

  if (currentValues.platform === utils.constants.CHANNEL_PLATFORM_INSTAGRAM) {
    // Only made by the Instagram sign-in, which hands over the business's
    // token and the account picked.
    const { accessToken, accountId, username } = currentValues.credentials;
    if (!accessToken || !accountId) {
      throw new Error('Instagram channels are connected with Instagram.');
    }
    instagramAccount = await getInstagramAccount(
      accessToken,
      accountId,
      username ?? null
    );
    platformMetadata = {
      instagram: {
        bot: instagramAccount,
        tokenExpiresAt: currentValues.credentials.tokenExpiresAt ?? null
      }
    };
    currentValues.credentials = { accessToken, accountId };
  }

  let messengerPage: Awaited<ReturnType<typeof getMessengerPage>> | null = null;
  if (currentValues.platform === utils.constants.CHANNEL_PLATFORM_MESSENGER) {
    // Only made by the Facebook sign-in, which hands over the Page's token.
    const { accessToken, pageId, pageName } = currentValues.credentials;
    if (!accessToken || !pageId) {
      throw new Error('Messenger channels are connected with Facebook Login.');
    }
    messengerPage = await getMessengerPage(
      accessToken,
      pageId,
      pageName ?? null
    );
    platformMetadata = { messenger: { bot: messengerPage } };
    currentValues.credentials = { accessToken, pageId: messengerPage.id };
  }

  const encryptedCredentials = utils.encryptString(
    JSON.stringify(currentValues.credentials),
    encryptionKey
  );

  const result = await dbInstance.transaction(async tx => {
    const [project] = await tx
      .select()
      .from(db.schema.project)
      .where(
        and(
          eq(db.schema.project.id, currentValues.projectId),
          eq(db.schema.project.organizationId, currentValues.organizationId)
        )
      )
      .limit(1);

    if (!project) throw new Error('Project not found');

    const [artifactRow] = await tx
      .select()
      .from(db.schema.artifact)
      .where(eq(db.schema.artifact.projectId, currentValues.projectId))
      .limit(1);

    if (!artifactRow) throw new Error('Artifact not found for the project');

    // Free plan caps the number of connected channels per artifact.
    Plan.assertChannelQuota(
      await Plan.getEffectivePlan(tx, currentValues.organizationId),
      artifactRow.channelCount
    );

    if (telegramBotInfo) {
      await assertNoChannelConflict(tx, {
        platform: utils.constants.CHANNEL_PLATFORM_TELEGRAM,
        match: [
          sql`(${db.schema.channel.metadata}->'telegram'->'bot'->>'id')::bigint = ${telegramBotInfo.id}`
        ],
        subject: `Telegram bot @${telegramBotInfo.username}`,
        noun: 'bot',
        userId: currentValues.userId,
        organizationId: currentValues.organizationId
      });
    }

    if (slackBotInfo) {
      await assertNoChannelConflict(tx, {
        platform: utils.constants.CHANNEL_PLATFORM_SLACK,
        // Same bot user in the same workspace = the same Slack app.
        match: [
          sql`${db.schema.channel.metadata}->'slack'->'bot'->>'teamId' = ${slackBotInfo.teamId}`,
          sql`${db.schema.channel.metadata}->'slack'->'bot'->>'userId' = ${slackBotInfo.userId}`
        ],
        subject: slackBotInfo.username
          ? `Slack app @${slackBotInfo.username}`
          : 'this Slack app',
        noun: 'app',
        userId: currentValues.userId,
        organizationId: currentValues.organizationId
      });
    }

    if (discordBotInfo) {
      await assertNoChannelConflict(tx, {
        platform: utils.constants.CHANNEL_PLATFORM_DISCORD,
        // Same bot user = the same Discord application.
        match: [
          sql`${db.schema.channel.metadata}->'discord'->'bot'->>'id' = ${discordBotInfo.id}`
        ],
        subject: discordBotInfo.username
          ? `Discord bot @${discordBotInfo.username}`
          : 'this Discord bot',
        noun: 'bot',
        userId: currentValues.userId,
        organizationId: currentValues.organizationId
      });
    }

    if (whatsappBotInfo) {
      await assertNoChannelConflict(tx, {
        platform: utils.constants.CHANNEL_PLATFORM_WHATSAPP,
        // Same Cloud API phone-number id = the same WhatsApp sender.
        match: [
          sql`${db.schema.channel.metadata}->'whatsapp'->'bot'->>'phoneNumberId' = ${whatsappBotInfo.phoneNumberId}`
        ],
        subject: whatsappBotInfo.displayPhoneNumber
          ? `WhatsApp number ${whatsappBotInfo.displayPhoneNumber}`
          : 'this WhatsApp number',
        noun: 'number',
        userId: currentValues.userId,
        organizationId: currentValues.organizationId
      });
    }

    if (messengerPage) {
      await assertNoChannelConflict(tx, {
        platform: utils.constants.CHANNEL_PLATFORM_MESSENGER,
        match: [
          sql`${db.schema.channel.metadata}->'messenger'->'bot'->>'id' = ${messengerPage.id}`
        ],
        subject: messengerPage.name
          ? `Facebook Page ${messengerPage.name}`
          : 'this Facebook Page',
        noun: 'Page',
        userId: currentValues.userId,
        organizationId: currentValues.organizationId
      });
    }

    if (instagramAccount) {
      await assertNoChannelConflict(tx, {
        platform: utils.constants.CHANNEL_PLATFORM_INSTAGRAM,
        match: [
          sql`${db.schema.channel.metadata}->'instagram'->'bot'->>'id' = ${instagramAccount.id}`
        ],
        subject: instagramAccount.username
          ? `Instagram account @${instagramAccount.username}`
          : 'this Instagram account',
        noun: 'account',
        userId: currentValues.userId,
        organizationId: currentValues.organizationId
      });
    }

    if (currentValues.llmId) {
      const [llmRow] = await tx
        .select({ id: db.schema.organizationLlm.id })
        .from(db.schema.organizationLlm)
        .where(
          and(
            eq(db.schema.organizationLlm.id, currentValues.llmId),
            eq(
              db.schema.organizationLlm.organizationId,
              currentValues.organizationId
            )
          )
        )
        .limit(1);

      if (!llmRow) throw new Error('LLM not found for the organization');
    }

    const [channelRow] = await tx
      .insert(db.schema.channel)
      .values({
        platform: currentValues.platform,
        status: utils.constants.STATUS_ACTIVE,
        config: currentValues.config || null,
        metadata: platformMetadata,
        credentials: encryptedCredentials,
        webhookSecret: hashedSecret,
        artifactId: artifactRow.id,
        llmId: currentValues.llmId || null
      })
      .returning();

    await tx
      .update(db.schema.artifact)
      .set({
        channelCount: sql`(${db.schema.artifact.channelCount}::int + 1)::int`
      })
      .where(eq(db.schema.artifact.id, artifactRow.id));

    if (currentValues.platform === utils.constants.CHANNEL_PLATFORM_TELEGRAM) {
      const webhookUrl = `${apiUrl}/channel/${channelRow.id}/webhook/telegram`;
      await registerTelegramWebhook(
        currentValues.credentials.botToken,
        webhookUrl,
        rawSecret
      );

      await registerTelegramBotCommands(
        currentValues.credentials.botToken,
        await loadCommandPrompts(db.create(c), artifactRow.id)
      );
    }

    if (currentValues.platform === utils.constants.CHANNEL_PLATFORM_DISCORD) {
      await registerDiscordCommands(
        currentValues.credentials.botToken,
        currentValues.credentials.applicationId,
        await loadCommandPrompts(db.create(c), artifactRow.id)
      );
    }

    return channelRow;
  });

  // Meta only posts a number's messages to the Callback URL once the app is
  // subscribed to its business account; owners rarely know to do it.
  if (
    currentValues.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP &&
    currentValues.credentials.businessAccountId
  ) {
    await subscribeWhatsappApp(c, result.id, {
      accessToken: currentValues.credentials.accessToken,
      phoneNumberId: currentValues.credentials.phoneNumberId,
      businessAccountId: currentValues.credentials.businessAccountId
    });
  }

  // Open the persistent Gateway connection AFTER the channel row is committed —
  // the DiscordGatewayDO reads the row (over its own connection) on start().
  if (currentValues.platform === utils.constants.CHANNEL_PLATFORM_DISCORD) {
    await startGateway(c, result.id);
  }

  const { credentials: _c, webhookSecret: _w, ...safe } = result;
  return safe;
};

const update = async (c: Context<AppEnv>) => {
  const body = await c.req.json();
  const currentValues = await utils.Schema.CHANNEL_UPDATE.parseAsync({
    ...body,
    channelId: c.req.param('channelId'),
    projectId: c.req.param('projectId'),
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });

  const dbInstance = db.create(c);
  const updates: Record<string, unknown> = {};

  const channel = await loadProjectChannel(
    dbInstance,
    currentValues.projectId,
    currentValues.channelId
  );
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  const isInstagram =
    channel.platform === utils.constants.CHANNEL_PLATFORM_INSTAGRAM;
  const hadComments = utils.resolveCommentReply(channel.config).enabled;
  const patchedComments = currentValues.configPatch?.commentReply;
  // A whole config replaces the stored one: without the setting, it's off.
  const wantComments =
    currentValues.config !== undefined
      ? utils.resolveCommentReply(currentValues.config).enabled
      : patchedComments
        ? patchedComments.enabled
        : null;
  if (!isInstagram && (currentValues.config?.commentReply || patchedComments)) {
    return c.json(
      { error: { message: 'Only Instagram channels answer comments.' } },
      400
    );
  }

  if (currentValues.status) updates.status = currentValues.status;
  if (currentValues.config !== undefined) updates.config = currentValues.config;
  else if (currentValues.configPatch) {
    updates.config = sql`(coalesce(${db.schema.channel.config}::jsonb, '{}'::jsonb) || ${JSON.stringify(currentValues.configPatch)}::jsonb)::json`;
  }
  if (currentValues.credentials) {
    const encryptionKey = utils.getCredentialEncryptionKey(c);
    updates.credentials = utils.encryptString(
      JSON.stringify(currentValues.credentials),
      encryptionKey
    );
  }

  if (currentValues.llmId !== undefined) {
    if (currentValues.llmId === null) {
      updates.llmId = null;
    } else {
      const [llmRow] = await dbInstance
        .select({ id: db.schema.organizationLlm.id })
        .from(db.schema.organizationLlm)
        .where(
          and(
            eq(db.schema.organizationLlm.id, currentValues.llmId),
            eq(
              db.schema.organizationLlm.organizationId,
              currentValues.organizationId
            )
          )
        )
        .limit(1);

      if (!llmRow) throw new Error('LLM not found for the organization');
      updates.llmId = currentValues.llmId;
    }
  }

  // Instagram sends an account's comments only once asked to, so the setting
  // is saved only after Instagram accepts: on and deaf would look like it
  // works. Asked again on every save while on, which repairs a subscription
  // that was lost.
  let commentsChanged = false;
  if (isInstagram && wantComments !== null && (wantComments || hadComments)) {
    try {
      await syncInstagramComments(c, channel, wantComments);
      // The same call subscribes the account to messages.
      await noteChannelReceives(c, channel);
      commentsChanged = wantComments !== hadComments;
    } catch (error) {
      // Off always saves: the webhook reads the setting too.
      if (wantComments) {
        const message = error instanceof Error ? error.message : '';
        return c.json({ error: { message } }, 502);
      }
    }
  }

  const [updated] = await dbInstance
    .update(db.schema.channel)
    .set(updates)
    .where(eq(db.schema.channel.id, currentValues.channelId))
    .returning()
    .catch(async error => {
      // Not saved: Instagram goes back to what the stored setting says.
      if (commentsChanged) {
        await syncInstagramComments(c, channel, hadComments).catch(
          () => undefined
        );
      }
      throw error;
    });

  if (!updated) throw new Error('Channel not found');

  // Keep the Discord Gateway connection in sync: an active channel (re)connects
  // — also picking up rotated credentials — while a disabled one disconnects.
  if (updated.platform === utils.constants.CHANNEL_PLATFORM_DISCORD) {
    if (updated.status === utils.constants.STATUS_ACTIVE) {
      await startGateway(c, updated.id);
    } else {
      await stopGateway(c, updated.id);
    }
  }

  const { credentials: _c, webhookSecret: _w, ...safe } = updated;
  return c.json(safe);
};

/**
 * A new token for a channel whose old one was revoked or expired. It must
 * belong to the same bot or number, so the conversations stay where they
 * are; then the channel's problem is cleared.
 */
const replaceToken = async (c: Context<AppEnv>) => {
  const { token } = await utils.Schema.CHANNEL_TOKEN.parseAsync(
    await c.req.json()
  );
  const dbInstance = db.create(c);
  const channel = await loadProjectChannel(
    dbInstance,
    c.req.param('projectId') ?? '',
    c.req.param('channelId') ?? ''
  );
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  const encryptionKey = utils.getCredentialEncryptionKey(c);
  const credentials = JSON.parse(
    utils.decryptString(channel.credentials, encryptionKey)
  ) as Record<string, string>;
  const metadata = (channel.metadata ?? {}) as {
    telegram?: { bot?: TelegramBotInfo };
    slack?: { bot?: SlackBotInfo };
    discord?: { bot?: DiscordBotInfo };
  };
  const otherBot = () =>
    c.json(
      {
        error:
          'This token belongs to a different bot. Use the new token of the bot this channel was connected with.'
      },
      400
    );
  const refused = (platform: string) =>
    c.json(
      {
        error: `${platform} didn't accept this token. Check it and try again.`
      },
      400
    );
  const updates: Record<string, unknown> = {};
  let telegramSecret: string | null = null;

  if (channel.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP) {
    try {
      await getWhatsappBotInfo(token, credentials.phoneNumberId);
    } catch {
      return c.json(
        {
          error:
            "Meta didn't accept this token for the channel's phone number. Check that it belongs to the same app and number."
        },
        400
      );
    }
    // Reading the number doesn't prove the token may send.
    const found = await db.whatsappTemplates
      .detectBusinessAccount(token, credentials.phoneNumberId)
      .catch(() => null);
    if (found?.canMessage === false) {
      return c.json(
        {
          error:
            "This token can't send messages: it's missing the whatsapp_business_messaging permission. Add it to the token in Meta and paste it again."
        },
        400
      );
    }
    if (!credentials.businessAccountId && found?.businessAccountId) {
      credentials.businessAccountId = found.businessAccountId;
    }
    credentials.accessToken = token;
  } else if (channel.platform === utils.constants.CHANNEL_PLATFORM_TELEGRAM) {
    const bot = await getTelegramBotInfo(token).catch(() => null);
    if (!bot) return refused('Telegram');
    if (bot.id !== metadata.telegram?.bot?.id) return otherBot();
    // Only the secret's hash is kept, so the webhook gets a new one.
    telegramSecret = uuid().replace(/-/g, '') + uuid().replace(/-/g, '');
    updates.webhookSecret = await utils.sha256Hex(telegramSecret);
    credentials.botToken = token;
  } else if (channel.platform === utils.constants.CHANNEL_PLATFORM_SLACK) {
    const bot = await getSlackBotInfo(token).catch(() => null);
    if (!bot) return refused('Slack');
    const known = metadata.slack?.bot;
    if (bot.teamId !== known?.teamId || bot.userId !== known?.userId) {
      return otherBot();
    }
    credentials.botToken = token;
  } else if (channel.platform === utils.constants.CHANNEL_PLATFORM_DISCORD) {
    const bot = await getDiscordBotInfo(token).catch(() => null);
    if (!bot) return refused('Discord');
    if (bot.id !== metadata.discord?.bot?.id) return otherBot();
    credentials.botToken = token;
  } else {
    return c.json({ error: "This channel doesn't use a token." }, 400);
  }

  await dbInstance
    .update(db.schema.channel)
    .set({
      ...updates,
      credentials: utils.encryptString(
        JSON.stringify(credentials),
        encryptionKey
      )
    })
    .where(eq(db.schema.channel.id, channel.id));
  if (telegramSecret) {
    // Stored first: a webhook already signing with a secret the database
    // doesn't have would get every message refused. If Telegram says no,
    // the old token and secret go back.
    const apiUrl = utils.getEnv(c, 'NEXT_PUBLIC_API_URL');
    try {
      if (!apiUrl) throw new Error('Missing env: NEXT_PUBLIC_API_URL');
      await registerTelegramWebhook(
        token,
        `${apiUrl}/channel/${channel.id}/webhook/telegram`,
        telegramSecret
      );
    } catch (error) {
      await dbInstance
        .update(db.schema.channel)
        .set({
          credentials: channel.credentials,
          webhookSecret: channel.webhookSecret
        })
        .where(eq(db.schema.channel.id, channel.id));
      throw error;
    }
  }
  // A token from another Meta app: that app has to be subscribed to the
  // business account, or its messages never reach the webhook.
  if (
    channel.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP &&
    credentials.businessAccountId
  ) {
    await subscribeWhatsappApp(
      c,
      channel.id,
      credentials as unknown as Parameters<typeof subscribeWhatsappApp>[2]
    );
  }
  await db.channels.clearChannelProblem(dbInstance, channel.id);
  if (
    channel.platform === utils.constants.CHANNEL_PLATFORM_DISCORD &&
    channel.status === utils.constants.STATUS_ACTIVE
  ) {
    await startGateway(c, channel.id);
  }
  return c.json({ id: channel.id });
};

// The files customers sent to a channel, all under its prefix: a listing and
// a delete per thousand files.
const deleteChannelFiles = async (
  c: Context<AppEnv>,
  organizationId: string,
  projectId: string,
  channelId: string
) => {
  const prefix = channelFilePrefix(organizationId, projectId, channelId);
  let cursor: string | undefined;
  do {
    const listed = await c.env.STORAGE_BUCKET.list({ prefix, cursor });
    if (listed.objects.length) {
      await c.env.STORAGE_BUCKET.delete(
        listed.objects.map(object => object.key)
      );
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
};

const remove = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.CHANNEL_REMOVE.parseAsync({
    channelId: c.req.param('channelId'),
    projectId: c.req.param('projectId'),
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });

  const dbInstance = db.create(c);

  const removed = await dbInstance.transaction(async tx => {
    const [channelRow] = await tx
      .select()
      .from(db.schema.channel)
      .where(eq(db.schema.channel.id, currentValues.channelId))
      .limit(1);

    if (!channelRow) throw new Error('Channel not found');

    await tx
      .delete(db.schema.channel)
      .where(eq(db.schema.channel.id, currentValues.channelId));

    await tx
      .update(db.schema.artifact)
      .set({
        channelCount: sql`(${db.schema.artifact.channelCount}::int - 1)::int`
      })
      .where(eq(db.schema.artifact.id, channelRow.artifactId));

    return channelRow;
  });
  const removedPlatform = removed.platform;

  // Its messages went with it; so do the files customers sent on them.
  c.executionCtx.waitUntil(
    deleteChannelFiles(
      c,
      currentValues.organizationId,
      currentValues.projectId,
      currentValues.channelId
    ).catch(error =>
      dbUtils.handleError(c, error, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: {
          source: 'channel-files-delete',
          channelId: currentValues.channelId
        }
      })
    )
  );

  if (removedPlatform === utils.constants.CHANNEL_PLATFORM_WHATSAPP) {
    c.executionCtx.waitUntil(
      Promise.resolve()
        .then(() =>
          unsubscribeWhatsappAccount(
            JSON.parse(
              utils.decryptString(
                removed.credentials,
                utils.getCredentialEncryptionKey(c)
              )
            ),
            removed.id
          )
        )
        .catch(error =>
          dbUtils.handleError(c, error, {
            service: utils.constants.SERVICE_NAME_API,
            metadata: {
              source: 'whatsapp-unsubscribe',
              channelId: currentValues.channelId
            }
          })
        )
    );
  }

  // Tear down the persistent Gateway connection for a removed Discord channel.
  if (removedPlatform === utils.constants.CHANNEL_PLATFORM_DISCORD) {
    await stopGateway(c, currentValues.channelId);
  }

  return c.json(currentValues);
};

const LAST_MESSAGE_PREVIEW = 140;
const CONVERSATION_LIST_LIMIT = 200;
const CONVERSATION_LIST_MAX = 2000;
const CONVERSATION_SEARCH_LIMIT = 50;
const SEARCH_TEXT_MIN = 3;

const listConversations = async (c: Context<AppEnv>) => {
  const currentValues =
    await utils.Schema.CHANNEL_LIST_CONVERSATIONS.parseAsync({
      channelId: c.req.param('channelId'),
      projectId: c.req.param('projectId'),
      userId: c.get('user').id,
      organizationId: c.req.param('organizationId')
    });

  const dbInstance = db.create(c);
  if (
    !(await loadProjectChannel(
      dbInstance,
      currentValues.projectId,
      currentValues.channelId
    ))
  ) {
    return c.json({ error: 'Channel not found' }, 404);
  }
  const message = db.schema.channelMessage;
  const conversation = db.schema.channelConversation;
  const read = db.schema.channelConversationRead;
  // When the customer (or anyone else) last wrote, among messages sent.
  const lastAt = (fromCustomer: boolean) =>
    sql`select max(${message.createdAt}) from ${message} where ${message.conversationId} = ${conversation.id} and (${message.metadata}->>'notSent') is null and ${message.role} ${fromCustomer ? sql`=` : sql`<>`} ${utils.constants.ROLE_MESSAGE_USER}`;
  const readAtFor = (userId: string) =>
    sql`select ${read.readAt} from ${read} where ${read.conversationId} = ${conversation.id} and ${read.userId} = ${userId}`;
  // The newest message, so the list shows what the chat is about.
  const newest = (column: AnyColumn) =>
    sql`(select ${column} from ${message} where ${message.conversationId} = ${conversation.id} and (${message.metadata}->>'notSent') is null order by ${message.createdAt} desc, ${message.id} desc limit 1)`;
  const select = () =>
    dbInstance
      .select({
        ...getTableColumns(conversation),
        lastMessage: sql<
          string | null
        >`left(${newest(message.content)}, ${LAST_MESSAGE_PREVIEW})`,
        lastMessageRole: sql<string | null>`${newest(message.role)}`,
        assigneeName: db.schema.user.name,
        assigneeImage: db.schema.user.image,
        // The customer wrote since this member last had the chat open; never
        // opened, since the last answer they got.
        unread: sql<boolean>`coalesce((${lastAt(true)}) > coalesce((${readAtFor(currentValues.userId)}), (${lastAt(false)}), '-infinity'::timestamp), false)`
      })
      .from(conversation)
      .leftJoin(
        db.schema.user,
        eq(db.schema.user.id, conversation.assignedUserId)
      );
  // The inbox asks again every few seconds, so it gets the recent chats and
  // asks for more when someone scrolls for them. A chat that never had a
  // message goes last, not first.
  const asked = Number(c.req.query('limit'));
  const limit = Number.isInteger(asked)
    ? Math.min(Math.max(asked, 1), CONVERSATION_LIST_MAX)
    : CONVERSATION_LIST_LIMIT;
  // Search reaches every chat of the channel, not only the page shown: by
  // name, number, or anything said in it.
  const search = (c.req.query('q') ?? '').trim().slice(0, 100);
  const like = `%${search.replace(/[\\%_]/g, m => `\\${m}`)}%`;
  // Only something written like a phone number is looked up as one, so
  // "pedido 3001" doesn't bring every number that has 3001 in it.
  const digits = /^[\d\s+()-]+$/.test(search) ? search.replace(/\D/g, '') : '';
  const matches = search
    ? or(
        ilike(conversation.title, like),
        ...(digits.length >= 4
          ? [ilike(conversation.externalConversationId, `%${digits}%`)]
          : []),
        // Reading every message is the costly part, so not for a letter or two.
        ...(search.length >= SEARCH_TEXT_MIN
          ? [
              sql`exists (select 1 from ${message} where ${message.conversationId} = ${conversation.id} and (${message.metadata}->>'notSent') is null and ${message.content} ilike ${like})`
            ]
          : [])
      )
    : undefined;
  // For picking where to post: a quiet team group comes before the customers.
  const groupsFirst = c.req.query('groupsFirst') === 'true';
  const rows = await select()
    .where(and(eq(conversation.channelId, currentValues.channelId), matches))
    .orderBy(
      ...(groupsFirst
        ? [
            sql`(${conversation.scope} = ${utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE})`
          ]
        : []),
      sql`${conversation.lastMessageAt} desc nulls last`,
      desc(conversation.id)
    )
    .limit(search ? Math.min(limit, CONVERSATION_SEARCH_LIMIT) : limit);

  // The chat a link opens, or the one open on screen, even when it's older
  // than the page or isn't among the search results.
  const include = c.req.query('include');
  if (
    include &&
    z.uuid().safeParse(include).success &&
    !rows.some(row => row.id === include)
  ) {
    const [extra] = await select()
      .where(
        and(
          eq(conversation.id, include),
          eq(conversation.channelId, currentValues.channelId)
        )
      )
      .limit(1);
    if (extra) {
      return c.json([
        ...rows,
        search ? { ...extra, outsideSearch: true } : extra
      ]);
    }
  }

  return c.json(rows);
};

const listMessages = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.CHANNEL_LIST_MESSAGES.parseAsync({
    channelId: c.req.param('channelId'),
    conversationId: c.req.param('conversationId'),
    projectId: c.req.param('projectId'),
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });

  const dbInstance = db.create(c);
  // The conversation must be this project's channel's own.
  const channelRow = await loadProjectChannel(
    dbInstance,
    currentValues.projectId,
    currentValues.channelId
  );
  const [owned] = channelRow
    ? await dbInstance
        .select({ id: db.schema.channelConversation.id })
        .from(db.schema.channelConversation)
        .where(
          and(
            eq(db.schema.channelConversation.id, currentValues.conversationId),
            eq(db.schema.channelConversation.channelId, channelRow.id)
          )
        )
        .limit(1)
    : [];
  if (!owned) return c.json({ error: 'Conversation not found' }, 404);

  const messages = await dbInstance.query.channelMessage.findMany({
    where: eq(
      db.schema.channelMessage.conversationId,
      currentValues.conversationId
    ),
    orderBy: desc(db.schema.channelMessage.createdAt),
    with: {
      participant: {
        with: {
          linkedUser: {
            columns: { id: true, name: true, image: true }
          }
        }
      },
      usages: {
        with: {
          artifactTool: true,
          artifactResource: true,
          artifactPrompt: true
        }
      }
    }
  });

  // Having the chat open is having read it, up to the newest message this
  // answer carries: one that arrives a moment later stays unread. A
  // millisecond past it, because the database keeps finer times than a Date.
  const newest = messages[0]?.createdAt;
  if (newest) {
    const read = db.schema.channelConversationRead;
    const readAt = new Date(new Date(newest).getTime() + 1);
    await dbInstance
      .insert(read)
      .values({
        conversationId: currentValues.conversationId,
        userId: currentValues.userId,
        readAt
      })
      .onConflictDoUpdate({
        target: [read.conversationId, read.userId],
        set: { readAt: sql`greatest(${read.readAt}, excluded.read_at)` }
      })
      .catch(error => console.error('conversation-read-failed', error));
  }

  return c.json(
    messages.map(message => ({
      ...message,
      usages: message.usages.map(usage => ({
        ...usage,
        artifactTool: usage.artifactTool
          ? {
              ...usage.artifactTool,
              toolDefinition: utils.describeCatalogTool(
                usage.artifactTool.toolKey
              )
            }
          : null
      }))
    }))
  );
};

// The file a customer sent on a message, for the team to open.
const getMessageFile = async (c: Context<AppEnv>) => {
  const currentValues = await utils.Schema.CHANNEL_MESSAGE_FILE.parseAsync({
    channelId: c.req.param('channelId'),
    conversationId: c.req.param('conversationId'),
    messageId: c.req.param('messageId'),
    projectId: c.req.param('projectId'),
    userId: c.get('user').id,
    organizationId: c.req.param('organizationId')
  });

  const dbInstance = db.create(c);
  const channelRow = await loadProjectChannel(
    dbInstance,
    currentValues.projectId,
    currentValues.channelId
  );
  if (!channelRow) return c.json({ error: 'File not found' }, 404);
  const [row] = await dbInstance
    .select({ metadata: db.schema.channelMessage.metadata })
    .from(db.schema.channelMessage)
    .innerJoin(
      db.schema.channelConversation,
      eq(
        db.schema.channelConversation.id,
        db.schema.channelMessage.conversationId
      )
    )
    .where(
      and(
        eq(db.schema.channelMessage.id, currentValues.messageId),
        eq(db.schema.channelConversation.id, currentValues.conversationId),
        eq(db.schema.channelConversation.channelId, channelRow.id)
      )
    )
    .limit(1);
  const file = utils.readChannelFileRecord(row?.metadata);
  if (!file?.key) return c.json({ error: 'File not found' }, 404);
  const object = await c.env.STORAGE_BUCKET.get(file.key);
  if (!object) return c.json({ error: 'File not found' }, 404);

  const type = utils.bareMimeType(file.mimeType);
  const inline = utils.channelFileOpensInline(type);
  const name = utils.cleanChannelFileName(file.name) || 'file';
  return new Response(object.body as unknown as ReadableStream, {
    headers: {
      'content-type': inline ? type : 'application/octet-stream',
      'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
      // Not on a PDF: the browser's own viewer doesn't open in a sandboxed
      // page, and a PDF runs nothing on our origin.
      ...(type === 'application/pdf'
        ? {}
        : { 'content-security-policy': 'sandbox' }),
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=300'
    }
  });
};

// For the dashboard to say it in the member's language.
const CONVERSATION_HELD = 'held';

// The pause a person started has run out (or there is none): the bot answers.
const pauseOver = (channelConfig: unknown) => {
  const column = db.schema.channelConversation.humanAt;
  const cutoff = new Date(
    Date.now() - utils.resolveHandbackAfterHours(channelConfig) * 3_600_000
  );
  // As text: a Date can't be bound inside a raw fragment.
  return sql`(${column} is null or ${column} < ${cutoff.toISOString()}::timestamp)`;
};

// Nobody else is answering the chat: it's unassigned, this member's, or the
// bot's again.
const notHeldByAnother = (channelConfig: unknown, userId: string) => {
  const column = db.schema.channelConversation.assignedUserId;
  return sql`(${column} is null or ${column} = ${userId} or ${pauseOver(channelConfig)})`;
};

// Someone on the team takes a chat (the bot goes quiet in it), hands it to
// another member, or gives it back to the bot. A paused chat goes back to
// the bot by itself after the channel's handback hours, as if the team had
// written then.
const setConversationHandler = async (c: Context<AppEnv>) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const currentValues =
    await utils.Schema.CHANNEL_CONVERSATION_HANDLER.parseAsync({
      channelId: c.req.param('channelId'),
      conversationId: c.req.param('conversationId'),
      projectId: c.req.param('projectId'),
      userId: c.get('user').id,
      organizationId: c.req.param('organizationId'),
      handler: body.handler,
      assigneeId: body.assigneeId,
      takeOver: body.takeOver
    });
  const dbInstance = db.create(c);
  const channelRow = await loadProjectChannel(
    dbInstance,
    currentValues.projectId,
    currentValues.channelId
  );
  if (!channelRow) return c.json({ error: 'Channel not found' }, 404);
  const conversation = db.schema.channelConversation;
  const where = and(
    eq(conversation.id, currentValues.conversationId),
    eq(conversation.channelId, channelRow.id)
  );

  // Only the member answering a chat changes who has it, unless another
  // member says they're taking it over. Checked in the update itself, so two
  // members acting at once can't both win.
  const open = currentValues.takeOver
    ? sql`true`
    : notHeldByAnother(channelRow.config, currentValues.userId);
  const refused = async () => {
    const [row] = await dbInstance
      .select({ assignedUserId: conversation.assignedUserId })
      .from(conversation)
      .where(where)
      .limit(1);
    return row
      ? c.json(
          {
            error: 'Someone else is answering this chat.',
            code: CONVERSATION_HELD,
            assignedUserId: row.assignedUserId
          },
          409
        )
      : c.json({ error: 'Conversation not found' }, 404);
  };

  if (currentValues.handler === 'bot') {
    const [updated] = await dbInstance
      .update(conversation)
      .set({
        humanAt: null,
        assignedUserId: null,
        assignedAt: null,
        pendingToolConfirmation: null,
        // Given back: the handoff's summary is history.
        metadata: sql`(${conversation.metadata}::jsonb - ${utils.HANDOFF_METADATA_KEY}::text)::json`
      })
      .where(and(where, open))
      .returning();
    return updated ? c.json(updated) : refused();
  }

  const assigneeId = currentValues.assigneeId ?? currentValues.userId;
  if (assigneeId !== currentValues.userId) {
    const [member] = await dbInstance
      .select({ userId: db.schema.projectUser.userId })
      .from(db.schema.projectUser)
      .where(
        and(
          eq(db.schema.projectUser.projectId, currentValues.projectId),
          eq(db.schema.projectUser.userId, assigneeId)
        )
      )
      .limit(1);
    if (!member) {
      return c.json(
        { error: "That person isn't on this project.", code: 'not_member' },
        400
      );
    }
  }
  const [updated] = await dbInstance
    .update(conversation)
    .set({
      humanAt: new Date(),
      assignedUserId: assigneeId,
      assignedAt: new Date(),
      // A question the bot had open is meant for the person now.
      pendingToolConfirmation: null,
      // A handoff summary from a pause that already ran out isn't why this
      // chat is with a person now.
      metadata: sql`case when ${pauseOver(channelRow.config)} then (${conversation.metadata}::jsonb - ${utils.HANDOFF_METADATA_KEY}::text)::json else ${conversation.metadata} end`
    })
    .where(and(where, open))
    .returning();
  return updated ? c.json(updated) : refused();
};

// A person on the team answers a customer from the conversation.
const replyToConversation = async (c: Context<AppEnv>) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const user = c.get('user');
  const currentValues =
    await utils.Schema.CHANNEL_CONVERSATION_REPLY.parseAsync({
      channelId: c.req.param('channelId'),
      conversationId: c.req.param('conversationId'),
      projectId: c.req.param('projectId'),
      userId: user.id,
      organizationId: c.req.param('organizationId'),
      text: body.text,
      template: body.template,
      takeOver: body.takeOver
    });
  const dbInstance = db.create(c);
  const channelRow = await loadProjectChannel(
    dbInstance,
    currentValues.projectId,
    currentValues.channelId
  );
  if (!channelRow) return c.json({ error: 'Channel not found' }, 404);
  const conversation = db.schema.channelConversation;
  const where = and(
    eq(conversation.id, currentValues.conversationId),
    eq(conversation.channelId, channelRow.id)
  );
  const [previous] = await dbInstance
    .select({
      humanAt: conversation.humanAt,
      assignedUserId: conversation.assignedUserId,
      assignedAt: conversation.assignedAt
    })
    .from(conversation)
    .where(where)
    .limit(1);
  if (!previous) return c.json({ error: 'Conversation not found' }, 404);
  // Two people answering one customer say different things. The chat is
  // claimed in one step before anything is sent, so two replies at the same
  // moment can't both go out.
  const claimedAt = new Date();
  const [claimed] = await dbInstance
    .update(conversation)
    .set({
      humanAt: claimedAt,
      assignedUserId: user.id,
      assignedAt: claimedAt
    })
    .where(
      and(
        where,
        currentValues.takeOver
          ? sql`true`
          : notHeldByAnother(channelRow.config, user.id)
      )
    )
    .returning({ id: conversation.id });
  if (!claimed) {
    return c.json(
      {
        error: 'Someone else is answering this chat.',
        code: CONVERSATION_HELD,
        assignedUserId: previous.assignedUserId
      },
      409
    );
  }
  try {
    const sent = await db.channels.replyAsPerson(dbInstance, {
      artifactId: channelRow.artifactId,
      channelId: channelRow.id,
      encryptionKey: utils.getCredentialEncryptionKey(c),
      conversationId: currentValues.conversationId,
      member: { id: user.id, name: user.name || user.email },
      text: currentValues.text ?? null,
      template: currentValues.template ?? null,
      // A template's header file goes with it.
      mediaSender: createChannelMediaSender(c.env)
    });
    return c.json(sent);
  } catch (error) {
    // Nothing went out: the chat is whose it was, unless something else
    // happened to it since this claim (another reply of theirs went out).
    await dbInstance
      .update(conversation)
      .set(previous)
      .where(
        and(
          where,
          eq(conversation.assignedUserId, user.id),
          eq(conversation.assignedAt, claimedAt)
        )
      )
      .catch(() => undefined);
    if (error instanceof db.channels.ChannelSendError) {
      return c.json({ error: error.message }, error.status);
    }
    throw error;
  }
};

// The owner stops a customer's promotions (they asked another way), or
// gives them back. Broadcasts and Marketing templates follow it.
const setParticipantMarketing = async (c: Context<AppEnv>) => {
  const dbInstance = db.create(c);
  const channelRow = await loadProjectChannel(
    dbInstance,
    c.req.param('projectId') || '',
    c.req.param('channelId') || ''
  );
  if (!channelRow) return c.json({ error: 'Channel not found' }, 404);
  const body = (await c.req.json().catch(() => ({}))) as {
    optedOut?: unknown;
  };
  if (typeof body.optedOut !== 'boolean') {
    return c.json({ error: '"optedOut" is true or false.' }, 400);
  }
  const [row] = await dbInstance
    .update(db.schema.channelParticipant)
    .set({ marketingOptOutAt: body.optedOut ? new Date() : null })
    .where(
      and(
        eq(db.schema.channelParticipant.id, c.req.param('participantId') || ''),
        eq(db.schema.channelParticipant.channelId, channelRow.id)
      )
    )
    .returning({
      id: db.schema.channelParticipant.id,
      marketingOptOutAt: db.schema.channelParticipant.marketingOptOutAt
    });
  if (!row) return c.json({ error: 'Participant not found' }, 404);
  return c.json(row);
};

// Forget everything the bot remembers about one customer.
const clearParticipantMemory = async (c: Context<AppEnv>) => {
  const dbInstance = db.create(c);
  const channelRow = await loadProjectChannel(
    dbInstance,
    c.req.param('projectId') || '',
    c.req.param('channelId') || ''
  );
  if (!channelRow) return c.json({ error: 'Channel not found' }, 404);
  const participantId = c.req.param('participantId') || '';
  const updated = await dbInstance.transaction(async tx => {
    const [row] = await tx
      .update(db.schema.channelParticipant)
      .set({ memory: null })
      .where(
        and(
          eq(db.schema.channelParticipant.id, participantId),
          eq(db.schema.channelParticipant.channelId, channelRow.id)
        )
      )
      .returning({ id: db.schema.channelParticipant.id });
    if (!row) return null;
    await dropPendingMemorySaves(tx, channelRow.id, row.id);
    await redactMemoryConfirmations(tx, row.id);
    await redactMemoryUsage(tx, row.id);
    return row;
  });
  if (!updated) return c.json({ error: 'Participant not found' }, 404);
  return c.json({ id: updated.id, memory: null });
};

// A save the bot held for the customer's yes would put back what "Forget" just
// cleared, so it is taken out of the customer's open question. Other calls in
// that question stay; a question left with none is closed.
const dropPendingMemorySaves = async (
  tx: DbExecutor,
  channelId: string,
  participantId: string
): Promise<void> => {
  const column = db.schema.channelConversation.pendingToolConfirmation;
  const conversations = await tx
    .select({ id: db.schema.channelConversation.id, pending: column })
    .from(db.schema.channelConversation)
    .where(
      and(
        eq(db.schema.channelConversation.channelId, channelId),
        sql`${column}::jsonb ? ${participantId}`
      )
    )
    .for('update');
  for (const conversation of conversations) {
    const open = { ...(conversation.pending as PendingToolConfirmations) };
    const question = open[participantId];
    if (!question || !Array.isArray(question.calls)) continue;
    const calls = question.calls.filter(
      call => call.name !== utils.PARTICIPANT_MEMORY_TOOL_NAME
    );
    if (calls.length === question.calls.length) continue;
    if (calls.length > 0) {
      open[participantId] = { ...question, calls };
    } else {
      delete open[participantId];
    }
    await tx
      .update(db.schema.channelConversation)
      .set({ pendingToolConfirmation: open })
      .where(eq(db.schema.channelConversation.id, conversation.id));
  }
};

// The bot's replies record each save it asked the customer to confirm, with
// what it would save. After a "Forget" they keep which facts were asked about,
// not their values. The conversation itself — what the customer wrote — is
// the owner's history and stays as it is.
const redactMemoryConfirmations = async (
  tx: DbExecutor,
  participantId: string
): Promise<void> => {
  const column = db.schema.channelMessage.metadata;
  const rows = await tx
    .select({ id: db.schema.channelMessage.id, metadata: column })
    .from(db.schema.channelMessage)
    .where(
      and(
        eq(db.schema.channelMessage.participantId, participantId),
        eq(
          db.schema.channelMessage.role,
          utils.constants.ROLE_MESSAGE_ASSISTANT
        ),
        sql`(${column}::jsonb -> 'toolConfirmation')::text like ${`%${utils.PARTICIPANT_MEMORY_TOOL_NAME}%`}`
      )
    );
  for (const row of rows) {
    const metadata = row.metadata as Record<string, unknown>;
    const redacted = utils.redactParticipantMemoryConfirmation(
      metadata.toolConfirmation
    );
    if (!redacted) continue;
    await tx
      .update(db.schema.channelMessage)
      .set({
        metadata: sql`jsonb_set(${column}::jsonb, '{toolConfirmation}', ${JSON.stringify(redacted)}::jsonb)::json`
      })
      .where(eq(db.schema.channelMessage.id, row.id));
  }
};

// Saves logged before their arguments were redacted at the source still hold
// the values; this customer's are redacted with the rest of the "Forget".
const redactMemoryUsage = async (
  tx: DbExecutor,
  participantId: string
): Promise<void> => {
  const usage = db.schema.channelMessageUsage;
  const rows = await tx
    .select({ id: usage.id, input: usage.input })
    .from(usage)
    .innerJoin(
      db.schema.channelMessage,
      eq(db.schema.channelMessage.id, usage.messageId)
    )
    .where(
      and(
        eq(db.schema.channelMessage.participantId, participantId),
        eq(usage.toolName, utils.PARTICIPANT_MEMORY_TOOL_NAME)
      )
    );
  for (const row of rows) {
    const redacted = utils.redactParticipantMemoryArgs(row.input);
    if (JSON.stringify(redacted) === JSON.stringify(row.input)) continue;
    await tx.update(usage).set({ input: redacted }).where(eq(usage.id, row.id));
  }
};

const webhook = async (c: Context<AppEnv>) => {
  const platform = c.req.param('platform');
  if (platform === utils.constants.CHANNEL_PLATFORM_TELEGRAM) {
    return handleTelegramWebhook(c);
  }
  if (platform === utils.constants.CHANNEL_PLATFORM_SLACK) {
    return handleSlackWebhook(c);
  }
  if (platform === utils.constants.CHANNEL_PLATFORM_DISCORD) {
    return handleDiscordInteraction(c);
  }
  if (platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP) {
    return handleWhatsappWebhook(c);
  }
  return c.json({ error: `Unsupported platform: ${platform}` }, 400);
};

// GET on the same Request URL. Only WhatsApp uses it — Meta performs a
// hub.challenge handshake when the tenant saves the Callback URL in their app
// dashboard. The other platforms verify their URL over POST, so a GET there is
// just unsupported.
const webhookVerify = async (c: Context<AppEnv>) => {
  const platform = c.req.param('platform');
  if (platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP) {
    return handleWhatsappVerification(c);
  }
  return c.json({ error: `Unsupported platform: ${platform}` }, 400);
};

// Internal: the DiscordGatewayDO posts Gateway messages here (via the API
// service binding) to run a turn in normal request context. Guarded by the
// internal secret inside the handler.
const discordIngest = async (c: Context<AppEnv>) => handleDiscordIngest(c);

// Internal: the MessageBufferDO posts a settled burst here (via the API service
// binding) so the turn runs in normal request context, where the platform
// handlers can reach the DB, the container binding, and the chat APIs. Guarded
// by the internal secret — never exposed to a chat platform or the public.
const debouncedIngest = async (c: Context<AppEnv>) => {
  const provided = c.req.header(utils.constants.MCP_INTERNAL_HEADER);
  const expected = utils.getEnv(c, 'MCP_INTERNAL_SECRET');
  if (!expected || !provided || !utils.timingSafeEqual(provided, expected)) {
    return c.json({ ok: false, error: 'unauthorized' }, 401);
  }

  const channelId = c.req.param('channelId');
  if (!channelId) return c.json({ ok: false }, 400);

  const body = (await c.req.json().catch(() => null)) as {
    envelope?: ChannelBufferEnvelope;
    messages?: BufferedChannelMessage[];
    batchId?: unknown;
  } | null;

  const envelope = body?.envelope;
  const messages = (body?.messages || []).filter(
    message => typeof message?.text === 'string'
  );
  if (!envelope || messages.length === 0) return c.json({ ok: true });
  // The DO derives its own name from the channel, so a mismatch means a
  // malformed payload rather than a routing quirk — refuse to act on it.
  if (envelope.channelId !== channelId) {
    return c.json({ ok: false, error: 'channel mismatch' }, 400);
  }

  const dbInstance = db.create(c);
  const [channelRow] = await dbInstance
    .select()
    .from(db.schema.channel)
    .where(eq(db.schema.channel.id, channelId))
    .limit(1);

  if (!channelRow) return c.json({ ok: false }, 404);
  // A channel disabled while the burst was buffered drops it — matching what
  // the webhook would have done had the messages arrived a moment later.
  if (channelRow.status !== utils.constants.STATUS_ACTIVE) {
    return c.json({ ok: true, skipped: 'disabled' });
  }
  if (channelRow.platform !== envelope.platform) {
    return c.json({ ok: false, error: 'Wrong platform' }, 400);
  }

  const runBatch = {
    [utils.constants.CHANNEL_PLATFORM_TELEGRAM]: handleTelegramDebouncedBatch,
    [utils.constants.CHANNEL_PLATFORM_SLACK]: handleSlackDebouncedBatch,
    [utils.constants.CHANNEL_PLATFORM_WHATSAPP]: handleWhatsappDebouncedBatch,
    [utils.constants.CHANNEL_PLATFORM_DISCORD]: handleDiscordDebouncedBatch,
    [utils.constants.CHANNEL_PLATFORM_INSTAGRAM]: handleInstagramDebouncedBatch,
    [utils.constants.CHANNEL_PLATFORM_MESSENGER]: handleMessengerDebouncedBatch
  }[channelRow.platform];

  if (!runBatch) {
    return c.json(
      { ok: false, error: `Unsupported platform: ${channelRow.platform}` },
      400
    );
  }

  const batchId =
    typeof body?.batchId === 'string' && body.batchId ? body.batchId : null;
  if (batchId) {
    const claim = await claimBufferedBatch(
      dbInstance,
      channelRow.id,
      envelope.externalConversationId,
      batchId,
      channelRow.platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP
        ? utils.whatsappIdVariants(envelope.externalConversationId).slice(1)
        : []
    );
    if (claim.status === 'answered') {
      return c.json({ ok: true, skipped: 'answered' });
    }
    c.set('bufferBatchId', batchId);
    c.set('bufferBatchTranscripts', claim.transcripts);
  }

  // Run the turn inside this request and answer the buffer when it is done.
  // Acking first and running it in waitUntil looked cheaper, but waitUntil
  // work is cancelled about 30 seconds after the response — and a model loop
  // with a long answer takes that long, so the turn was killed mid-flight with
  // no reply sent and nothing logged. The buffer's alarm is a patient caller
  // (it may wait up to 15 minutes), and a request has no wall-clock limit while
  // its caller is still waiting; the turn itself is almost all I/O.
  //
  // Failures past this point are the turn's own to report: it replies with an
  // error reference and we still answer ok, so the buffer never retries a turn
  // that already ran — a retry would answer twice.
  await runBatch(c, channelRow, envelope, messages).catch(err =>
    dbUtils.handleError(c, err, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: {
        source: 'channel-debounced-ingest',
        platform: channelRow.platform,
        channelId: channelRow.id,
        conversation: envelope.externalConversationId,
        messageCount: messages.length
      }
    })
  );

  return c.json({ ok: true });
};

export const ChannelController = {
  list,
  create,
  update,
  remove,
  replaceToken,
  listConversations,
  listMessages,
  getMessageFile,
  clearParticipantMemory,
  setParticipantMarketing,
  setConversationHandler,
  replyToConversation,
  webhook,
  webhookVerify,
  discordIngest,
  debouncedIngest
};
