---
title: WhatsApp
description: "Connect your WhatsApp Business number with Connect with Meta and keep using the app on your phone, or use your own Meta app and a token. Then manage message templates."
order: 52
updated: 2026-12-23
---

There are two ways to connect **WhatsApp**:

| | Connect with Meta | Connect with a token |
| --- | --- | --- |
| **For** | A number on the **WhatsApp Business app** | Any other number, or a Meta app of your own |
| **Your phone app** | Keeps working on the same number | The number leaves the app |
| **What you do** | Sign in to Meta and scan a QR code | Create a Meta app, a permanent token and a webhook |

If you use the WhatsApp Business app today, choose the first one.

## Use the number you already have

With **Connect with Meta**, the bot answers on the number your customers already
write to, and your team keeps answering from the phone and WhatsApp Web.

Before you start:

- Update the WhatsApp Business app (Meta asks for version 2.24.17 or later). If
  you use regular WhatsApp, move the number to the Business app first.
- Turn off the app's **greeting and away messages**. The bot takes them for a
  person answering, and goes quiet in that chat.
- Have that phone with you.

Then:

1. In Ganju, open **Channels → Add channel** and pick **WhatsApp**.
2. Select **Connect with Meta**. Meta's window opens: log in and pick your
   business.
3. Choose the number you use on the WhatsApp Business app.
4. Scan the QR code with that phone. Meta asks whether to share your chats; it's
   optional, and the bot works either way.

![The WhatsApp panel in Ganju: Keep your WhatsApp Business app, its three steps, the Connect with Meta button and Connect with a token instead](/images/whatsapp-connect-meta.webp)

When the window closes, the channel is created and Ganju sets up the webhook
for you: you don't copy a token or paste the Callback URL the channel's
**Overview** shows. Write to your number from another phone to test it.

### When you answer from the phone

Your reply shows in the Ganju conversation, and the bot stops answering that
chat, as if you had selected **Take this chat**. It comes back after the hours set
in [When a person steps in](/docs/channels/#channel-settings) (12 by default)
pass with no word from your team, or when you select **Give back to the bot**.

### What Meta changes in your app

- **Linked devices** are signed out when you connect. Link WhatsApp Web again.
  WhatsApp for Windows isn't supported on a connected number.
- **Groups** stay on the phone. The bot doesn't see them.
- **Broadcast lists** become read-only. Use Ganju's
  [Broadcasts](/docs/channels/broadcasts/) instead.
- **Disappearing messages, view once and live location** are turned off in
  one-to-one chats.
- **Open the app from time to time.** Meta can disconnect the number when the
  phone has been inactive for about 14 days.
- **Cost**: messages you send from the app stay free. The bot's messages are
  billed by Meta (see [Cost](#5-message-templates) under message templates).

To disconnect, remove the channel in Ganju. The number keeps working in your app.

## Connect with a token

Use this for a number that isn't on the WhatsApp Business app, or when you have
your own Meta app. In the WhatsApp panel, select **Connect with a token instead**
to see its fields. The steps below create what they ask for: a Meta app, a
**permanent** access token and your **Phone number ID**. Then you paste Ganju's
**Callback URL** back into Meta. You do it once.

### Move a number off the WhatsApp app

A number connected with a token can't stay on the WhatsApp app. If yours is there
now, know this first:

- **The chat history on that phone is lost.** Freeing the number deletes the
  WhatsApp account in the app, with its chats and their backup. To keep them, use
  [Connect with Meta](#use-the-number-you-already-have), or connect a new number.
- You and your team answer from Ganju, on a computer or a phone's browser.
- Customers keep their own chats with you, and new messages arrive as usual.
- Meta charges nothing to move the number.

To move it:

1. **Export the chats you want to keep**: open each chat, then **More → Export
   chat**. You get a file to read later; it can't be imported back.
2. **Free the number**: in the app, go to **Settings → Account → Delete
   account**, and confirm with the number. The phone number stays yours. Keep a
   phone with that SIM at hand for the next step.
3. **Add it to your Meta app** (step 1 below): in **WhatsApp → Production setup →
   Add phone number**, enter the business name and **the same number**, and verify
   it with the code Meta sends by SMS or call. Meta then reviews the display name,
   usually within a day.

If Meta says the number is still in use, wait a few minutes after deleting the
account and try again.

## 1. Create a Meta app with WhatsApp

1. In the [Meta for Developers](https://developers.facebook.com/) dashboard, create
   an app (type **Business**) and add the **WhatsApp** product.
2. Note your **Phone number ID** (a numeric string, *not* the phone number
   itself) and your **WhatsApp Business Account ID**. For your real number,
   both are under **WhatsApp → Production setup → Register your WhatsApp phone
   number**, where Meta labels the account "Messaging Account ID". The **API
   Setup** (or **Try it**) page shows Meta's free test number and its own test
   account: use those IDs only to try things with the test number.

## 2. Generate a permanent access token

The temporary token on the API Setup page expires in 24 hours, so create a
permanent one instead:

1. Open **Business Settings → System users** and add a **System user**.
2. Assign your app to it and generate a token with the
   **`whatsapp_business_messaging`** and **`whatsapp_business_management`**
   permissions. The first lets the bot send and receive messages; the second
   lets Ganju manage your message templates.
3. Set it to **never expire** and copy it. This is your **Access token**.

## 3. Connect it in Ganju

In **Channels → Add channel**, pick **WhatsApp**, choose a **Language model**,
select **Connect with a token instead**, and fill in the fields:

![The token fields in the WhatsApp panel: Access token, Phone number ID, Verify token and App secret](/images/whatsapp-connect-token.webp)

- **Access token**: the permanent System User token from step 2.
- **Phone number ID**: from **WhatsApp → Production setup** (the ID, not the
  display number). API Setup shows only the test number's.
- **Verify token**: any value you choose; you'll enter the same string in Meta.
- **App secret**: from **App → Settings → Basic**, used to verify incoming
  webhooks.

Select **Connect**. Ganju checks that the token can act for that number, then
the channel's **Overview** shows **WhatsApp setup** with a **Callback URL** and a
copy button.

## 4. Point the Meta webhook at Ganju

1. In the Meta dashboard, go to **WhatsApp → Configuration → Webhooks**.
2. Paste Ganju's **Callback URL** and the **Verify token** you chose above, and
   verify.
3. Subscribe the webhook to the **`messages`** field, and to
   **`message_template_status_update`** and **`user_preferences`** if you'll
   use message templates.

Once verified, messages sent to your WhatsApp number reach your assistant.
For a real number, the Meta app must be **published**: an unpublished app
only gets the test webhooks Meta's dashboard sends.

Meta only forwards a number's messages once your app is **subscribed to its
WhatsApp Business account**. Ganju does that for you when you connect the
channel, and when you save a new token or account id in its **Message
templates** tab. If Meta's webhook **Test** button works but real messages never
arrive, the subscription is missing. That happens when Meta couldn't tell Ganju
which business account the token belongs to. Fill in the account's id in the
**Message templates** tab, or subscribe the app yourself with the same token:

```bash
curl -X POST "https://graph.facebook.com/v25.0/<WABA_ID>/subscribed_apps" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

## How the bot behaves in WhatsApp

- **One-to-one chats.** Every conversation is a private chat with your number;
  the bot answers every message.
- **Commands.** WhatsApp has no command menu: people type a
  [prompt's](/docs/prompts/) `/command` at the start of a message, followed by
  any text for its first variable.
- **Voice notes** are transcribed and answered like text.
- **Sources**: with [citations](/docs/resources/#cite-your-sources) on, a short
  **Sources** list of links follows the answer.
- **Files**: the bot can send stored resources as attachments, within Meta's
  sizes: documents up to 100 MB, images up to 5 MB, video and audio up to 16 MB.
- **Confirmations**: turn on
  [Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions)
  (off by default) and the bot asks before a sensitive action,
  with Yes / No reply buttons that only that customer can use.
  Even with it off, the bot asks if the chat has read outside content, such as
  a web page or a file.

Long answers are split into several messages.

## 5. Message templates

WhatsApp only lets a business write freely to a customer within **24 hours of
the customer's last message**. After that, only a **message template** Meta
approved reaches them. Your assistant never needs one, since it always answers
a message. Triggers and functions that message a customer later do, like "your
order is ready" the next morning.

Open the channel and the **Message templates** tab. There you can:

- **See your templates** with Meta's status: **Approved**, **In review**,
  **Rejected** (with Meta's reason), **Paused**, **Disabled** or **In appeal**,
  and when they were last synced. **Refresh** reads them from Meta again.
- **Create one** with **New template**: a **Name** (lowercase letters, digits
  and underscores, like `order_ready`), a **Language**, a **Category**
  (**Utility** or **Marketing**), an optional **Header** and **Footer** (up to 60
  characters each, no variables), the **Message** (up to 1,024 characters) and
  up to ten **Quick replies** (25 characters each). Variables are inserted with
  a label ("customer name", "order number") and become `{{1}}`, `{{2}}`, … (up to
  20); Meta asks for an example value for each. A **Preview** shows it as a
  WhatsApp message, and the rules Meta rejects most for are checked before it's
  sent: a variable at the very start or end, two variables side by side, too
  many variables for the text. Select **Send for review**.
- **A header with a file.** **Header type** picks **Image**, **Video** or
  **Document** instead of text, and a file from Knowledge: a JPEG or PNG image
  up to 5 MB, an MP4 video up to 16 MB or a PDF up to 100 MB. Meta reviews
  that file as the sample, and Ganju sends it with the template unless a
  trigger or function gives another file of the same kind.
- **Marketing templates get a "Stop promotions" quick reply** when you pick
  the category, so a customer can stop them with one tap. You can remove it.
- **Edit or delete** one. Meta reviews an edit again and limits how often an
  approved template can be edited; when it refuses, its message is shown as is.
  Deleting removes it in Meta too, triggers and functions that send it start
  failing, and Meta doesn't let you reuse the name for 30 days.

![A WhatsApp channel's Message templates tab with approved templates, Refresh and New template](/images/whatsapp-message-templates.webp)

**Templates need two things from Meta:**

- **The WhatsApp Business account.** Templates belong to the account, not to
  the number. Ganju asks Meta which one your token manages, so usually there's
  nothing to do; when Meta can't tell, the tab asks for the **WhatsApp Business
  account ID** (the app's **WhatsApp → Production setup → Register your
  WhatsApp phone number**, labelled "Messaging Account ID", or WhatsApp Manager
  → Account tools → Business account settings). Ganju checks it with Meta before
  saving it: an account that doesn't have the channel's number is refused, so
  you can't save the test number's account for a real number by mistake.
- **The `whatsapp_business_management` permission** on the token, besides
  `whatsapp_business_messaging`. A token made only to send messages lacks it;
  the tab says so and explains how to generate a new one in **Business
  Settings → System users**. Paste it in **New access token**: like the first
  one, it's stored encrypted and never shown again. The same box appears when
  the token expired or was revoked.

**Review and category.** Meta reviews each template in minutes to a day. It
may reject one, or move it from **Utility** to **Marketing** if it reads as
promotional. Keep Utility for updates the customer expects: "Your order
#{{1}} is ready for pickup". Without the `message_template_status_update`
webhook field, Ganju still checks templates in review every hour, and the
others once a day.

**Customers who stop promotions.** A customer who taps a template's "Stop
promotions" reply, or writes only **STOP** or **BAJA** after getting a
template or a broadcast in the last 30 days, gets one fixed confirmation, and
Marketing templates no longer go to them; **START** or **ALTA** takes them
back. Stopping marketing messages from WhatsApp's own menu
does the same (it needs the `user_preferences` webhook field). You can also
switch it in the conversation's panel. Their conversations with the bot go on
as before, and Utility templates (an order update) still reach them.

**Cost.** Meta bills template messages to your WhatsApp Business account at
its own rates, and Marketing costs more than Utility. Since October 2026 Meta
also charges normal messages (the bot's replies too) after each number's 1,000
free a month. Ganju doesn't charge for them. To send one message to many
customers, see [Broadcasts](/docs/channels/broadcasts/).

**What Ganju can send.** Ganju fills the variables of the message itself and
a header's file. A template made in WhatsApp Manager with an image, video or
document header is sent with the file a trigger or function gives (`media`).
One with a variable in the header, or a button that takes a value (a link
with a variable, a code), is listed as **Ganju can't send it**, and is left
out of triggers and `ctx.channels.templates()`. Static links, phone buttons
and quick replies are fine.

**When Ganju can't read your templates** (a token without
`whatsapp_business_management`), it still sends the template you name: Meta
checks it, and a run fails with Meta's own error when it isn't approved.

**Paused or disabled.** Meta pauses a template when customers block or report
its messages, and disables one that stays paused. Sends that use it fail with
that reason, and your organization's admins get an email when a template a
trigger or function uses is paused or disabled.

Templates are used from the [message the row's customer](/docs/data/triggers/)
trigger action and from [`ctx.channels.send`](/docs/data/functions/). From the
[CLI](/docs/tools/cli/), list them with their status:

```bash
ganju channel templates
```

## Troubleshooting

Connecting with Meta:

- **Meta's window doesn't open.** Allow pop-ups for app.ganju.ai and select
  **Connect with Meta** again.
- **"The channel was created, but Meta didn't take every setting."** Write to
  your number from another phone. If the bot answers, only the import of your
  contacts and earlier chats failed, and there is nothing else to do. If it
  doesn't answer, Meta didn't accept the webhook: remove the channel and select
  **Connect with Meta** again.
- **"Only a number on the WhatsApp Business app can be connected this way for
  now."** Move the number to the WhatsApp Business app, or connect it with a token.
- **The bot is quiet in one chat.** Someone answered from the phone, or the app's
  greeting or away message is still on. Turn those off and select **Give back to
  the bot** in the conversation.

Connecting with a token:

- **"Connect" fails right away.** The token can't act for that Phone number ID:
  check you copied the ID (not the number) from Production setup, and that the
  System User has the app and the WhatsApp account assigned.
- **The Callback URL won't verify.** The **Verify token** in Meta must match
  the one you typed in Ganju exactly.
- **Meta's Test works, real messages don't arrive.** The app isn't published,
  or it isn't subscribed to the business account. Publish it from the app
  dashboard, and see the end of step 4.
- **Messages stopped after a day.** You used the temporary token from API Setup.
  Generate a permanent System User token and paste it in the **Message
  templates** tab.
- **A trigger's message never reached the customer.** Past the 24-hour window,
  only an **Approved** template gets through. Check its status in **Message
  templates**.

Sources: [WhatsApp Cloud API: Get Started (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started),
[Creating a permanent WhatsApp access token](https://noem.ai/help/creating-a-permanent-access-token-for-whatsapp-business-api)
