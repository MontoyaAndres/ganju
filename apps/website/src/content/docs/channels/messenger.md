---
title: Messenger
description: "Answer your Facebook Page's Messenger chats: sign in with Facebook, pick the Page, and the bot replies in the chat."
order: 52.7
updated: 2026-12-17
---

On **Messenger**, the bot answers the messages people send your business's
**Facebook Page**. There are no tokens to copy: you sign in with Facebook, pick
the Page and Ganju does the rest.

## Before you start

- **A Facebook Page** for the business.
- **A role on it that can manage messages.** You must be an admin of the Page,
  or have a role on it that can manage messages.

## 1. Connect the Page

1. In your project, open **Channels → Add channel** and pick **Messenger**.
2. Choose a **Language model**, or leave **System default**.
3. Select **Connect with Facebook**. Facebook opens: sign in, pick the
   business's Page and allow Ganju to read and answer its messages.
4. If you manage several Pages, Ganju asks **Which Page answers on
   Messenger?** Pick the one the bot answers for.
5. You come back to Ganju with the channel **Active** and the Page's name on
   its card.

From then on the bot answers **everyone** who writes to the Page, so set up
your [bot instructions](/docs/channels/#tell-your-bot-how-to-answer) first. To
connect it without answering yet, switch the channel to **Paused** in its
**Overview** right after.

A Page can be connected to only one project at a time.

## 2. Try it

From **another** Facebook account, send the Page a message. The reply takes a
few seconds, because the bot waits for the customer to finish writing (see
**Reply timing** in [Channel settings](/docs/channels/#channel-settings)).

## What works on Messenger

- **Text**: answered from your resources, tools and data. Messenger shows no
  bold or headings, so answers arrive as plain text, and long ones are split
  into several messages.
- **Voice notes**: transcribed and answered like text.
- **Photos and documents**: read when **Read photos and documents** is on in
  the channel's **Overview**. Several photos sent together get one answer.
- **Stickers and links**: the bot knows the customer sent one, and takes a 👍
  as a like.
- **Files from the bot**: images, videos, audio and documents from your
  [resources](/docs/resources/).
- **Confirmations**: turn on
  [Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions)
  (off by default) and the bot asks before a sensitive action,
  and the customer answers yes or no in a message.
  Even with it off, the bot asks if the chat has read outside content, such as
  a web page or a file.

There's no command menu on Messenger: [prompts](/docs/prompts/) can't be run
with **/**, and `/link` isn't available.

## Answer a customer yourself

Reply from the conversation in Ganju, or from the Page's inbox in Facebook or
Meta Business Suite. Either way the bot goes quiet in that chat, and takes it
back when you select **Give back to the bot**, or by itself after the hours you
set. A text reply written in the Page's inbox shows in the Ganju thread as your
team's. A photo or voice note sent from there doesn't show, and doesn't make
the bot go quiet.

With **Let the bot hand chats to a person** on, your organization's admins get
an email when a customer needs someone. See
[Let a person take a chat](/docs/channels/#let-a-person-take-a-chat).

## The 24-hour window

Messenger only lets a Page write to someone within **24 hours of their last
message**. The bot always answers inside it, but your replies from Ganju,
messages from [functions](/docs/data/functions/) and
[broadcasts](/docs/channels/broadcasts/) can't go out later than that. Messenger
has no message templates, so the customer has to write again first.

## Disconnect Ganju

Pause or remove the channel in its **Overview**. Removing it deletes its
conversation history.

You can also remove Ganju from Facebook, under **Settings → Business
integrations**. The channel then shows a problem and the bot stops answering,
but its conversations stay. To bring it back, open the channel, select
**Connect with Facebook** and pick the same Page.

## Troubleshooting

- **The bot doesn't answer.** Check that the channel is **Active**. If the
  channel says messages aren't reaching Ganju, select **Connect with Facebook**
  in that notice.
- **It stopped answering one customer.** Someone on your team probably replied
  in that chat. Select **Give back to the bot** in the conversation.
- **The channel says Facebook no longer accepts Ganju's access.** The access
  was removed or expired, or your role on the Page changed. Select **Connect
  with Facebook** in that notice and pick the same Page; the conversations
  stay.
- **"Facebook didn't share this channel's Page."** When you connected again,
  the Page wasn't selected. Sign in again and select it.
- **"Facebook didn't share any Page you can answer messages for."** Select the
  Page when Facebook asks, and check your role on it.
- **Customers get two greetings.** Meta's **Instant reply** is on for the
  Page. Ganju ignores Meta's automatic replies, so the bot keeps answering,
  but the customer reads both. Turn it off in Meta Business Suite, under
  **Inbox → Automations**.
- **"That Page is already connected to another project."** Remove that channel
  first.
- **The bot doesn't say what's in a photo or document.** Turn on **Read photos
  and documents** in the channel's **Overview**.
