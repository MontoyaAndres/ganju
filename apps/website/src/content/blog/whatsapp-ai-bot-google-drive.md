---
title: How to build a WhatsApp AI bot that answers from your Google Drive
description: Connect a WhatsApp number to an AI bot that reads your Google Drive files, keeps them in sync, cites its sources and lets a person take over any chat. No code.
date: 2026-12-17
updated: 2026-12-23
author: Ganju
---

**Short answer:** create a project in [Ganju](https://app.ganju.ai), import the
Google Drive folder that holds your menus, price lists or FAQs, then connect your
WhatsApp Business number as a channel. The bot answers customers from those files,
keeps them in sync when you edit them in Drive, lists the file it used, and lets
you step into any conversation. No code is needed. If you use the WhatsApp
Business app, you connect it by scanning a QR code and keep using it.

## What you need

- A Ganju account. Pro is $29 a month and starts with a 7-day free trial.
- A Google account with the files the bot should know: PDFs, Word, Excel,
  PowerPoint, or Google Docs, Sheets and Slides.
- A phone number for WhatsApp. It can be the one your customers already write
  to: if it's on the WhatsApp Business app, it stays there. For any other number,
  you also need a Meta for Developers account.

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

In Ganju, go to **Channels → Add channel → WhatsApp**.

**If you use the WhatsApp Business app**, first update it and turn off its greeting
and away messages, so they don't pause the bot. Then:

1. Select **Connect with Meta**, log in and pick your business.
2. Choose the number you use on the app.
3. Scan the QR code with that phone.

![The WhatsApp panel in Ganju: Keep your WhatsApp Business app, its three steps, the Connect with Meta button and Connect with a token instead](/images/whatsapp-connect-meta.webp)

That's all. The bot answers on your number, and your team can keep answering from
the phone and WhatsApp Web.

**For any other number**, select **Connect with a token instead**. You create a Meta
app and a permanent token, paste them in Ganju, and point Meta's webhook at Ganju.
It takes longer, but you do it once. The
[WhatsApp guide](/docs/channels/whatsapp/#connect-with-a-token) walks through every
screen.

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
dashboard and Meta's window. Developers can add custom functions with the
[`ganju` CLI](/docs/tools/cli/), but it isn't required.

**Can I keep using my current WhatsApp number?** Yes. With **Connect with Meta**, a
number on the WhatsApp Business app stays on your phone, with its chats, while the
bot answers on it. [The WhatsApp guide](/docs/channels/whatsapp/#what-meta-changes-in-your-app)
lists the few things Meta changes in the app.

**What happens when I update a file in Google Drive?** With automatic sync on,
Ganju indexes the new version on the next daily or weekly sync. You can also
select **Sync now** at any time.

**Does it work on Telegram too?** Yes. Add a Telegram channel to the same
project and it answers from the same files. Telegram only needs a bot token from
@BotFather.

[Start your 7-day free trial →](https://app.ganju.ai)
