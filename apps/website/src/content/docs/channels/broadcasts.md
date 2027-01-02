---
title: Broadcasts
description: "Send one message to your customers on WhatsApp, Instagram, Messenger, Telegram, Slack and Discord: now, once at a set time, or every day or week, with a photo or a document, to everyone who wrote or to a list in a table, with Meta's cost shown before it goes out."
order: 55
updated: 2027-01-02
---

A **broadcast** is one message for many customers: the weekly menu, a
promotion, "we're closed tomorrow", or a phrase every morning. It goes out on
the channels you choose, **now**, **once** at a date and time, or **every day
or week**. Open **Channels → Broadcasts**. Owners and admins can send them;
support members don't see them.

![The Broadcasts dialog listing a daily broadcast that is off and one sent once, with Edit, Send now, Report and Delete](/images/broadcasts-list.webp)

## Broadcast or action?

- **A broadcast** is the same message for a group of customers, at a time you
  choose or on a repeat. The group is everyone who wrote, or a list in a table.
  The message is fixed, or the next row of a table. The only personal touch is
  the customer's name in a WhatsApp template.
- **An action** is a message that depends on one customer's own data or on
  something that just happened: "your order is ready" when a row changes, a
  reminder the day before each customer's appointment, their points or
  balance. Use a [trigger](/docs/data/triggers/) that messages the row's
  customer, or a [function](/docs/data/functions/) with
  `ctx.channels.send`.

When in doubt, start with a broadcast.

## Create one

Select **New broadcast** and fill in:

- **Channels.** Tick the channels it goes out on. Each channel's customers get
  it on that channel; someone who wrote on two channels gets it on both.
- **Who gets it.**
  - **Everyone who wrote** privately to the bot, optionally only those who
    wrote in the last N days.
  - **People in a table**: a table of your [database](/docs/data/), the
    column holding the customer (`participant_id` on a table where each
    customer sees only their own rows, or a column a function filled with
    `ctx.customer.participantId`), and conditions such as `activo` is `true`.
    An opt-in list ("people who said yes to promotions") is the usual one.
- **What goes out.**
  - **A fixed message**, with an optional photo, video or PDF from
    [Knowledge](/docs/resources/).
  - **The next row of a table**: each run sends the row after the last one
    sent, in the order of `id` or a column with no repeated values, taking the
    text from one column and, optionally, a file from a file column. When the
    rows run out it starts again or turns off. Rows added in the meantime
    are picked up in order; a run that fails to start sends the same row the
    next time.
- **WhatsApp template**, for customers outside the 24-hour window (see
  below). Each of its variables is the customer's name, the message's text or
  fixed text.
- **When.** **Now**, **Once** (a date and time) or **Repeat** (every day, or
  every week on the days you tick, at a time). Times are in the project's
  time zone: the one set on the database, or where the project's creator
  signs in.

![The New broadcast form: name, channels with how many chats each has, who gets it and the message](/images/broadcasts-form.webp)

![The rest of the form: a photo or document from Knowledge, the WhatsApp template and when, here every Monday at 08:00](/images/broadcasts-form-when.webp)

Select **Review**. Nothing is saved yet.

## Review before it goes out

The review shows:

- how many customers get a **normal message**, how many a **WhatsApp
  template**, and how many are **skipped**, and why: they asked to stop
  promotions, they're outside the 24 hours and there's no template (Instagram and
  Messenger never have one), a US
  number (Meta doesn't deliver Marketing templates there), Discord outside a
  list, never wrote privately, or an id in the table that isn't a customer of
  these channels;
- the text that goes out (for a rotating broadcast, the next row);
- **what Meta will charge**, by country, at Meta's list rates (see Costs);
- warnings when WhatsApp's daily limit for the number would be passed, or the
  template isn't approved on a channel, or its header doesn't match the file;
- when it first runs.

![The review: 3 normal messages, 2 skipped for being outside the 24 hours with no template, the text that goes out, Meta's estimated cost and the first run](/images/broadcasts-review.webp)

Select **Send to N customers** or **Schedule for N customers**.

## WhatsApp: the 24-hour window

WhatsApp only takes a free message within 24 hours of the customer's last
message. Customers who wrote in the last 24 hours get the broadcast as a
normal message (with the photo or document, and the text as its caption).
Everyone else gets the **template** you chose, created and approved in the
channel's [Message templates](/docs/channels/whatsapp/#5-message-templates):

- To send a photo, a video or a document outside the window, the template
  needs an **Image**, **Video** or **Document** header; the broadcast's file
  goes in it.
- For a rotating broadcast, use a variable for the row's text: "Hola {{1}},
  tu frase de hoy: {{2}}. Que tengas un lindo día."
- Without a template, those customers are skipped.

Telegram, Slack and Discord have no window: everyone gets the message.

## Instagram and Messenger: only inside the 24 hours

Instagram and Messenger have the same 24-hour window but no templates. A
broadcast reaches only the customers who wrote in the last 24 hours, and the
rest are skipped.

## Stopping promotions

A customer who taps a template's "No recibir más" reply, or writes only
**BAJA** or **STOP** after getting a broadcast or a template in the last 30
days, gets one confirmation and is skipped by every broadcast and Marketing
template from then on; **ALTA** or **START** takes them back. (A "stop" from
someone who was never sent anything is a normal message for the bot.) Stopping marketing from WhatsApp's own menu does the same.
You can switch it per customer in the conversation's panel. Their
conversations with the bot go on as before. A new Marketing template gets the
"No recibir más" quick reply when you pick the category.

## Discord

Discord forbids direct messages nobody asked for, and limits bots that send
many. A broadcast reaches Discord only through **People in a table**: keep a
list of the customers who asked for it.

## Reports

**Report** lists each run: what it sent, and each recipient with their
channel and status (sent, delivered, read or failed, from WhatsApp's
receipts; skipped with the reason). While a run is sending, **Cancel this
run** stops what hasn't gone out. Replies reach the bot as normal
conversations, and the bot knows the customer got the broadcast.

## Costs and limits

- **Meta bills WhatsApp messages** to your WhatsApp Business account, not
  Ganju. Since October 2026, normal messages are charged too, after each
  number's 1,000 free a month; templates are always charged, Marketing more
  than Utility. The review's estimate uses Meta's list rates and doesn't know
  how many free messages you have left.
- **Ganju doesn't charge** for broadcasts, and they don't count toward the
  bot's daily limit per customer.
- **WhatsApp's daily limit**: Meta lets each business reach 250, 2,000,
  10,000 or 100,000 customers a day outside the window, growing as you send
  good messages. The review checks it.
- **Ganju's limits**: broadcasts are part of the paid plans; a project sends
  at most 5 in 24 hours and has at most 5 repeating ones on.
- A run missed by up to 6 hours (an outage) goes out once, late; an older
  one is skipped. A repeating broadcast whose runs fail three times in a row
  turns off, and the organization's admins get an email each time one fails.

Sending promotions people didn't ask for gets numbers reported, and Meta
lowers their quality and their limit. Send to people who wrote to you, keep
the "No recibir más" button, and prefer an opt-in list for promotions.
