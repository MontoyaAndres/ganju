---
title: How to give Claude and ChatGPT access to your own files and tools
description: Connect Claude, ChatGPT, Cursor or Gemini CLI to your documents, Gmail, calendar and database through one MCP URL, without running a server or writing code.
date: 2026-12-17
updated: 2026-12-30
author: Ganju
---

**Short answer:** put your files and tools in a [Ganju](https://app.ganju.ai)
project, copy the project's MCP URL, and add it as a custom connector in Claude
or ChatGPT. The assistant can then search your documents, use your Gmail or
calendar, and read or write your project's database. Ganju hosts the MCP server,
handles sign-in, and holds sensitive actions for your approval once the assistant
has read outside content such as an email. There is no server to run and no code
to write.

## Why this is hard without a tool

Claude, ChatGPT and most AI coding tools can use outside data through the
**Model Context Protocol (MCP)**. Doing it yourself usually means:

- writing and hosting an MCP server,
- adding OAuth so only the right people can connect,
- building search over your documents,
- connecting each API (Gmail, Calendar, Notion…) and storing its credentials safely,
- and guarding against a document or email that tries to steer the AI.

Ganju does all of that for you. One project gives you one MCP URL, and everything
you add to the project shows up in every connected assistant.

## 1. Create a project and add your files

Sign in at [app.ganju.ai](https://app.ganju.ai) and create a project. In
**Resources** you can:

- upload PDFs, Word, Excel, PowerPoint, CSV, Markdown and code files,
- import from **Google Drive** or **OneDrive**, with daily or weekly sync,
- **crawl a website**, such as your help center,
- or paste text.

Ganju indexes everything so the assistant searches it instead of reading whole
files. See [Resources](/docs/resources/).

## 2. Turn on the tools you need

In **Tools**, switch on catalog integrations such as **Gmail**, **Outlook**,
**Google Calendar**, **Cal.com**, **Slack**, **Notion**, **GitHub** or **web
search**, and connect each account once. You can also:

- add an **HTTP endpoint** to call one of your own APIs, with no code;
- connect another **remote MCP server**;
- give the project its own [database](/docs/data/) with tables the assistant can
  read and write;
- or ask the [Assistant](/docs/assistant/) to build a custom action for you.

## 3. Copy the MCP URL

The project's **Home** page shows its MCP URL, in the form
`https://mcp.ganju.ai/<project-slug>`.

## 4. Add it to your assistant

- **Claude:** open your [connectors page](https://claude.ai/customize/connectors),
  select **+ Add** → **Add custom connector**, and paste the URL.
- **ChatGPT:** on the web, open [Plugins](https://chatgpt.com/plugins), select the
  plus button → **Add custom MCP server**, and paste the URL under
  **Connection**. In a new conversation, type **@** to pick it.
- **Claude Code:**
  `claude mcp add --transport http my-company https://mcp.ganju.ai/my-company`
- **Cursor**, **VS Code** and **Gemini CLI** work the same way. See
  [Connect any MCP client](/docs/mcp/) for each one.

The first time, a Ganju sign-in opens in your browser. Only members of the
project can connect, and removing someone stops their access on their next
request.

## 5. Ask it something

Try questions that need your own data:

- "What does our refund policy say about opened items?"
- "Find the emails from Acme this week and draft a reply."
- "Add a row to the orders table for Juan, two large pizzas, delivery at 7 pm."

Read-only tools (searching, listing, reading) run straight away. When the
session has read outside content, like an email or a web page, a sensitive
action such as sending an email needs your yes on a Ganju approval page first.
That stops a hidden instruction in an email from acting in your name. To be asked
before every sensitive action, turn on
[Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions), which is
off by default.

## The same project can be a chat bot

Everything you set up here also works on WhatsApp, Telegram, Slack and Discord.
Add a channel to the project and your customers or team can ask the same
questions from their phone. See
[How to build a WhatsApp AI bot that answers from your Google Drive](/blog/whatsapp-ai-bot-google-drive/).

## Common questions

**Is it free to use Ganju from Claude or ChatGPT?** Using a Ganju project from
Claude, ChatGPT or Cursor isn't billed separately; it's included in Pro ($29 a
month, with a 7-day free trial). You pay for Claude or ChatGPT as usual.

**Which Claude and ChatGPT plans support custom connectors?** That depends on
each provider and changes over time. Check
[Claude's connector guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
and [ChatGPT's custom MCP server guide](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt).

**Can I self-host it?** Yes. Ganju is open source under Apache-2.0. See
[Deploy](/docs/deploy/).

**Do I need to write code?** No. Developers can add functions with the
[`ganju` CLI](/docs/tools/cli/), but files, catalog tools, HTTP endpoints and the
database all work from the dashboard.

[Start your 7-day free trial →](https://app.ganju.ai)
