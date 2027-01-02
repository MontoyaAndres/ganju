---
title: How to build an MCP server or a chatbot from your terminal with the ganju CLI
description: Build an MCP server with its own database and a custom action, deploy it with the ganju CLI, and use the same project in Claude, ChatGPT, WhatsApp or Telegram. Full code included.
date: 2026-12-31
author: Ganju
---

**Short answer:** install the CLI with `npm install -g @ganju/cli`, describe your
tables and actions in two JSON files, write each action as a small JavaScript
function, and run `ganju deploy`. Your project already has an MCP server with its
own URL, so Claude and ChatGPT can use the action right away. Connect a channel
and the same project is a chatbot on WhatsApp or Telegram.

This guide is for developers. If you'd rather not write code, read
[how to create an MCP server without code](/blog/create-mcp-server-without-code/).

## What we'll build

A small store with:

- a **products** table with prices and stock;
- a **reservations** table;
- one action, **reserve-product**, that sets a product aside for a customer and
  takes it off the stock.

You deploy it once, and it works in two places:

| | MCP server | Chatbot |
| --- | --- | --- |
| **Who uses it** | You and your team | Your customers |
| **Where** | Claude, ChatGPT, Claude Code, Cursor | WhatsApp, Telegram, Slack, Discord |
| **How they get in** | With their Ganju account | They write to your bot |
| **Which AI answers** | The one in that app | The model you pick in Ganju |

## Before you start

- **Node 20** or newer.
- A new project in [app.ganju.ai](https://app.ganju.ai). Databases and custom
  actions need Pro, which starts with a 7-day free trial.

Use a new project to follow along: a deploy replaces all of a project's custom
actions with the ones in your folder.

## 1. Create the folder and link it

```bash
npm install -g @ganju/cli

ganju login                   # opens your browser
ganju init my-store --empty   # creates ganju.json and src/
cd my-store
ganju link                    # pick your organization and project
```

`ganju link` writes the project's ids into `ganju.json`. They aren't secret, so
you can commit the file. Without `--empty`, `init` adds a sample action you can
deploy as it is.

## 2. Create the database

Save your tables as `ganju.data.json`, next to `ganju.json`:

```json
{
  "tables": [
    {
      "name": "products",
      "description": "Products we sell, with price and stock.",
      "access": "read",
      "columns": [
        { "name": "name", "type": "text", "required": true, "unique": true, "searchable": true },
        { "name": "price", "type": "decimal", "required": true, "min": 0 },
        { "name": "stock", "type": "integer", "required": true, "min": 0 }
      ]
    },
    {
      "name": "reservations",
      "description": "Products customers set aside to pick up.",
      "access": "none",
      "columns": [
        { "name": "product", "type": "relation", "table": "products", "required": true },
        { "name": "quantity", "type": "integer", "required": true, "min": 1 },
        { "name": "customer_name", "type": "text", "required": true, "personal": true }
      ]
    }
  ]
}
```

`access` says what a **chatbot** may do with each table. Customers can ask about
products, but the bot can't open the reservations, which hold other people's
names. Your functions and your MCP clients see every table.

Now create the database and apply the file:

```bash
ganju data create
ganju data schema diff   # shows what will change
ganju data schema push   # applies it
```

Then load some products from a `products.csv`:

```csv
name,price,stock
Blue backpack,35,8
Red backpack,35,3
Steel bottle,18,20
```

```bash
ganju data import products products.csv
```

## 3. Write the action

Create `src/reserveProduct.js`:

```js
import { defineTool } from '@ganju/sdk';

export default defineTool(async (input, ctx) => {
  const quantity = Math.round(input.quantity);
  const { rows } = await ctx.data.query({
    table: 'products',
    where: { name: { contains: input.product } },
    limit: 5
  });

  if (rows.length === 0) {
    return { reserved: false, message: `No product matches "${input.product}".` };
  }
  if (rows.length > 1) {
    const names = rows.map(row => row.name).join(', ');
    return { reserved: false, message: `Ask which one: ${names}.` };
  }

  const [product] = rows;
  if (product.stock < quantity) {
    return { reserved: false, message: `Only ${product.stock} left.` };
  }

  // Both changes happen, or neither does.
  await ctx.data.write([
    {
      op: 'update',
      table: 'products',
      id: product.id,
      set: { stock: { decrement: quantity } },
      where: { stock: { gte: quantity } }
    },
    {
      op: 'insert',
      table: 'reservations',
      values: {
        product: product.id,
        quantity,
        customer_name: input.customerName
      }
    }
  ]);

  ctx.log(`reserved ${quantity} of ${product.name}`);
  return { reserved: true, product: product.name, quantity };
});
```

Three things worth copying into your own actions:

- **Answer with something the AI can use.** "Ask which one: Blue backpack, Red
  backpack" gets the customer a good question. A bare error doesn't.
- **Write related changes together.** `ctx.data.write` saves both changes or
  neither, so you never have a reservation without its stock taken off.
- **Protect the stock.** The `where` in the update means two customers can't both
  take the last one.

## 4. Declare it in ganju.json

Replace the empty `tools` list in `ganju.json`:

```json
"tools": [
  {
    "name": "reserve-product",
    "title": "Reserve a product",
    "description": "Set a product aside for a customer and take it off the stock. Use when a customer confirms the product, how many, and their name.",
    "entry": "src/reserveProduct.js",
    "input": {
      "type": "object",
      "properties": {
        "product": { "type": "string", "description": "The product's name, as the customer said it." },
        "quantity": { "type": "number", "minimum": 1, "description": "How many to reserve." },
        "customerName": { "type": "string", "description": "Who will pick it up." }
      },
      "required": ["product", "quantity", "customerName"]
    },
    "annotations": { "destructiveHint": true },
    "data": { "access": "write", "tables": ["products", "reservations"] }
  }
]
```

- **`description`** is how the AI decides when to call the action, so say *when*
  to use it.
- **`annotations`** say how careful to be. This one changes data, so it's marked
  `destructiveHint`. For an action that only looks things up, use
  `"readOnlyHint": true`.
- **`data`** limits which tables the action can touch.

For numbers, use `number`. There's no `integer` type here, which is why the code
rounds the quantity.

## 5. Test and deploy

```bash
ganju build    # checks descriptions and size, uploads nothing
ganju test reserve-product --input '{"product":"blue backpack","quantity":1,"customerName":"Test"}'
ganju deploy   # publishes it
```

`ganju test` runs your code without publishing it, but **against your real
database**. This test leaves a real reservation and one backpack less. Look at
the result, then undo it:

```bash
ganju data rows reservations
ganju data delete reservations 1
ganju data update products 1 --input '{"stock":{"increment":1}}'
```

Use the ids you see in your own tables. `ganju build` also warns that
`allowedHosts` is empty, which means your code may call any public website. This
action doesn't call any. When yours does, list those hosts in `ganju.json`.

## 6. Use it as an MCP server

Your MCP URL is on the project's **Home**, at the top right. It ends with the
name `ganju link` wrote under `artifact`:

```
https://mcp.ganju.ai/your-project-slug
```

In **Claude Code**, add it with one command, then run `/mcp` to sign in:

```bash
claude mcp add --transport http my-store https://mcp.ganju.ai/your-project-slug
```

In **Claude** and **ChatGPT**, add the same URL as a custom connector. The
[steps for each app](/docs/mcp/) are in the docs, along with which plans allow it.

Then ask: *"Which products have fewer than 5 left? Reserve one red backpack for
Ana."* The first part reads your table, and the second runs your action.

## 7. Use it as a chatbot

Channels are connected in the app, not from the CLI. **Telegram** is the quickest:

1. In Telegram, write `/newbot` to **@BotFather** and copy the token it gives you.
2. In Ganju, open **Channels → Add channel**, pick **Telegram**, paste the token
   and select **Connect**.
3. Select **Bot instructions** and write a few short rules:

```
Answer in two sentences at most.
Before reserving, ask for the product, how many, and the customer's name.
If we don't have something, offer the closest product we do have.
```

Write to your bot: *"Do you have the blue backpack?"* It checks the table and
answers, and it can reserve one with the action you just deployed.

For **WhatsApp**, follow [this guide](/docs/channels/whatsapp/). To make the bot
ask for a yes before it runs an action like this one, turn on
[Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions).

## 8. Keep it running

```bash
ganju logs --follow    # calls as they happen, with your ctx.log lines
ganju versions         # every version, and which one is live
ganju rollback 2       # go back to version 2, if it was live before
```

Need an API key in your code? Save it with `ganju secret set` and read it with
`ctx.secret('NAME')`. Never put it in `ganju.json`.

To deploy from **GitHub Actions**, create a token with
`ganju token create "GitHub Actions" --expires 90`, save it as a repository
secret, and add this step:

```yaml
- run: npx @ganju/cli deploy
  env:
    GANJU_API_TOKEN: ${{ secrets.GANJU_API_TOKEN }}
```

## Start from a ready-made example

Our GitHub repository has [seven small projects](https://github.com/MontoyaAndres/ganju/tree/main/examples)
you can deploy as they are and then change:

| Example | What it does | What you need |
| --- | --- | --- |
| [Weather](https://github.com/MontoyaAndres/ganju/tree/main/examples/weather) | Tells you the weather now, or the forecast for up to 7 days | Nothing |
| [GitHub issues](https://github.com/MontoyaAndres/ganju/tree/main/examples/github-issues) | Lists the issues in a repository and opens new ones | A GitHub token |
| [Team notes](https://github.com/MontoyaAndres/ganju/tree/main/examples/team-notes) | Saves notes and finds them later by meaning | Nothing |
| [Calendar free time](https://github.com/MontoyaAndres/ganju/tree/main/examples/calendar-free-time) | Finds open slots for a meeting | Google Calendar connected |
| [News digest](https://github.com/MontoyaAndres/ganju/tree/main/examples/news-digest) | Emails the top Hacker News stories as an attached file | Gmail connected |
| [Order desk](https://github.com/MontoyaAndres/ganju/tree/main/examples/order-desk) | Looks up sample orders, adds notes, and makes refunds | **Confirm sensitive actions** turned on, so it asks before a refund |
| [Restaurant orders](https://github.com/MontoyaAndres/ganju/tree/main/examples/data-orders) | Saves orders, updates the stock, and messages the kitchen and the customer | A database, and a Telegram channel for the kitchen |

**Weather** is the easiest to try first, because it needs no account or key:

```bash
git clone https://github.com/MontoyaAndres/ganju.git
cd ganju/examples/weather
ganju link
ganju test current-weather --input '{"city":"Bogotá"}'
ganju deploy
```

Then ask Claude or your bot: *"What's the weather in Lisbon this weekend?"*

Deploy each example to a project you use for testing, since it replaces the
actions already there. The [examples page](/docs/tools/examples/) explains the
setup and the code of each one.

## Let an AI agent write it for you

Ganju has a [skill for coding agents](/docs/tools/agent-skill/). Install it, open
Claude Code in your folder and ask: *"Add an action that cancels a reservation and
puts the stock back."* It writes the code, declares it and builds it. You review
it, sign in and decide when to deploy.

## Common questions

**Do I need a server?** No. Your code runs on Cloudflare's network, and Ganju
deploys it for you.

**Can I use TypeScript and npm packages?** Yes. `ganju init --ts` sets up
TypeScript, and the CLI bundles your packages. The code runs outside Node, so
packages that need Node's own features, like reading local files, won't work.

**Can I do everything from the CLI?** Almost. The CLI handles actions, the
database, secrets, versions, the bot's instructions and its documents. Channels
are connected in the app.

**What happens if someone changes the actions in the app?** `ganju deploy` stops
and tells you what would be replaced before it publishes.

**How much does it cost?** Ganju Pro is $29 a month, after a 7-day free trial that
asks for a card. It includes 3,000 bot replies and 1 million calls to your own
code each month. See [pricing](/pricing/).

**Is it open source?** Yes, under Apache-2.0. The
[code and more examples](https://github.com/MontoyaAndres/ganju/tree/main/examples)
are on GitHub, and every command is in the [CLI docs](/docs/tools/cli/).

[Start your 7-day free trial →](https://app.ganju.ai)
