---
title: Channels
description: Deliver your assistant to real people on the apps they already use (WhatsApp, Instagram, Messenger, Telegram, Slack, and Discord), tune how it answers, and watch every conversation.
order: 5
updated: 2027-01-02
---

**Channels** are how you put your assistant in front of other people. Everything
you've built ([prompts](/docs/prompts/), [resources](/docs/resources/),
[tools](/docs/tools/) and [data](/docs/data/)) comes along automatically; you
just choose where people reach it. Connect a **messaging app** so clients and
teammates chat with your AI where they already are, or connect any
[MCP client](/docs/mcp/) for a power-user workflow.

## Why use channels

- **Meet people where they are.** No new app to install: your assistant lives in
  WhatsApp, Instagram, Messenger, Telegram, Slack, or Discord.
- **One assistant, delivered everywhere.** Every channel serves the same prompts,
  resources, tools and bot instructions, so answers stay consistent across apps.
- **Bring your own model.** Each channel can run on the system default or a
  language model you configure in [Settings](/docs/settings/).
- **Stay in control of cost.** Wait for people to finish typing before
  answering, and cap how many replies one customer gets a day.
- **Watch it work.** Every conversation is kept in the dashboard, with what the
  bot looked up and did for each answer.

## What's available

Ganju supports six messaging platforms. Each has its own page with step-by-step
instructions:

| Platform | What you need | Where it answers |
| --- | --- | --- |
| **[Telegram](/docs/channels/telegram/)** | A bot token from @BotFather | Private chats; in groups when mentioned or replied to |
| **[WhatsApp](/docs/channels/whatsapp/)** | Your number on the WhatsApp Business app, or a Meta app with the Cloud API | One-to-one chats with your number |
| **[Instagram](/docs/channels/instagram/)** | A Professional account in a Meta business portfolio; you sign in, with no tokens | Direct messages; can also message people who comment on your posts |
| **[Messenger](/docs/channels/messenger/)** | A Facebook Page you can manage messages for; you sign in, with no tokens | Private chats with your Page |
| **[Slack](/docs/channels/slack/)** | A Slack app: bot token and signing secret | Direct messages; in channels when @mentioned |
| **[Discord](/docs/channels/discord/)** | A Discord application: bot token, application ID and public key | Direct messages; in servers when @mentioned |

## Connect a channel

Open **Channels** in the project's sidebar and select **Add channel**. The
**Connect channel** panel asks for:

1. **Platform**: Telegram, Slack, WhatsApp, Discord, Instagram or
   Messenger.
2. **Language model**: leave **System default**, or pick one of your
   organization's models (see [below](#choose-the-language-model)).
3. The platform's credentials, or on Instagram and Messenger a button to sign in.
   The panel shows what each field is and, for
   Slack, Discord and WhatsApp, the scopes, intents or webhook fields the app
   needs.

![The Connect channel panel: Telegram, Slack, WhatsApp, Discord, Instagram and Messenger, the Language model and the Bot token field](/images/channels-connect-panel.webp)

Select **Connect**. Ganju checks the credentials with the platform before saving
them (a wrong token is refused right away) and stores them encrypted. Then:

- **Telegram** is ready at once: Ganju registers the webhook and the command menu
  for you.
- **WhatsApp** is ready at once too when you use **Connect with Meta**.
- **Instagram** and **Messenger** are ready once you sign in and choose the
  account or Page.
- **Slack**, **Discord** and **WhatsApp with a token** need one more step: the channel's
  **Overview** shows a URL to paste back into that platform (the **Request URL**,
  **Interactions Endpoint URL** or **Callback URL**) with a copy button. Each
  platform page covers the exact steps.

A bot, Slack app, Discord application, WhatsApp number, Instagram account or
Facebook Page can be connected to only one channel at a time.

## The Channels page

Each connected channel is a card with its bot name, the platform's icon, its
status (**Active** or **Disabled**) and a running count of conversations and
messages. Select a card to open it. The panel has an **Overview** and a
**Conversations** tab, and for WhatsApp a **Message templates** tab.

![The Channels page with Telegram, Slack, Discord and WhatsApp channels, Bot instructions and Add channel](/images/channels-page.webp)

## Channel settings

The **Overview** tab holds everything about one channel:

- **Status**: **Receiving messages** on, or **Paused**. While paused, the
  platform still sends messages to Ganju, but they're dropped until you turn it
  back on.
- **Language model**: change the model this channel uses.
- **Reply timing**: people often send one thought across several messages.
  Waiting for a pause lets the bot answer them all in one reply. Choose **Answer
  every message**, or wait **2**, **5** (recommended, the default), **10** or
  **30 seconds**. The bot never waits more than a minute from the first message,
  and a slash command is always answered right away.
- **Replies per customer**: how many replies one customer gets in 24 hours:
  **20**, **50** (recommended, the default), **100**, **200** or **No limit**.
  Past it, the customer is told once, and the bot stays quiet until the day frees
  up, so spam and all-day chats stop costing you messages and model time.
- **Customer memory**: turn on **Remember customers** and the bot keeps what
  each customer tells it about themselves (name, address, allergies, important
  dates) and uses it next time ("same address as always?"). It's off by default,
  works in private chats only, and customers can ask the bot to forget. You can
  clear it from a conversation.
- **When a person steps in**: turn on **Let the bot hand chats to a person**
  so the bot can give a private chat to your team (see below), and choose how
  long the bot stays quiet in a chat a person on your team took: **2**,
  **6**, **12** (recommended, the default), **24** or **48 hours** without a
  word from the team. On WhatsApp, **Alert on WhatsApp** also tells your own
  phone. See [Let a person take a chat](#let-a-person-take-a-chat).
- **Your team** (WhatsApp): the personal numbers of people who work with you.
  When they write to the business number, the bot treats them as staff, not
  customers: it helps them look up or update customers and cases, the
  per-customer daily limit doesn't apply, and your
  [functions](/docs/data/functions/) get them as `ctx.teamMember` and see
  every customer's rows. The **Alert on WhatsApp** numbers count as team too, while handoff is on.
- **Activity**: the channel's conversation and message counts.
- **Danger zone**: **Remove channel** disconnects it and deletes its
  conversation history. This can't be undone.

![A Telegram channel's Overview: the bot, Receiving messages, Language model, Reply timing and Replies per customer](/images/channel-overview.webp)

## Choose the language model

Every channel runs on a language model. By default that's the **System
default**, run by Ganju. On **Pro** and **Enterprise** you can bring your own:
your own provider and API key, added once in [Settings](/docs/settings/) and
picked per channel, when you connect it or later from its Overview. Until you
add one, the dropdown only offers the system default.

## Tell your bot how to answer

**Bot instructions**, a button at the top of the Channels page, say how your bot
answers on every channel of the project and in the assistant's
[Try it as a customer](/docs/assistant/#try-it-as-a-customer) panel: its
language, length and tone, or what it should always or never say. Write them as
short rules, one per line, and select **Save**:

```
Answer in two sentences at most.
Always answer in Spanish.
Call customers by their first name.
```

![The Bot instructions dialog with example instructions and the 2,000-character counter](/images/channels-bot-instructions.webp)

- They take up to **2,000 characters** (the counter under the box shows how many
  you've used) and work on any model, including the system default.
- On a model with its own system prompt, they're added after it.
- Ganju's own rules come first, so the instructions can't turn off, for example,
  the question the bot asks before a sensitive action.
- Keep facts like prices and hours in [Resources](/docs/resources/) instead.

The project [assistant](/docs/assistant/) can also write them for you ("answer
more briefly", "always offer delivery"): it proposes the new text and you approve
it. The dialog reads them again every time you open it, so you always see the
latest version.

## What people can do in a chat

- **Just write.** The bot answers from your resources, uses your tools and
  data, and can send stored files as attachments. In group chats and channels it
  answers only when it's mentioned (or, on Telegram, replied to); in private
  chats it answers everything.
- **Run a prompt.** Each [prompt](/docs/prompts/) is a slash command; the text
  after it fills the prompt's first variable.
- **Send a voice note.** The bot transcribes it and answers as if it were typed.
  Notes longer than five minutes get a reply saying so instead.
- **Send a photo or a document**, on a channel where you turned on **Read
  photos and documents** (in the channel's **Overview**, one channel at a
  time). The bot reads photos, PDFs (up to 30
  pages) and text files of up to 10 MB, and answers from what they show or say,
  together with anything written with them. Other files are kept for you but not
  read, and the bot asks for a photo, a PDF or a message instead. It's off on
  every channel until you turn it on.
- **Confirm sensitive actions.** With
  [Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions)
  on (it's off by default), the bot asks before a sensitive action, with
  **Yes / No** buttons where the app has them, and only the person asked can
  answer. Even with it off, the bot asks if the chat has read outside content,
  such as a web page or a file.
- **Link their account.** `/link` is reserved: it gives the person a code to
  connect their chat account to their Ganju account. For safety it works only
  in a private chat (on Slack and Discord the reply is visible only to them), and
  isn't available on Instagram or Messenger.

With [citations](/docs/resources/#cite-your-sources) on, answers list the
resources they used.

## Watch the conversations

Open a channel's **Conversations** tab to see every chat, each with its title
(the person's name for a private chat, the group or channel name otherwise), a
**Private**, **Group** or **Channel** tag, how many messages it has and when the
last one arrived.
Select one to read the thread:

- every message, with who sent it and when;
- under each answer, the tokens and time it took, and each **Tool**,
  **Resource** or **Prompt** the bot used; select one to see its input, output
  or error, with a link to open it in Tools, Resources or Prompts;
- the files the bot sent as attachments, and the **Sources** it cited (with the
  page number for PDFs);
- tags like **Voice note** or **Daily limit reached**;
- each photo or document a customer sent, with a short summary of what it is
  about, or why the bot didn't read it; select it to open the file;
- with customer memory on, what the bot **remembers about this customer**, with
  a **Forget** button;
- **Pause the bot here**, or **Give back to the bot** while a person has the
  chat. Chats a person has carry a **Person** tag in the list.

![A conversation thread in the dashboard: the user's /start command and the assistant's answer listing the project's resources, tools and prompts](/images/channel-messages.webp)

For numbers across all channels (conversations, messages, tools), see
[Analytics](/docs/analytics/).

### Know where each customer came from

A private chat remembers how the customer first reached you, and the
conversation shows it as a tag:

- **A click-to-WhatsApp ad or post**: Meta says so on the customer's first
  message, with the ad's id and headline.
- **A code in a prefilled message**, on any channel: put a code in square
  brackets in the text of a link, and give each button or ad its own. For
  WhatsApp: `https://wa.me/573001234567?text=Hola%2C%20quiero%20una%20cotizaci%C3%B3n%20%5BWEB-1%5D`
  opens a chat with "Hola, quiero una cotización [WEB-1]" ready to send. Use
  letters, digits, `-` and `_`, up to 32 characters.

Only the first source is kept. The bot knows it without asking, and your
[functions](/docs/data/functions/) read it in `ctx.customer.origin`, so a
function that saves the customer's record can store where they came from.

### Answer a customer yourself

At the bottom of a private conversation, write your message and select
**Send** (or press Ctrl/⌘ + Enter). It goes out from the bot's account or
number as your business, shows in the thread as **Team** with your name, and
the bot stops answering that chat while you're on it (see below). On
WhatsApp, when the customer last wrote more than 24 hours ago, Meta only
allows an approved [message template](/docs/channels/whatsapp/): pick it and
fill in its variables instead. Group chats can't be answered from Ganju yet.

### Let a person take a chat

Select **Take this chat** in a conversation and the bot stops answering that
chat; you're the one answering it. It keeps every message the customer sends, so the thread stays
whole, but replies to none of them. A voice note is still put into words, so
you can read it in the conversation (up to 20 a day per customer, while your
plan has messages left; a longer one shows as a voice note without text). With
**Read photos and documents** on, photos and documents are read the same way,
so you see what each one is about (also up to 20 a day per customer). Any messages it was waiting to answer are
dropped too. The bot takes the chat back when you select **Give back to the
bot**, or by itself after the hours set in **When a person steps in** pass
with no word from the team.

When several people answer, the conversation says who has each chat. **Pass
to…** hands it to someone else on the project. While someone has a chat,
the others see "Laura is answering this chat" and can't reply until they
select **Take it over**, so the customer never gets two answers. The list
shows each chat's state (**Needs a person**, **With you**, **With Laura**),
filters to the chats that are unread, need a person or are yours, and updates
by itself every few seconds while it's open. A dot marks a chat where the
customer wrote since you last opened it; each person on the team has their
own. **Search chats** finds any chat of the channel, not only the recent ones
on screen, by the customer's name, their number, or something said in it.

With **Let the bot hand chats to a person** on, the bot does this itself in
private chats: when a customer asks for a person, or your
[bot instructions](#tell-your-bot-how-to-answer) say someone handles
something (a price, a quote, a complaint). It tells the customer someone will
continue, stops answering that chat, and emails your organization's admins
what the customer wants, with a link to the conversation. The conversation
shows the bot's summary above the thread. Say in the bot instructions when to
hand off, for example: "For prices, collect the address and the vehicle, then
hand the chat to a person."

On WhatsApp you can also be told on your own phone: under **Alert on
WhatsApp**, add up to five personal numbers with their country code. Each
gets a message from the business number with the customer, the summary and
the link. WhatsApp only delivers it freely if that person wrote to the
business number in the last 24 hours; for any other time, select **Send the
alert template for review** once, and Meta reviews Ganju's alert template
(usually within minutes to a day). Until it's approved, those alerts go by
email only. Meta charges each template alert as a utility message.

## Connect any MCP client

Messaging apps aren't the only way in. Under the hood your project is a **Model
Context Protocol (MCP) server**, so any MCP-compatible client (**Claude**,
**ChatGPT** or **Cursor**) can connect to the very same assistant, with all your
prompts, resources and tools. Channels are for the people you serve; MCP clients
are for wiring your AI into your own tools and workflows. Both point at one
project. See [MCP clients](/docs/mcp/).

## From the CLI

The [`ganju` CLI](/docs/tools/cli/) lists your WhatsApp message templates and
their status with Meta:

```bash
ganju channel templates
ganju channel templates --json
```

Channels themselves are connected and configured in the dashboard.

## Plan limits

- **Pro** and **Enterprise**: unlimited channels, messages metered past what the
  plan includes, and your own models.
- **7-day trial**: everything in Pro, with up to 300 bot replies on Ganju's AI
  model. Replies on your own model aren't capped by this.
- **Without a plan**: one channel per project, and the bot doesn't answer. The
  owner and admins get an email about it, at most once a day.

See [Settings](/docs/settings/) for plans and usage.

## Troubleshooting

- **The bot never answers.** Check the channel is **Active** with **Receiving
  messages** on, then the platform-specific step: Slack's Request URL and bot
  events, Discord's Message Content intent, WhatsApp's Callback URL and
  `messages` field. On Slack, **Socket Mode** must be **off**. With it on, Slack
  sends events over its socket instead of to Ganju's Request URL.
- **It answers in DMs but not in a group.** Mention the bot (`@yourbot`). It
  ignores group chatter that isn't addressed to it. On Telegram, first
  [let it read the group](/docs/channels/telegram/#let-the-bot-read-a-group).
- **It answers late.** That's **Reply timing** waiting for a pause. Pick a shorter
  wait, or **Answer every message**.
- **A customer stopped getting answers.** They probably hit **Replies per
  customer**; the conversation shows **Daily limit reached**. Raise the limit or
  wait for the day to free up.
- **The channel shows "Not working".** The platform refused the bot's last
  messages for a reason only you can fix: a revoked or expired token, a missing
  permission, or a WhatsApp Business account that Meta blocked or a number
  that isn't registered. Open the channel: the box under **Status** says what
  happened, and for a token you paste the new one there (same bot or number, so
  the conversations stay). Your organization's admins also get one email when it
  starts. The channel shows as working again once a message goes out.
- **"…is already connected to project…".** That bot, app or number is
  connected to another project's channel. Remove that channel first, or use a
  different bot.
- **The bot stopped answering and a banner says there's no plan.** The
  organization's trial or plan ended. Start the trial, or Pro, under
  [Settings → Billing & plan](/docs/settings/#billing--plan).

Next: manage models, members, and billing in [Settings](/docs/settings/).
