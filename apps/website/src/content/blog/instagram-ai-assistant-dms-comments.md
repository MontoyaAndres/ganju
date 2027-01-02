---
title: 'An AI assistant for Instagram: answer DMs and message people who comment'
description: Connect your Instagram account to Ganju and let an AI bot answer direct messages, write to people who comment, check your stock and save orders. Every feature, step by step.
date: 2027-01-02
author: Ganju
---

**Short answer:** in [Ganju](https://app.ganju.ai), open **Channels → Add channel
→ Instagram**, select **Connect with Instagram** and choose your business
account. From then on the bot answers your direct messages. Add your documents
(**Knowledge**), your products (**Data**) and actions such as saving an order
(**functions**), and it answers with your own information. It can also send a
private message to people who comment on your posts.

## What it does on Instagram

| Your customer…               | The bot…                                               |
| ---------------------------- | ------------------------------------------------------ |
| Writes a direct message      | Answers from your knowledge, data and actions          |
| Sends a voice note           | Turns it into text and answers it                      |
| Sends a photo                | Reads it, if you turn that on                          |
| Comments a keyword on a post | Sends them a private message and carries on the chat   |
| Asks for a file              | Sends an image, video, audio or PDF you added to Ganju |
| Needs a person               | Hands you the chat and goes quiet                      |

When a customer replies to a story or shares a post or reel, the bot knows they
sent one, but it can't see what's in it. It doesn't read documents on Instagram
either.

## Before you start

- **A Professional account** (Business or Creator). Switching is free in the
  Instagram app's settings.
- **A Meta business portfolio** that the account belongs to.
- **Access to messages turned on.** In the Instagram phone app, go to **Settings →
  Messages and story replies → Message controls → Connected tools** and turn on
  **Allow access to messages**. Without it, no message reaches the bot.

You don't need a Facebook Page or any token.

## The example: a clothing store

Imagine a small store that sells on Instagram. All day it gets the same
messages: "how much is the jacket?", "do you have it in M?", "do you ship to my
city?". We'll build a bot that answers them and takes the order. The products
and prices are made up; use your own.

## 1. Add what the bot should know

Create a project, open **Knowledge → Resources** and add what you'd give a new
employee to read: your shipping and exchange policies, size guide and common
questions. You can upload files, paste text, import from Google Drive or OneDrive,
or add your website.

When a resource shows **Ready**, the bot can search it. Ask "can I exchange it if
it doesn't fit?" and it answers with your policy.

![Knowledge, Resources tab: Google Drive, OneDrive, Websites and My folder](/images/knowledge-resources.webp)

## 2. Add your products as data

Prices and stock change often, so keep them in a table, not in a document. Open
**Data**, create the database and choose **New table from a file** to upload your
CSV or Excel file:

| product      | size | color | price | stock |
| ------------ | ---- | ----- | ----- | ----- |
| Denim jacket | M    | black | 48    | 3     |
| Denim jacket | L    | sand  | 48    | 0     |

**New tables are hidden from customers.** In the table's **Schema** tab, under
**Table settings**, set **Assistant access** to **Read** so the bot can look up
products without changing them.

For a table with customers' details, such as orders, also turn on **Each customer
sees only their own rows**. Then "where's my order?" only finds that person's
order.

## 3. Add a function to take orders

A **function** is a small program your bot runs to do something exactly the same
way every time, such as working out a total. You don't have to write it. Open the
**Assistant** tab and describe it:

```
When a customer wants to buy, ask for the product, size, color, name, address
and city. Check that there's stock, add 5 for shipping, show the total and ask
them to confirm. Then save the order, take it off the stock and email it to me.
```

The Assistant builds it, tries it and shows a **Ready to apply** card. Your
customers see nothing new until you press **Apply**.

![A Ready to apply card with a summary, the list of changes and the Apply button](/images/assistant-change-card.webp)

Two other ways to add actions:

- **Ready-made ones:** **Tools → Catalog** has Gmail, Google Calendar, Slack and
  more.
- **Your own code:** developers can write functions and deploy them with the
  [`ganju` CLI](/blog/build-mcp-server-chatbot-ganju-cli/). On Instagram, the
  function receives who is writing in
  [`ctx.customer`](/docs/data/functions/).

## 4. Tell it how to answer

In **Channels**, open **Bot instructions** and write short rules:

```
Answer in two sentences at most, in a friendly tone.
Answer in the language of the customer's last message.
Never offer discounts.
If there's a complaint, hand the chat to a person.
```

Before you connect Instagram, try it with **Try it** in the Assistant tab. Ask
for a size that's sold out and check an order's total by hand. Tests can save
rows and send real emails, so delete the test orders afterwards.

## 5. Connect Instagram

1. Open **Channels → Add channel** and choose **Instagram**.
2. Leave **System default** as the language model, or choose your own.
3. Select **Connect with Instagram** and sign in with the business's Instagram or
   with Facebook.
4. Choose your business portfolio and the account, and allow Ganju to read and
   answer its messages.

![The Connect channel panel with Instagram selected, its three steps and the Connect with Instagram button](/images/instagram-connect.webp)

The bot starts answering **everyone** who writes. If you're not ready, set the
channel to **Paused** in its **Overview**. To test it, write from another
Instagram account.

## 6. Message people who comment

You post a jacket and write "comment JACKET and we'll send you the details".
Ganju can answer those comments for you:

1. Open the channel's **Overview** and find **Comments on your posts**.
2. Turn on **Send a private message to people who comment**.
3. Choose **Only comments with a keyword** or **Every comment**.
4. Write the **Private message** and **end it with a question**. Instagram only
   lets the bot write again once the person answers.
5. If you like, add a **Public reply** and choose a **Daily limit**. Then select
   **Turn on**.

![Comments on your posts: the switch, keywords JACKET and PRICE, the private message, the public reply and the daily limit](/images/instagram-comments.webp)

Each person gets one message per post. Capital letters and accents don't matter,
so "jacket" and "JACKET" both work. If they answer, the bot continues with your
products and your order function.

## 7. Adjust the channel

These are in the channel's **Overview**:

- **Read photos and documents:** lets the bot read the photos customers send.
- **Reply timing:** waits 5 seconds by default, so several short messages get one
  answer.
- **Replies per customer:** 50 in 24 hours by default, which stops spam.
- **Remember customers:** keeps what each one tells it, such as their size or
  address. It's off by default.
- **Let the bot hand chats to a person:** the bot stops answering and you get an
  email with a summary.

You can also step in at any time. Reply from **Conversations** in Ganju or from
the Instagram app, and the bot goes quiet in that chat until you select **Give
back to the bot** or 12 hours pass.

## What Instagram doesn't allow

A business can only write to someone **within 24 hours of their last message**.
That also applies to your own replies from Ganju, to automatic messages and to
[broadcasts](/docs/channels/broadcasts/). Instagram has no templates to write
later, as WhatsApp does. If you need to send a message the next day, ask for an
email or a WhatsApp number in the chat.

## Common questions

**How much does it cost?** Ganju Pro is $29 a month and starts with a 7-day free
trial (a card is required, and nothing is charged if you cancel before it ends).
It includes 3,000 bot replies a month, up to 1,000 of them on our AI model. See
[pricing](/pricing/).

**Can I use the same bot on WhatsApp and Messenger?** Yes. Add those channels to
the same project and they share the knowledge, data and functions. See
[how to connect Messenger](/blog/messenger-ai-bot-facebook-page/).

**Can I connect a personal account?** No. It must be a Professional account.

**The bot doesn't answer. What do I check?** That **Allow access to messages** is
on in the Instagram app and that the channel is **Active**. The
[Instagram guide](/docs/channels/instagram/) has more answers.

[Start your 7-day free trial →](https://app.ganju.ai)
