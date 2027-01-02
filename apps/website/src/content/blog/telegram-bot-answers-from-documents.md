---
title: How to build a Telegram bot that answers from your documents
description: Create a Telegram bot with @BotFather, give it your PDFs, Word files, Google Drive folder or website, and let it answer with its sources. No code and no server.
date: 2026-12-23
author: Ganju
---

**Short answer:** create a bot with Telegram's **@BotFather** and copy its token.
In [Ganju](https://app.ganju.ai), create a project, add your documents, and paste
the token under **Channels → Add channel → Telegram**. The bot then searches your
documents to answer, and shows which file or page each answer came from. There
is no server to run, no webhook to set up and no code to write.

## What you need

- A Telegram account, to create the bot. Telegram doesn't charge for it.
- The documents the bot should know: PDF, Word, PowerPoint, Excel, CSV, Google
  Docs, Sheets and Slides, or the pages of a website.
- A Ganju account. Pro is $29 a month and starts with a 7-day free trial (a card
  is required, and nothing is charged if you cancel before it ends).

## 1. Create the bot with BotFather

1. In Telegram, search for **@BotFather**, the verified account with the blue
   checkmark.
2. Send it `/newbot`.
3. Choose a display name, such as "Acme Help".
4. Choose a username that ends in `bot`, such as `acme_help_bot`.
5. Copy the **token** BotFather sends you. It looks like `123456789:AA...`.

Treat the token like a password: anyone who has it controls your bot.

## 2. Add your documents

Sign in at [app.ganju.ai](https://app.ganju.ai) and create a project. Then open
**Knowledge → Resources** and add what the bot should know:

- **Upload files** in **My folder**. One file can be up to 500 MB.
- **Import from Google Drive or OneDrive**, single files or a whole folder. Turn
  on automatic sync, daily or weekly, and the bot follows the changes you make
  there.
- **Crawl a website**, such as your help center.
- **Paste text**, for short notes that aren't in any file.

Each document shows **Indexing** and then **Ready**. From that moment the bot can
search it. See [Resources](/docs/resources/) for every format.

**Scanned documents:** if you can't select the text in a PDF, it's a picture of a
page. Check it with a question in step 5, and if the bot can't find the answer,
upload a version with real text.

## 3. Connect the bot

Open **Channels → Add channel**, pick **Telegram**, paste the token into **Bot
token** and select **Connect**.

![The Connect channel panel with Telegram selected and a single Bot token field](/images/new-channel-telegram-1.webp)

Ganju checks the token with Telegram and registers the webhook for you. The
channel shows **Active** right away. A token works in one place at a time, so if
another service was using it, that service stops receiving messages.

## 4. Tell it how to answer

On the **Channels** page, open **Bot instructions** and write short rules, one per
line:

```
Answer in three sentences at most.
Always answer in the language of the question.
Answer only from our documents. If the answer isn't there, say so.
```

The last rule matters most. It tells the bot to admit what it doesn't know
instead of guessing.

## 5. Test it with real questions

Open your bot from the `t.me/` link BotFather gave you, and try three kinds of
question:

1. **One whose answer you know**, to check the bot finds the right document.
2. **One in different words from the document**, the way a person would ask it.
3. **One your documents don't answer.** The bot should say it doesn't know.

![A Telegram chat where the bot answers a question from a crawled website and cites the site as the source](/images/resource-chat.webp)

Each answer comes with buttons that open its sources, with the page number for
PDFs. For internal notes the bot should use but never show, turn off **Cite this
resource in replies** on that resource.

If an answer is wrong, open the channel's **Conversations** in Ganju. Under each
answer you can see what the bot looked up. The usual cause is an old copy of a
document that says something different: remove it and ask again.

## Use it in a group

Add the bot to a Telegram group and make it an **administrator**, with no special
permissions: Telegram doesn't pass mentions to a new bot otherwise. It then
answers there too, but only when someone
**mentions** it, **replies** to one of its messages or sends it a command. It
ignores the rest of the conversation. If you can't add it, check **Allow Groups**
in BotFather (`/mybots` → your bot → **Bot Settings**).

## What else it can do

- **Voice notes** are transcribed and answered like text.
- **Commands**: each [prompt](/docs/prompts/) you save in the project appears in
  the bot's **/** menu, such as `/summary`.
- **Files**: ask for "the price list" and the bot can send the file itself.
- **A person can step in**: open a private chat in Ganju and select **Take this
  chat** to answer it yourself.
- **Actions**: with [tools](/docs/tools/), the bot can also check a calendar, send
  an email or save data.

## Common questions

**Can anyone who finds the bot use it?** Yes. A Telegram bot is public to anyone
who knows its username, so add only documents those people may read. Turning off
citations hides the source, not the content.

**How do I stop one person from sending hundreds of messages?** Each channel has a
**Replies per customer** limit, 50 in 24 hours by default. You can change it in the
channel's **Overview**.

**Which AI model does it use?** Ganju's default model, with nothing to configure.
You can also add your own provider and API key in
[Settings](/docs/settings/#models-bring-your-own) and choose it for the channel.

**How much does it cost to run?** Pro includes 3,000 bot replies a month, up to
1,000 of them on Ganju's AI model. See [pricing](/pricing/) for what goes past
that. During the trial you get up to 300 replies on Ganju's model.

**Can the same bot answer on WhatsApp?** Yes. Add a WhatsApp channel to the same
project and it answers from the same documents. See
[how to build a WhatsApp AI bot that answers from your Google Drive](/blog/whatsapp-ai-bot-google-drive/).

The [Telegram guide](/docs/channels/telegram/) covers every option and what to do
when something fails.

[Start your 7-day free trial →](https://app.ganju.ai)
