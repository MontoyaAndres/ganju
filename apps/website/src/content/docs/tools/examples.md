---
title: Examples
description: Seven ready-to-deploy function projects (weather, GitHub issues, team notes, calendar free time, an emailed news digest, a support desk that confirms refunds and a restaurant's order desk on the project's database), each showing one thing you can copy into your own tools.
order: 38
updated: 2027-01-02
---

Seven small projects you can deploy with the [CLI](/docs/tools/cli/) as they
are, then change into your own tools. Each is a `ganju.json` and a few short
TypeScript files. The first five each add one host capability to what the one
before used. The sixth shows how a tool tells the platform what it does, so the
ones that can't be undone are confirmed before they run. The seventh works on
the project's [database](/docs/data/), with triggers that message the kitchen
and the customer.

They are for developers. If you'd rather describe what your bot should do, the
[Assistant](/docs/assistant/) writes functions like these for you.

They live in the [`examples/`](https://github.com/MontoyaAndres/ganju/tree/main/examples)
folder of the Ganju repository.

| Example | Tools | Shows you | Setup |
| --- | --- | --- | --- |
| [Weather](#weather) | `current-weather`, `weather-forecast` | `fetch` and allowed hosts | None |
| [GitHub issues](#github-issues) | `github-list-issues`, `github-create-issue` | `ctx.secret` | A GitHub token |
| [Team notes](#team-notes) | `save-note`, `list-notes`, `read-note`, `find-notes`, `delete-note` | `ctx.resources` | None |
| [Calendar free time](#calendar-free-time) | `find-free-time` | `ctx.connection` | Google Calendar connected |
| [News digest](#news-digest) | `hn-top-stories`, `email-hn-digest` | `ctx.resources.create` + `ctx.sendFile` | Gmail connected |
| [Order desk](#order-desk) | `order-lookup`, `order-add-note`, `order-refund` | `annotations` + confirming sensitive actions | None |
| [Restaurant orders](#restaurant-orders) | `place-order`, `sales-report`, `notify-kitchen`, `tell-customer` | `ctx.data`, saved queries, triggers + `ctx.channels` | A database, and a Telegram channel for the kitchen |

## Before you start

You need Node 20 or newer, and a project on **Pro** or **Enterprise**, where
[Functions](/docs/tools/functions/) are available.

```bash
npm install -g @ganju/cli
ganju login

git clone https://github.com/MontoyaAndres/ganju.git
cd ganju/examples/weather
ganju link       # choose the organization and project to deploy to
```

Every example works the same way from here: `ganju build --strict` to check
it, `ganju test` to run a tool once without publishing it, `ganju deploy` to
make it live, and `ganju logs` to see the calls your bot makes.

A deploy replaces the project's whole set of functions with the example's, so
use a project for trying things, not one your customers use. If the project's
functions were made in the app, `ganju deploy` says so and asks before
replacing them.

`ganju link` fills in `organizationId`, `projectId` and `artifact` in
`ganju.json`. The copies in the repository leave them out so they work for
anyone. Run `npm install` in an example if you want `ctx` to autocomplete in
your editor. The build doesn't need it.

Each example is laid out the same way:

```
ganju.json         the tools, their schemas, and what the code may reach
src/<tool>.ts      one file per tool, default-exporting defineTool(...)
src/lib/*.ts       helpers the tools share
```

## Weather

Current conditions and a forecast for any city, from
[Open-Meteo](https://open-meteo.com). No account and no key, so it's the one
to deploy first.

```bash
ganju test current-weather --input '{"city":"Bogotá"}'
ganju test weather-forecast --input '{"city":"Lisbon","days":5}'
ganju deploy
```

Then ask your assistant *"Do I need an umbrella in Lisbon this week?"*

**The tool is ordinary `fetch`.** The only Ganju code is `defineTool` and
`ctx.log`:

```ts
// src/currentWeather.ts
export default defineTool<{ city: string }>(async (input, ctx) => {
  const place = await findPlace(input.city.trim());
  ctx.log(`${input.city} → ${place.name}`);

  const { current } = await fetchForecast(place, 1);

  return {
    place: place.name,
    ...(place.country ? { country: place.country } : {}),
    conditions: describe(current.weather_code),
    temperatureC: current.temperature_2m
    // …
  };
});
```

**What to notice**

- **`allowedHosts` is what lets `fetch` out.** Every request leaves through the
  platform, which checks the host first. One entry, `open-meteo.com`, covers
  both `api.open-meteo.com` and `geocoding-api.open-meteo.com`, because an
  entry allows its subdomains too.
- **The schema limits the input before your code runs.** `days` is declared
  with `"minimum": 1, "maximum": 7`, so a request for 30 days is refused
  and never reaches the handler.
- **Leave missing fields out rather than setting them to `null`.** An output
  schema has no nullable type, so a `null` in a `string` field fails the whole
  call. `country` is left out when the geocoder doesn't have one.

## GitHub issues

List and open issues in your repositories, so an assistant can check whether a
bug is already reported before filing it.

Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new)
with **Issues: Read and write** on only the repositories you want reachable, and
store it as a secret:

```bash
read -s GANJU_SECRET_VALUE && export GANJU_SECRET_VALUE
ganju secret set GITHUB_TOKEN
unset GANJU_SECRET_VALUE

ganju test github-list-issues --input '{"repo":"your-org/your-repo","limit":5}'
ganju deploy
```

**The token is read at call time, never stored with the code:**

```ts
// src/lib/github.ts
const token = await ctx.secret('GITHUB_TOKEN');

const response = await fetch(`https://api.github.com${path}`, {
  headers: {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'user-agent': 'ganju-example-github-issues'
  }
});
```

**What to notice**

- **Secrets stay out of the repository.** The token isn't in the code, in
  `ganju.json` or in the bundle. Rotating it is one `ganju secret set` and
  takes effect on the next call, without a redeploy.
- **The schema can check more than types.** `repo` has a `pattern` for
  `owner/name`, `state` is an `enum` of `open`, `closed` and `all`, and `labels`
  is an `array` of strings.
- **Error messages should say what to do next.** A 401 tells the model the
  token needs resetting, and a 404 says the repository is wrong or out of the
  token's reach. The model can pass that on instead of guessing.
- **Mark what writes, and let the platform ask.** `github-create-issue` is
  annotated `destructiveHint: true`: it posts where other people see it. With
  [Confirm sensitive actions](/docs/settings/#confirm-sensitive-actions) on, the
  person is asked before an issue is filed. Its description only tells the
  model to check for a duplicate first. The [order desk](#order-desk) shows the
  pattern in full.

`ganju test` uses the real secret, so testing `github-create-issue` opens a real
issue. Use a scratch repository.

## Team notes

A notebook your assistant can write to and search. Say *"note that the
release moved to Thursday"* in Slack, then ask *"when's the release?"* from
Claude a week later.

```bash
ganju test save-note --input '{"title":"Release checklist","body":"1. Tag\n2. Build\n3. Deploy"}'
ganju test find-notes --input '{"query":"how do we ship"}'
ganju deploy
```

It uses all five `ctx.resources` methods, one per tool:

| Tool | Method |
| --- | --- |
| `save-note` | `ctx.resources.create({ …, index: true })` |
| `list-notes` | `ctx.resources.list()` |
| `read-note` | `ctx.resources.read(uri)` |
| `find-notes` | `ctx.resources.search(query)` |
| `delete-note` | `ctx.resources.delete(uri)` |

```ts
// src/saveNote.ts
const saved = await ctx.resources.create({
  title,
  uri: noteUri(title), // resource://notes/release-checklist
  content: markdown,
  mimeType: 'text/markdown',
  index: true
});

return { uri: saved.uri, created: saved.created, indexed: saved.indexed };
```

**What to notice**

- **A stable uri makes saving idempotent.** Each note lives at
  `resource://notes/<slug-of-title>`, so saving under an existing title replaces
  the note, and `created: false` says so. The shared prefix is also how
  `list-notes` and `find-notes` pick notes out from uploads and crawled pages.
- **`index: true` is a deliberate choice.** What a tool writes isn't searchable
  unless it asks to be. Here it does, so the notes show up in `find-notes` and
  in the assistant's own [knowledge search](/docs/resources/). Indexing takes
  a few seconds and counts toward your plan's storage.
- **Search returns passages, not documents.** One note can match more than
  once, so `find-notes` keeps the best-scoring passage per note.
- **`resourceAccess: "own"` limits what can be deleted.** `delete-note` can
  only remove what a tool wrote, never a file someone uploaded, whatever uri
  it's given.

This one calls no outside hosts. Its `allowedHosts` is `["none"]`, so
it can't reach any. If you extend it to fetch something, put that host there
instead. Don't leave the list empty: that means any public host.

## Calendar free time

Finds the open slots on a day of your Google Calendar that fit a meeting,
within working hours. It can answer *"When am I free Tuesday for an hour?"*
or suggest times to someone.

Connect **Google Calendar** on the project's **Tools** page, then:

```bash
ganju test find-free-time --input '{"date":"2026-09-21","durationMinutes":60}'
ganju deploy
```

```json
{
  "date": "2026-09-21",
  "timeZone": "America/Bogota",
  "busy": [{ "start": "10:00", "end": "11:30" }, { "start": "13:00", "end": "14:15" }],
  "free": [
    { "start": "09:00", "end": "10:00", "minutes": 60 },
    { "start": "11:30", "end": "13:00", "minutes": 90 },
    { "start": "14:15", "end": "17:00", "minutes": 165 }
  ]
}
```

**The connection is one line:**

```ts
// src/lib/google.ts
const { accessToken } = await ctx.connection('google-calendar');

const response = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
  headers: { authorization: `Bearer ${accessToken}` }
});
```

**What to notice**

- **The platform handles OAuth.** `ctx.connection` returns a short-lived
  access token and refreshes it as needed. The refresh token never reaches
  your code.
- **`connections` works like a permission.** `ganju.json` declares
  `"connections": ["google-calendar"]`. Without it the call is refused, even
  with the account connected, so a script can't reach accounts it didn't
  declare.
- **Ask for as little as the task needs.** The tool uses Google's free/busy
  endpoint, which returns times only. No event titles or attendees reach the
  conversation.
- **Time zones work without a library.** `src/lib/time.ts` uses `Intl` to turn
  "9:00 in the calendar's time zone" into an exact time, correct on the days
  the clocks change.

## News digest

The Hacker News front page, in the chat or emailed to someone with the list
attached as a Markdown file.

Connect **Gmail** on the project's **Tools** page, then:

```bash
ganju test hn-top-stories --input '{"limit":5}'
ganju test email-hn-digest --input '{"to":"you@example.com","limit":5}'
ganju deploy
```

The second test sends a real email, so send it to yourself.

**Make the file first, then send it:**

```ts
// src/emailDigest.ts
const saved = await ctx.resources.create({
  title: `Hacker News digest — ${date}`,
  uri: `resource://news-digest/${date}`,
  fileName: `hacker-news-${date}.md`,
  mimeType: 'text/markdown',
  content: toMarkdown(stories, date)
});

await ctx.sendFile({
  to: 'gmail',
  uris: [saved.uri],
  message: { to: input.to, subject: `Hacker News digest — ${date}`, body }
});
```

**What to notice**

- **`sendFile` takes uris, never bytes.** The platform reads the file from
  storage and attaches it, so the same call can send a 40MB PDF your code
  could never hold. Swap `to: 'gmail'` for `'outlook'` or `'slack'` to deliver
  somewhere else.
- **Sending needs a declared connection too.** Sending as an account takes the
  same permission as holding its token, so `google-gmail` is in
  `connections`.
- **One uri per day keeps storage from piling up.** Running the tool twice in a
  day replaces the morning's file.
- **Keep the number of requests bounded.** Each story is its own request, made
  in parallel. `limit` stops at 15 because every `fetch` counts toward the
  project's outbound request budget.

## Order desk

A small store's support desk: look up an order, leave an internal note on it,
refund it. Nothing to connect: the orders are sample data in the code, and
notes and refunds are saved on the project. What it's for is the refund, which
asks the person first without the code or the descriptions ever mentioning it.

```bash
ganju build --strict
ganju test order-lookup --input '{"orderId":"A-1001"}'
ganju deploy
```

Then turn on **Confirm sensitive actions** in **Settings → Organization** and
ask *"Order A-1001 arrived with a chipped mug, can you refund that mug?"*

**One tool for each answer to "what does it do?":**

```json
// ganju.json (abridged)
{ "name": "order-lookup",   "annotations": { "readOnlyHint": true } },
{ "name": "order-add-note", "annotations": { "readOnlyHint": false, "destructiveHint": false } },
{ "name": "order-refund",   "annotations": { "readOnlyHint": false, "destructiveHint": true } }
```

With the switch on, the lookup and the note run straight away. The refund
doesn't run until the person says yes:

- **In a channel** (WhatsApp, Instagram, Messenger, Telegram, Slack,
  Discord), the bot holds the call
  and asks in the chat, showing under its question exactly what a yes runs:

  ```
  ⏳ Refund an order
  - orderId: A-1001
  - amount: 14
  - reason: one mug arrived chipped
  ```

  A yes from the same person within 30 minutes runs that stored call, not a
  new one the model writes. Anything else drops it.
- **In an MCP client** (Claude, Cursor), the first call comes back *not run
  yet* with a one-time token. The assistant asks in its own chat, and on a yes
  calls again with the token, which works once, for those exact arguments,
  within 10 minutes.

**What to notice**

- **Annotations are the whole mechanism.** Nothing in `src/orderRefund.ts`
  checks for a confirmation; by the time it runs, the person has said yes.
- **Leave "confirm first" out of the description.** The platform asks, and a
  model told to ask as well asks twice.
- **A tool with no annotations is confirmed every time.** By the MCP defaults,
  a tool that doesn't say it only reads may change things, lookups included.
  `ganju build` warns about it, and `--strict` fails on it.
- **`ganju test` doesn't ask.** It runs the tool directly, so testing
  `order-refund` records a real refund on the sample order.

## Restaurant orders

A restaurant's order desk on the project's own [database](/docs/data/). The
menu, orders and their lines are rows in Data, so the app, the Assistant and
these functions all read the same numbers. It's the `data-orders` folder.

| Tool | What it does | `data` |
| --- | --- | --- |
| `place-order` | Saves an order and its lines and takes the dishes out of stock, all or nothing | `write`, three tables |
| `sales-report` | Units and revenue per dish for a period, from a saved query | `read` |
| `notify-kitchen` | Posts each new order to the staff's chat; run by a trigger only | `write`, three tables |
| `tell-customer` | Tells the customer their order is ready; run by a trigger only | `read`, `orders` |

The tables and the saved query live in `ganju.data.json`, beside the code:

```bash
ganju link
ganju data create
ganju data schema push
ganju data insert menu --input '[{"name":"Margherita","price":28000,"stock":10},{"name":"Hawaiana","price":30000,"stock":2}]'
ganju build --strict
ganju test place-order --input '{"customer":"Ana","items":[{"dish":"Margherita","quantity":2}]}'
ganju secret set KITCHEN_CHANNEL_ID   # the Telegram channel's id, from the app
ganju secret set KITCHEN_CHAT_ID      # the staff group's chat id
ganju deploy
```

Then ask *"Two Hawaianas and one Margherita for Ana"*, and then *"and three
more Hawaianas"*: the second is refused, since two were left.

**One write for one order:**

```ts
// src/placeOrder.ts (abridged)
const { results } = await ctx.data.write([
  { op: 'insert', table: 'orders', values: { customer: input.customer, total } },
  // a line per dish, pointing at the order inserted first
  { op: 'insert', table: 'order_lines', values: { order: { $ref: 0 }, dish: dish.id, quantity, price } },
  // and a stock decrement per dish, guarded so stock never goes below zero
  {
    op: 'update',
    table: 'menu',
    id: dish.id,
    set: { stock: { decrement: quantity } },
    where: { stock: { gte: quantity } }
  }
]);
```

**What to notice**

- **`ctx.data` needs no setup.** Every function of a project with a database
  gets it. Calls follow the same rules as the [Data API](/docs/data-api/), and
  each change is recorded as the function that made it.
- **All or nothing.** If one dish is short, the guard fails and the whole order
  is refused with how many are left. Nothing is half-saved.
- **A saved query instead of SQL.** `sales_by_dish` is a `SELECT` saved with
  the tables, and `ctx.data.run` runs it by name. A function never sends SQL.
- **`data` in `ganju.json` narrows a function.** `sales-report` can only read;
  `place-order` reaches only its three tables. The platform enforces it, whatever
  the code does with the model's input.
- **Triggers are deployed with the code.** `"triggers"` in `ganju.json` runs
  `notify-kitchen` on each new order, `tell-customer` when an order's status
  changes to `ready`, and messages the customer when an order is still
  `pending` 30 minutes after it was placed.
- **Functions only triggers run.** `notify-kitchen` and `tell-customer` have
  `"expose": false`, so the bot never sees them and they don't count toward its
  tools, and `"channels": true`, so they can message through
  `ctx.channels`.

More on all of this in [Data from functions](/docs/data/functions/) and
[Triggers](/docs/data/triggers/).

## Make it yours

The quickest way to write a new tool is to copy the example closest to it:

1. **Copy the folder** and run `ganju link` in it.
2. **Rename the tool** in `ganju.json`. The router is generated from the
   manifest, so the name only lives there.
3. **Rewrite the description.** It's how the model decides when to call the
   tool, so say *when* to use it, not only what it does.
4. **Set `annotations`.** `readOnlyHint: true` if it only reads,
   `destructiveHint: false` if its changes can be undone, `destructiveHint:
   true` if it sends, deletes, spends or can't be undone. `ganju build`
   tells you what's missing.
5. **List exactly the hosts and connections you need.** Anything else is
   refused when the tool runs.
6. **`ganju test` until it passes, then `ganju deploy`.** If a deploy goes
   wrong, `ganju rollback` puts the previous version back.

## Next

- **[`ganju` CLI](/docs/tools/cli/)**: every command these examples use,
  and deploying from CI.
- **[Functions](/docs/tools/functions/)**: the full `ctx` reference, settings
  and limits.
- **[Agent skill](/docs/tools/agent-skill/)**: let a coding agent adapt these
  examples for you.
