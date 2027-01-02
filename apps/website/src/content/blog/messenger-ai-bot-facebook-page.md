---
title: 'How to add an AI bot to Messenger that answers for your Facebook Page'
description: Connect your Facebook Page to Ganju and let an AI bot answer Messenger with your documents, look up your data and book visits. Every feature, step by step and without code.
date: 2027-01-02
author: Ganju
---

**Short answer:** in [Ganju](https://app.ganju.ai), open **Channels → Add channel
→ Messenger**, select **Connect with Facebook** and choose your Page. The bot
starts answering the messages your Page gets. Add your documents (**Knowledge**),
your tables (**Data**) and actions such as booking a visit (**functions**) so it
answers with your information and gets things done.

## What it does on Messenger

| Your customer…             | The bot…                                                    |
| -------------------------- | ----------------------------------------------------------- |
| Writes to your Page        | Answers from your knowledge, data and actions               |
| Sends a voice note         | Turns it into text and answers it                           |
| Sends photos or a document | Reads them, if you turn that on                             |
| Sends a 👍                 | Takes it as a like                                          |
| Asks for a file            | Sends an image, video, audio or document you added to Ganju |
| Needs a person             | Hands you the chat and goes quiet                           |

## Before you start

- **A Facebook Page** for your business.
- **A role that can manage its messages.** Being an admin of the Page is enough.

There are no tokens to copy and no Meta app to create.

## The example: an appliance repair shop

Imagine a shop that repairs washing machines and refrigerators. People write to
its Page to ask "do you repair this brand?", "how much is a visit?", "can you come
on Thursday?" and "is my washing machine ready?". The bot can answer all four, and
each one uses something different:

| Question                           | Where the answer comes from                     |
| ---------------------------------- | ----------------------------------------------- |
| "Does the repair have a warranty?" | **Knowledge:** your warranty policy             |
| "How much is a visit?"             | **Data:** your table of services and prices     |
| "Can you come on Thursday?"        | **A function:** checks the free times and books |
| "Is my washing machine ready?"     | **Data:** that customer's own repair            |

## 1. Knowledge: what the bot can read

Create a project and open **Knowledge → Resources**. Add your warranty policy,
the brands you repair, the areas you cover and your common questions. You can
upload files, paste text, import from Google Drive or OneDrive, or add your
website.

When a resource shows **Ready**, the bot can search it. If you import from a drive
or a website, you can have it checked for changes every day or week.

![Knowledge, Resources tab: Google Drive, OneDrive, Websites and My folder](/images/knowledge-resources.webp)

## 2. Data: what the bot can look up and save

Open **Data** and create the database. This shop needs three tables:

- **services:** name, price and how long it takes.
- **visits:** customer, address, appliance, date and time.
- **repairs:** appliance, status and notes.

Upload them from CSV or Excel files, create them by hand, or ask the
**Assistant** to make them.

![A table's Rows tab: the grid, Refresh, Import and New row](/images/data-rows.webp)

Then choose what the bot may do with each one. In the table's **Schema** tab,
under **Table settings**:

| Table    | Assistant access | Each customer sees only their own rows |
| -------- | ---------------- | -------------------------------------- |
| services | **Read**         | Off: everyone sees the same prices     |
| visits   | **Read**         | On                                     |
| repairs  | **Read**         | On                                     |

New tables start at **None**, so customers see nothing until you decide. With the
second setting on, a row belongs to the customer whose chat created it, and the
bot never reads another customer's rows. That's why the function in the next step
should also open the repair: rows you add by hand aren't tied to a chat.

## 3. Functions: what the bot can do

A **function** is a small program that runs the same way every time. It's the
right choice when a mistake would cost you, such as booking two visits at the same
time. You don't have to write it: open the **Assistant** tab and describe it.

```
Let customers book a repair visit. Ask for their name, address, appliance and
the day they prefer. We work Monday to Saturday from 8 am to 5 pm, and each
visit takes 2 hours. Offer only free times and never book two visits at once.
When they confirm, save the visit, open their repair as "received" and email
me the details.
```

The Assistant asks about anything that's missing, builds the function, tries it
and shows a **Ready to apply** card. Nothing changes for your customers until you
press **Apply**.

![A Ready to apply card with a summary, the list of changes and the Apply button](/images/assistant-change-card.webp)

If you have a developer, they can write functions in TypeScript and deploy them
with the [`ganju` CLI](/blog/build-mcp-server-chatbot-ganju-cli/). For Gmail,
Google Calendar or Slack, look in **Tools → Catalog** first, because those actions
are ready-made.

You can also make something happen when a row changes. Ask the Assistant: "when I
mark a repair as ready, message the customer". On Messenger, that message only
goes out within 24 hours of the customer's last one.

## 4. Tell it how to answer, and try it

In **Channels**, open **Bot instructions**:

```
Answer in two sentences at most.
Answer in the language of the customer's last message.
Don't promise a repair price before the visit.
If a customer is upset, hand the chat to a person.
```

Then select **Try it** in the Assistant tab and write as a customer would. Ask for
a Sunday visit, a time that's already taken and a brand you don't repair. Tests can
save rows and send real emails, so delete the test visits afterwards.

## 5. Connect your Page

1. Open **Channels → Add channel** and choose **Messenger**.
2. Leave **System default** as the language model, or choose your own.
3. Select **Connect with Facebook** and sign in.
4. Choose the business's Page and allow Ganju to read and answer its messages. If
   you shared several Pages, Ganju asks which one the bot answers for.

![The Connect channel panel with Messenger selected, its three steps and the Connect with Facebook button](/images/messenger-connect.webp)

The bot starts answering **everyone** who writes to the Page. To connect it
without answering yet, set the channel to **Paused** in its **Overview**.

**Turn off Meta's Instant reply** in Meta Business Suite, under **Inbox →
Automations**. If you leave it on, customers get two greetings.

## 6. Adjust the channel

Open the channel's **Overview**:

- **Read photos and documents:** a customer can send a photo of the error on the
  screen, or a PDF of the invoice. Several photos sent together get one answer.
- **Reply timing:** waits 5 seconds by default, so several short messages get one
  answer.
- **Replies per customer:** 50 in 24 hours by default, which stops spam.
- **Remember customers:** keeps what each one tells it, such as their address.
  It's off by default.
- **Let the bot hand chats to a person:** the bot stops answering and you get an
  email with a summary.

To make the bot always ask before a sensitive action, turn on
[Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions). On
Messenger, the customer types yes or no.

## 7. Answer yourself when you want

Open the channel's **Conversations** to read every chat, including what the bot
looked up for each answer. Write there, or reply from your Page's inbox as you do
today. The bot goes quiet in that chat until you select **Give back to the bot**
or 12 hours pass.

## What Messenger doesn't allow

A Page can only write to someone **within 24 hours of their last message**. This
covers your replies from Ganju, automatic messages and
[broadcasts](/docs/channels/broadcasts/). Messenger has no templates to write
later, as WhatsApp does. For a reminder the day before a visit, ask for an email
when they book and send it there.

## Common questions

**Do I need to know how to program?** No. The Assistant writes the functions.

**How much does it cost?** Ganju Pro is $29 a month and starts with a 7-day free
trial (a card is required, and nothing is charged if you cancel before it ends).
It includes 3,000 bot replies a month, up to 1,000 of them on our AI model. See
[pricing](/pricing/).

**Can the same bot answer Instagram too?** Yes. Add the Instagram channel to the
same project. There it can also
[message people who comment on your posts](/blog/instagram-ai-assistant-dms-comments/).

**Can I connect several Pages?** Yes, each as its own channel. A Page can only be
in one project at a time.

**The bot stopped answering one customer. Why?** Someone on your team probably
replied in that chat. Select **Give back to the bot**. The
[Messenger guide](/docs/channels/messenger/) has more answers.

[Start your 7-day free trial →](https://app.ganju.ai)
