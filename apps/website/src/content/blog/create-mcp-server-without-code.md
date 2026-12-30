---
title: How to create an MCP server without code and connect it to ChatGPT or Claude
description: Build your own MCP server with a database, your documents and actions like Gmail or your own API, then connect it to Claude or ChatGPT with one URL. No code and no hosting.
date: 2026-12-30
author: Ganju
---

**Short answer:** create a project in [Ganju](https://app.ganju.ai), and it's
already an MCP server with its own URL. Add a database, your documents and the
actions you want, then paste that URL into Claude or ChatGPT as a custom
connector. The AI can then look up your data, search your documents and act for
you. You don't write code or host anything.

## What an MCP server does

**MCP** (Model Context Protocol) is the standard way to connect an AI app to
outside data and actions. An MCP server tells the AI what it can use, and the AI
decides when to use it.

Say you run a store and ask Claude: *"Do we have the blue backpack, and can a
customer return it after 20 days?"*

1. Claude sees that your server offers a database and a document search.
2. It looks up the backpack in your **stock table**.
3. It searches your **returns policy** for the rule.
4. It answers with both: how many are left, and what the policy says.

Without the server, Claude would have to guess or ask you to paste the data.

## What you can connect

| You want the AI to… | Add this in Ganju | Example |
| --- | --- | --- |
| Look up and save records | **Data**: a database with tables | Stock, orders, customers, bookings |
| Answer from documents | **Knowledge**: files, Google Drive, OneDrive, websites | Policies, manuals, price lists |
| Act in other apps | **Tools → Catalog** | Gmail, Outlook, Google Calendar, Slack, Notion, GitHub |
| Use your own system | **Tools → HTTP Endpoints** | Your API for prices or shipping |
| Do something specific | The **Assistant**, which writes the action for you | Work out an order's total and save it |

You can start with one and add the rest later. The URL stays the same.

## 1. Create the project

Sign in at [app.ganju.ai](https://app.ganju.ai) and create a project. Its
**Home** page shows the **MCP URL** at the top right:

```
https://mcp.ganju.ai/your-project-slug
```

![The project Home with the MCP URL box, its copy and edit buttons at the top right](/images/project-home.webp)

Select the pencil to choose a name that's easy to recognize, such as
`my-store`. Do it before you connect any app, because changing it later
disconnects them.

## 2. Add a database

Open **Data** and select **Create database**. Then add a table in one of three
ways:

- **From a spreadsheet:** choose **New table from a file** and upload a CSV or
  Excel file. Ganju suggests each column's type, and you can correct it.
- **By hand:** choose **New table** and add its columns.
- **By asking:** tell the [Assistant](/docs/assistant/) "make a table of our
  products with price and stock", review what it proposes and select **Apply**.

![A table's Rows tab: the grid, Refresh, Import and New row](/images/data-rows.webp)

Write a short **Description** for each table, such as "products we sell, with
price and stock". The AI reads it to decide which table to use.

**Already have a database somewhere else?** Ganju doesn't connect directly to an
outside database such as MySQL or PostgreSQL. You can import a copy from a file,
[keep a table in step with a spreadsheet](/docs/data/sheet-sync/), or reach the
live data through your system's API with an
[HTTP endpoint](/docs/tools/http-endpoints/).

## 3. Add your knowledge

Open **Knowledge → Resources** and add the documents the AI should answer from:
upload files, import from Google Drive or OneDrive, crawl a website or paste
text. When a document shows **Ready**, it can be searched.

A simple rule for where things go: **rows with fields go in Data, and pages
people read go in Knowledge.** A price list with 500 products works better as a
table. A returns policy works better as a document.

## 4. Turn on actions

Open **Tools → Catalog**, connect an account such as Gmail or Google Calendar,
and switch on only the actions you need. A short list also helps the AI choose
the right one.

![Tools, Catalog tab: the tools-exposed bar, search, filters and the integration cards](/images/tools-catalog.webp)

If what you need isn't in the catalog, describe it to the
[Assistant](/docs/assistant/). It builds the action, tries it, and changes
nothing until you select **Apply**.

## 5. Connect it to Claude

1. In Claude, open your [connectors page](https://claude.ai/customize/connectors).
2. Select **+ Add**, then **Add custom connector**.
3. Paste your MCP URL and select **Continue**.
4. Check the name, keep **OAuth** as the sign-in method, and select **Add**.
5. Sign in with your Ganju account and approve the connection.

To use it in a chat, select **+**, then **Connectors**, and turn it on. On Team
and Enterprise plans, an owner adds the connector first, and then each person
connects.

Using **Claude Code**? Run this instead:

```bash
claude mcp add --transport http my-store https://mcp.ganju.ai/my-store
```

## 6. Connect it to ChatGPT

1. On the web, open [Plugins](https://chatgpt.com/plugins) in ChatGPT.
2. Select the plus button, then **Add custom MCP server**.
3. Enter a name, and paste your MCP URL under **Connection**.
4. Choose OAuth for authentication, confirm **I understand and want to
   continue**, and select **Create as a plugin**.
5. Sign in with your Ganju account and approve the connection.

To use it, start a new conversation, type **@** and pick your plugin.

As of December 2026, OpenAI's guide lists this for Business, Enterprise and Edu
workspaces, on the web, and an admin may need to allow it. Menus and plans
change, so check
[OpenAI's guide](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)
and
[Claude's guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
if a step looks different.

## 7. Try it

Ask for something from each part:

- **Database:** "Which products have fewer than 5 units left?"
- **Knowledge:** "What does our policy say about returning opened items?"
- **Both:** "A customer wants to return a blue backpack after 20 days. Can they,
  and do we have another one to exchange?"
- **Action:** "Add 10 units to the blue backpack's stock."

If it answers without looking at your data, name it: "check my store's stock
table".

## Who can see your data

- **Only project members can connect.** Each person signs in with their own
  Ganju account, so knowing the URL isn't enough.
- **Members who connect can work with every table.** Invite only people who
  should see all of it.
- **You decide what it can do.** An action that's off isn't offered to the AI.
- **Sensitive actions wait for your approval.** Once the AI has read something like an
  email or a web page, an action such as sending an email needs your yes on a
  Ganju page. To be asked every time, turn on
  [Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions).

## The same project can answer your customers

Add a [channel](/docs/channels/) and the same database and documents answer on
WhatsApp, Telegram, Slack or Discord. There, new tables are hidden from
customers until you choose what the bot may read or change. See
[how to set up a WhatsApp assistant for a restaurant or store](/blog/whatsapp-ai-assistant-restaurants-stores/).

## Common questions

**Do I need to know how to program?** No. Developers can also write actions in
code and deploy them with the [`ganju` CLI](/docs/tools/cli/).

**How much does it cost?** Ganju Pro is $29 a month and starts with a 7-day free
trial (a card is required, and nothing is charged if you cancel before it ends).
Chats in Claude or ChatGPT don't use your monthly bot replies, but calls to
custom actions count toward your plan's allowance. You pay for Claude or ChatGPT
separately. See [pricing](/pricing/).

**Can I connect the same server to both?** Yes, and to Cursor, VS Code and Gemini
CLI too. They all use the same URL. See [MCP clients](/docs/mcp/).

**Why doesn't a new action appear?** The app may be using an older list.
Reconnect it or start a new conversation.

**Can I host it myself?** Yes. Ganju is open source under Apache-2.0. See
[Deploy](/docs/deploy/).

[Start your 7-day free trial →](https://app.ganju.ai)
