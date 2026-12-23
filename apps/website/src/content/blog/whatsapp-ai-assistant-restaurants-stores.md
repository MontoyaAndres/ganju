---
title: "An AI WhatsApp assistant for restaurants and stores: menu, orders and delivery"
description: Set up a WhatsApp assistant that answers from your menu, takes orders with the right total, emails you each one and passes the chat to a person. With a full example.
date: 2026-12-23
author: Ganju
---

**Short answer:** in [Ganju](https://app.ganju.ai), describe your business to the
**Assistant**: what you sell, your hours, where you deliver. It builds the menu,
the orders table and the action that takes an order, and you approve it with one
button. Then you connect your WhatsApp number. The bot answers prices and hours,
takes orders with the total worked out, and hands the chat to you when a customer
needs a person. If you use the WhatsApp Business app, you can keep using it on the
same number.

## The example: burgers and hot dogs in Girardot

To make this concrete, picture a small burger and hot dog place in Girardot,
Colombia. It opens at night, delivers in a few neighborhoods, and takes every
order on WhatsApp. At 8 pm the same person is cooking and answering:

- "Are you open?"
- "How much is the special burger?"
- "Do you deliver to my neighborhood?"
- "Two hot dogs and a soda, please."

Most of those messages have an answer that doesn't change during the night. That's
the part to give to the bot. The menu and prices below are made up; use your own.

## 1. Describe your business to the Assistant

Create a project at [app.ganju.ai](https://app.ganju.ai), open the **Assistant**
tab and write what you want, the way you'd explain it to a new employee:

```
We sell burgers and hot dogs in Girardot. We open from 6 pm to 11 pm,
Tuesday to Sunday.

Menu: Classic burger 18,000. Special burger 24,000. Hot dog 12,000. Soda 4,000.
Delivery: Centro 4,000. La Magdalena 6,000. We don't deliver anywhere else.

I want the bot to answer questions about the menu and take orders: what they
want, name, address, neighborhood and how they'll pay. It must work out the
total with delivery, and not take orders when we're closed. Email me each
new order.
```

The Assistant asks about whatever is missing, estimates the credits it will use,
builds it and tries it. Then it shows a **Ready to apply** card that lists every
change in plain words.

![A "Ready to apply" card: a summary, the list of changes, the "Once applied, your bot can:" box and the Apply button](/images/assistant-change-card.webp)

Your customers see nothing until you press **Apply**. A job like this usually
takes up to about 50 credits; Pro includes 1,000 a month and the trial 300.

Already have the menu in Excel? Import it on the **Data** page with **New table
from a file**, and ask the Assistant to use that table.

## 2. Test it as a customer

Open **Try it** in the Assistant and write what your customers write, including
the difficult parts:

- An order with two or three items. **Check the total by hand.**
- An item you don't sell.
- A neighborhood where you don't deliver.
- An order when you're closed.
- "Give me a discount."

If something is off, tell the Assistant what you expected: "when we're closed, say
what time we open". It proposes the change and you apply it.

Tests can save real rows and send real emails. Delete the test orders from the
**Data** page before you open.

## 3. Connect your WhatsApp number

Open **Channels → Add channel → WhatsApp**. If you use the **WhatsApp Business
app**, select **Connect with Meta**:

1. Update the app, and turn off its greeting and away messages so they don't pause
   the bot.
2. Log in to Meta and pick your business.
3. Choose the number you use on the WhatsApp Business app.
4. Scan the QR code with that phone.

![The WhatsApp panel in Ganju: Keep your WhatsApp Business app, its three steps, the Connect with Meta button and Connect with a token instead](/images/whatsapp-connect-meta.webp)

You keep the app. Your team can still answer from the phone and WhatsApp Web, and
the bot answers on the same number. Groups stay on the phone: the bot doesn't see
them. [See what else Meta changes in the app](/docs/channels/whatsapp/#what-meta-changes-in-your-app).

If your number isn't on the WhatsApp Business app, or you already have your own Meta
app, choose **Connect with a token instead** and follow the
[WhatsApp guide](/docs/channels/whatsapp/#connect-with-a-token).

## 4. Decide when a person takes over

A bot shouldn't handle everything. In the channel's **Overview**, under **When a
person steps in**, turn on **Let the bot hand chats to a person**. Then open **Bot
instructions** on the Channels page and say when:

```
Answer in two sentences at most, in a friendly tone.
For complaints, refunds or orders for more than 10 people, hand the chat to a person.
Never offer discounts.
```

When the bot hands over a chat, it tells the customer someone will continue, stops
answering there and emails you a summary. Add your own number under **Alert on
WhatsApp** to hear about it on your phone too.

You can also just answer. When you reply to a customer from the WhatsApp Business
app, the bot goes quiet in that chat, for 12 hours unless you change it.

## 5. Run the night

- **Something sold out?** Change it in the menu table on the **Data** page, from a
  computer or your phone's browser. The bot reads the table on the next question.
- **Order ready?** Ask the Assistant: "when I mark an order as ready, message the
  customer". From then on, changing the order's status sends the message.
- **Closing time?** Ask for "every night at 11, email me today's orders".

A free message only reaches a WhatsApp customer within 24 hours of their last
message. That's enough for tonight's order. For a message the next day, you need a
[template approved by Meta](/docs/channels/whatsapp/#5-message-templates).

## If you have a store

The steps are the same. What changes is what you tell the Assistant:

- **Clothing or shoes**: a products table with size, color and stock, so the bot
  answers "do you have it in a medium?" from what's really there.
- **Hardware, pharmacy or parts**: import your price list. If you keep it in Google
  Sheets or Excel, [sync the table with it](/docs/data/sheet-sync/), so nobody types
  prices twice.
- **Made to order**: have the bot collect the details (measurements, date, a
  photo) and hand the chat to a person for the quote.

## What to keep in human hands

- **Payments.** The bot can say how to pay and write down the method. Check in your
  bank that a transfer arrived before you send the order; a screenshot isn't proof.
- **Allergies.** Write each product's ingredients in the menu, and have the bot pass
  the chat to a person when a customer mentions an allergy.
- **Unhappy customers.** They want a person. Hand those chats over.

## What it costs

- **Ganju**: Pro is $29 a month, with a 7-day free trial. It includes 3,000 bot
  replies a month, up to 1,000 of them on Ganju's AI model. See
  [pricing](/pricing/) for what goes past that.
- **Meta**: it bills WhatsApp messages to your own account. Since October 2026 that
  includes the bot's normal replies, after each number's 1,000 free a month.
  What you send from the WhatsApp Business app stays free.

An order takes several replies, so for a rough idea, multiply your orders a month
by the messages you usually send in each one.

## Common questions

**Do I need to know how to code?** No. You describe what you want and approve the
changes.

**Does it understand voice notes?** Yes. They're transcribed and answered like text,
up to five minutes each.

**Can a customer see other people's orders?** Not when the orders table has **Each
customer sees only their own rows** turned on. Check it in the table's **Schema**
tab before you open.

**Can it send the menu as a photo or PDF?** Yes. Upload it in **Knowledge** and the
bot can send it when someone asks. Keep it in step with the menu table, so the
customer doesn't see two prices.

**Does it work on Telegram?** Yes. Add a Telegram channel to the same project. See
[how to build a Telegram bot that answers from your documents](/blog/telegram-bot-answers-from-documents/).

[Start your 7-day free trial →](https://app.ganju.ai)
