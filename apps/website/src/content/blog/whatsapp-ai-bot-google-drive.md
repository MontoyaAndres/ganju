---
title: How to build a WhatsApp AI bot that answers from your Google Drive
description: Connect a WhatsApp number to an AI bot that reads your Google Drive files, keeps them in sync, cites its sources and lets a person take over any chat. No code.
date: 2026-12-17
author: Ganju
---

**Short answer:** create a project in [Ganju](https://app.ganju.ai), import the
Google Drive folder that holds your menus, price lists or FAQs, then connect your
WhatsApp Business number as a channel. The bot answers customers from those files,
keeps them in sync when you edit them in Drive, lists the file it used, and lets
you step into any conversation. No code is needed. Most of the time goes into
Meta's WhatsApp setup, which you do once.

## What you need

- A Ganju account. Pro is $29 a month and starts with a 7-day free trial.
- A Google account with the files the bot should know: PDFs, Word, Excel,
  PowerPoint, or Google Docs, Sheets and Slides.
- A phone number for WhatsApp. It can be the one your customers already write
  to; [the WhatsApp guide](/docs/channels/whatsapp/#use-the-number-you-already-have)
  explains what changes when you move it.
- A Meta for Developers account, to create the app that holds the number.

## 1. Create a project

Sign in at [app.ganju.ai](https://app.ganju.ai) and create a project, for
example "Store support". Everything the bot knows and can do lives in that
project, and the same project can later answer on Telegram, Slack, Discord, or
inside Claude and ChatGPT.

## 2. Import your Google Drive files

Open **Resources**, choose **Add from Google Drive**, and connect your Google
account. Pick single files or a whole folder and select **Add selected**. Ganju
reads and indexes them, so the bot can search them when a customer asks.

- **Pick a folder, not just files.** New files you drop into that folder later
  are imported too.
- **Turn on automatic sync** (daily or weekly) so price changes you make in
  Drive reach the bot without touching Ganju. Removed files are removed from the
  bot as well.
- **Keep citations on** for public documents. On WhatsApp the bot adds a short
  **Sources** list with links, so customers can check the original. Turn them off
  for internal notes that the bot should use but never show.

See [Resources](/docs/resources/) for file types and sizes.

## 3. Tell the bot how to answer

On the **Channels** page, open **Bot instructions** and write a few short rules:

```
Answer in two sentences at most.
Always answer in the customer's language.
If you don't find the answer in our files, say so and offer to pass the chat to a person.
```

Keep facts such as prices and opening hours in your Drive files, not in the
instructions. That way there is one place to update them.

## 4. Connect WhatsApp

WhatsApp runs on Meta's WhatsApp Business Cloud API. The setup happens mostly
in the Meta dashboard:

1. Create a Meta app of type **Business** and add **WhatsApp**.
2. Create a **System user** and generate a **permanent** access token with the
   `whatsapp_business_messaging` and `whatsapp_business_management` permissions.
3. In Ganju, go to **Channels → Add channel → WhatsApp** and paste the token,
   your **Phone number ID**, a verify token you choose, and the app secret.
4. Copy the **Callback URL** Ganju shows, paste it into Meta under
   **WhatsApp → Configuration → Webhooks**, and subscribe to `messages`.
5. **Publish** your Meta app. Unpublished apps only receive Meta's test
   messages.

The [WhatsApp guide](/docs/channels/whatsapp/) walks through every screen.

## 5. Test it and watch the conversations

Write to your number from another phone and ask something that is only in your
files. Then open the channel's **Conversations** to see each chat, the answer the
bot gave, and the sources it used.

To let the bot pass chats to your team, as the sample instructions say, open the
channel's **Overview** and, under **When a person steps in**, turn on **Let the
bot hand chats to a person**. It's off until you do. The bot then stops answering
that chat and emails your organization's admins what the customer wants.

You can also step in yourself: select **Take this chat**. The bot stops
answering that chat and you reply from Ganju, on a computer or a phone's browser.
Select **Give back to the bot** when you're done.

## What else the bot can do

- **Voice notes** are transcribed and answered like text.
- **Photos and PDFs** that customers send can be read, if you turn on **Read
  photos and documents** for the channel.
- **Actions**: with [tools](/docs/tools/), the bot can check a calendar, book a
  meeting, send an email or save an order in the project's
  [database](/docs/data/). To make it ask the customer with
  Yes / No buttons before sensitive actions, turn on
  [Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions), which
  is off by default.

## Common questions

**Do I need to know how to code?** No. Every step above happens in the Ganju
dashboard and the Meta dashboard. Developers can add custom functions with the
[`ganju` CLI](/docs/tools/cli/), but it isn't required.

**Can I keep using my current WhatsApp number?** Yes. Moving it from the
WhatsApp Business app to the Cloud API deletes the chat history on that phone,
so export the chats you want to keep first, or connect a new number instead.

**What happens when I update a file in Google Drive?** With automatic sync on,
Ganju indexes the new version on the next daily or weekly sync. You can also
select **Sync now** at any time.

**Does it work on Telegram too?** Yes. Add a Telegram channel to the same
project and it answers from the same files. Telegram only needs a bot token from
@BotFather.

[Start your 7-day free trial →](https://app.ganju.ai)
