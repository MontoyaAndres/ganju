---
title: Instagram
description: "Answer your business's Instagram direct messages: sign in with your Professional account, allow access to messages, and the bot replies in the chat."
order: 52.5
updated: 2026-12-17
---

On **Instagram**, the bot answers the **direct messages** people send your
business. There are no tokens to copy and no Facebook Page is needed: you sign
in with Instagram or Facebook and Ganju does the rest.

## Before you start

- **A Professional account** (Business or Creator). A personal account can't be
  connected. Switching is free, in the Instagram app's settings.
- **A Meta business portfolio** that the account belongs to. Meta asks for it
  when you connect.
- **Access to messages turned on.** In the Instagram phone app, signed in as the
  business, go to **Settings → Messages and story replies → Message controls →
  Connected tools** and turn on **Allow access to messages**. Connected tools is
  at the bottom of that screen, and Instagram's website doesn't show it. Without
  this setting, no message reaches the bot.

## 1. Connect the account

1. In your project, open **Channels → Add channel** and pick **Instagram**.
2. Choose a **Language model**, or leave **System default**.
3. Select **Connect with Instagram**. Meta's window opens: sign in with the
   **business's** Instagram or with Facebook, pick your business portfolio and
   the Instagram account, and allow Ganju to read and answer its messages. If
   your business shared several accounts, Ganju asks which one the bot answers.
4. You come back to Ganju with the channel **Active** and your `@username` on
   its card.

From then on the bot answers **everyone** who writes to the account, so set up
your [bot instructions](/docs/channels/#tell-your-bot-how-to-answer) first. To
connect it without answering yet, switch the channel to **Paused** in its
**Overview** right after.

An Instagram account can be connected to only one project at a time.

## 2. Try it

From **another** Instagram account, send the business a message. The reply takes
a few seconds, because the bot waits for the customer to finish writing (see
**Reply timing** in [Channel settings](/docs/channels/#channel-settings)).

## What works on Instagram

- **Text**: answered from your resources, tools and data. Instagram shows no
  bold or headings, so answers arrive as plain text, and long ones are split
  into several messages.
- **Voice notes**: transcribed and answered like text.
- **Photos**: read when **Read photos and documents** is on in the channel's
  **Overview**. Documents aren't read on Instagram.
- **Story replies and mentions, shared posts and reels**: the bot knows the
  customer sent one, but doesn't see what's in it.
- **Files from the bot**: JPG and PNG images, videos, audio and PDFs from your
  [resources](/docs/resources/).
- **Confirmations**: turn on
  [Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions)
  (off by default) and the bot asks before a sensitive action,
  and the customer answers yes or no in a message.
  Even with it off, the bot asks if the chat has read outside content, such as
  a web page or a file.

There's no command menu on Instagram: [prompts](/docs/prompts/) can't be run
with **/**, and `/link` isn't available.

## Message people who comment

When someone comments on one of your posts, Ganju can send them a private
message. If they answer it, the bot carries on the chat like any other.

1. Open the channel's **Overview** and find **Comments on your posts**.
2. Turn on **Send a private message to people who comment**.
3. Under **Which comments**, choose **Only comments with a keyword** or
   **Every comment**. Keywords are separated by commas, like `MENU, PRICE`.
   They match whole words, and capital letters and accents don't matter:
   `menu` matches "¿Me pasas el MENÚ?" but not "menudo".
4. Write the **Private message**, in one Instagram message. **End it with a
   question**: Instagram lets the bot write again only once the person
   answers.
5. Optionally, add a **Public reply**, posted under the comment after the
   private message goes out, like "We sent you a message!".
6. Pick a **Daily limit** (500 messages in 24 hours is recommended) and select
   **Turn on**.

Each person gets one message per post, and comments past the daily limit get
none, even later. Comments from your own account are skipped. The section shows
how many messages went out in the last 24 hours, how many the limit left out,
and why any failed.

The conversation shows in Ganju with the comment it came from. To change what
the bot says once they answer, edit your
[bot instructions](/docs/channels/#tell-your-bot-how-to-answer) or ask the
[Assistant](/docs/assistant/).

## Answer a customer yourself

Reply from the conversation in Ganju or directly in the Instagram app. Either
way the bot goes quiet in that chat, and takes it back when you select **Give
back to the bot**, or by itself after the hours you set. A text reply written
in the Instagram app shows in the Ganju thread as your team's. A photo or voice
note sent from the app doesn't show there, and doesn't make the bot go quiet.

With **Let the bot hand chats to a person** on, your organization's admins get
an email when a customer needs someone. See
[Let a person take a chat](/docs/channels/#let-a-person-take-a-chat).

## The 24-hour window

Instagram only lets a business write to someone within **24 hours of their last
message**. The bot always answers inside it, but your replies from Ganju,
messages from [functions](/docs/data/functions/) and
[broadcasts](/docs/channels/broadcasts/) can't go out later than that. Instagram
has no message templates, so the customer has to write again first.

## Disconnect Ganju

Pause or remove the channel in its **Overview**. Removing it deletes its
conversation history.

You can also remove Ganju from your business portfolio, in Meta Business
Suite's settings. The channel then shows a problem and the bot stops answering, but
its conversations stay. To bring it back, open the channel and select **Connect
with Instagram**.

## Troubleshooting

- **The bot doesn't answer.** Check that **Allow access to messages** is on in
  the Instagram app and that the channel is **Active**.
- **It stopped answering one customer.** Someone on your team probably replied
  in that chat. Select **Give back to the bot** in the conversation.
- **The channel says Instagram no longer accepts Ganju's access.** The access
  was removed or expired. Select **Connect with Instagram** in that notice and
  select the same account; the conversations stay.
- **"That Instagram account is already connected to another project."** Remove
  that channel first.
- **The bot doesn't say what's in a photo.** Turn on **Read photos and
  documents** in the channel's **Overview**.
