# WhatsApp: the bot runs the chats, a person steps in

Goal: Ganju takes the business out of answering by hand. The bot answers
every customer on the business's own WhatsApp number, by what each one
needs. The owner watches the conversations in Ganju and can write to any
customer; the bot then goes quiet in that chat until the owner gives it back
(or the handback hours pass), and the bot can hand a chat over itself when
it needs a person. Ganju replaces the WhatsApp Business app: the business's
existing number moves to its own Meta app (Cloud API), so it is no longer on
the app. Every chat ends up as a record the business owns, with the ad or
button it came from.

## Where we are

- A channel is connected by hand with the business's own Meta app (access
  token, phone number id, app secret, verify token). That takes the number
  off the WhatsApp Business app.
- Per-chat pause: a person takes a chat from the dashboard or by answering
  from it, the bot hands chats off itself when the channel allows it, and the
  chat returns to the bot by button, keyword or timeout.
- The Conversations tab has a reply box for private chats; no assignment or
  live updates yet.
- Live in prod since 2026-12-01 (migration 0101 ran): handoff, reply box,
  WhatsApp alerts, team numbers and origin. Off on every prod channel until
  the owner turns handoff on.
- Already there before: voice notes, debounced bursts, Data tables with CSV
  export, triggers, schedules, `ctx.channels.send` with templates,
  `ctx.customer` signed per private chat, members without per-seat cost.

## Plan

**Decision 2026-12-01: Ganju is where the business answers.** No coexistence
(our own Meta app can't onboard one, section 0) and no paid provider. A
business moves its existing number from the WhatsApp Business app to its own
Meta app and connects it with a token; the owner answers from Ganju. What
was built for coexistence (echoes, the **Connect with Meta** button, history
logging) stays in the code, parked; the button only shows where the Meta app
values are set (none today: removed from dev 2026-12-01, kept in `.env`). It becomes useful again if Ganju is a Tech
Provider: businesses could then move their number without making a Meta app.

| Stage | What | Sections | Done when |
| --- | --- | --- | --- |
| 1 | The owner runs it from Ganju | 2, 5 (phone), 6, 17 | Inbox works on a phone; the owner gets a WhatsApp alert when the bot hands off; a business can move its number by following the guide. |
| 2 | What the business needs on day one | 4, 7, 10, 13 | Source on every record, team reports by message, Sheets and webhook out, eval passing. |
| 3 | Launch on the real number | 11 | The acceptance test passes with the team. |
| 4 | Several people answering | 5 (assign, live, role) | Take, assign and release; live updates; inbox-only role. |
| 5 | The rest | 8, 9, 14 | Deletion on request; channel alerts; disconnect and branding settled. |
| Parked | Coexistence and our own signup | 0, 1, 3, 12 | Picked up if Meta lets a business onboard through its own app, or we become a Tech Provider. |
| Later | Next stage and options | 15, 16 | Decided when needed. |

Rules for every stage:

- Test on the dev channel first; record the result next to each check in
  this file.
- Each change ships with its docs (en/es) and, where the Assistant can set it
  up, the Assistant's prompt and eval.
- Nothing about one customer goes in this repo: names, prices and contract
  terms live outside it.

## 0. Spike on a test number (before building anything)

Validates the shortcut: onboard in coexistence through an existing provider's
Embedded Signup, then use the number from the business's own Meta app.

- [ ] A spare number active on the WhatsApp Business app (recent version, in
      use for some days, as Meta requires) and a test Business portfolio.
- [ ] Onboard it in coexistence through a provider that offers it (360dialog,
      Twilio or similar), scanning the QR from the app. Sync history.
- [ ] Create a Meta app inside the same portfolio, give a system user access
      to the WABA, generate a permanent token with
      `whatsapp_business_messaging` and `whatsapp_business_management`.
- [ ] Subscribe that app to the WABA (`POST /{waba-id}/subscribed_apps`) with
      `messages`, `smb_message_echoes`, `history`, `smb_app_state_sync`.
- [ ] Connect it to a dev Ganju channel the usual way.
- [ ] Check, and write down the answer for each:
  - [ ] the bot answers and the number still works on the app;
  - [ ] a reply typed on the phone arrives as `smb_message_echoes` to our app;
  - [ ] after re-linking WhatsApp Web (up to 4 companions; the Windows app is
        not supported), a reply from Web arrives the same way;
  - [ ] bot replies show up on the phone and on Web;
  - [ ] **after removing the provider's app from the WABA, the number stays
        in coexistence and our app keeps working.** If not, the shortcut is
        dead and customers wait for section 12;
  - [ ] with Meta's own business agent switched on in the app, whether it
        and our bot both answer the same chat (and how to keep it off);
  - [ ] a personal WhatsApp number moved to the Business app keeps its chats.
- [ ] First try without a provider: our own Meta app's Embedded Signup with
      the WhatsApp Business app option, on the dev app, with our own number.
      Built: **Connect with Meta** in the WhatsApp channel form
      (`whatsapp-signup` routes; needs `META_APP_ID`, `META_APP_SECRET`,
      `META_WHATSAPP_SIGNUP_CONFIG_ID` on the API). It trades the code for
      the business token, creates the channel, points the account's webhooks
      at it (`override_callback_uri`) and asks for the contacts and history
      sync (logged as `whatsapp-sync-event`, not imported). Only a number on
      the WhatsApp Business app is accepted; a new number would also need
      registering with a PIN, not built. Twilio's signup
      deletes the app account, so it's out; 360dialog direct is the fallback.
      Result 2026-11-30, dev app "Templates test" (published, own portfolio,
      Meta's 60-day-token signup template): the window ran but never posted
      `WA_EMBEDDED_SIGNUP`, and trading its code failed with "Error
      validating verification code" (subcode 36008). Meta's forum shows the
      same failure for apps onboarding their own portfolio, Tech Providers
      included, with no fix from Meta. Treat our own app as not working
      until Meta says otherwise.
- [ ] Record what Meta bills: bot replies, replies from our inbox (API),
      replies from the app (expected free), templates to the team.

## 1. Receive the team's messages (`smb_message_echoes`)

- [x] Parse `smb_message_echoes` in `handleWhatsappWebhook`: every kind
      counts as the team answering; text and captions are kept, anything else
      is stored as `[audio]`, `[sticker]` and so on. Edits and deletions are
      skipped. Routed by `phone_number_id` like inbound messages.
- [x] The chat is found under any spelling of the number (Mexico 52/521,
      Argentina 54/549, Brazil's ninth digit), and opened under a lock so a
      team reply and a customer message can't open it twice.
- [ ] On the spike number, check whether Meta echoes the app's automatic
      messages (greeting, away, quick replies). If it does, every new chat
      would pause the bot: tell them apart, or have the business turn them
      off.
- [ ] On the spike number, check which spelling `message_echoes[].to` uses
      against the customer's `from`, for a Mexican number if we can.
- [x] Store each as a business-side message on the customer's conversation
      (source `team`, `team: app`), deduped on the wamid. A chat the team
      starts is opened then. Not counted toward the per-customer limit.
- [x] Never run a bot turn for an echo.
- [x] The model sees these messages in history as the business speaking
      ("Written by a person on the business's team").
- [x] Show them in the dashboard conversation, labelled **Team**.
- [ ] Confirm on the spike number whether Meta echoes messages our own app
      sent through the API. Meta's reference only lists messages sent from
      the app or a companion device, so we expect not. Function and trigger
      sends are deduped by wamid already; the bot's own replies are not
      stored with their wamid, so an echo of those would pause the bot.

## 2. Per-conversation pause (the bot goes quiet when a person steps in)

- [x] State on `channel_conversation`: `human_at` (migration 0101), when
      the team last wrote or the bot was paused; null while the bot answers.
      It returns to the bot once `handbackAfterHours` pass. Assigned member
      waits for section 5.
- [x] An echo from the app or Web switches the chat to a person (inbox
      replies once section 5 exists). Inbound customer messages are still
      stored but no turn runs, and no read receipt or typing bubble is sent.
      They're marked, and the bot's history says a person handled them, so
      after the handback it doesn't act on them unless asked again.
- [x] Ways back to the bot:
  - [x] **Pause the bot here** / **Give back to the bot** in the dashboard
        conversation (every platform; `PUT .../conversation/:id/handler`);
  - [x] the keyword sent alone in the chat (`handbackKeyword`, default
        `#bot`, set in channel settings on WhatsApp);
  - [x] automatically after N hours without a team message
        (`handbackAfterHours`, 2 to 48 in the UI, default 12).
- [x] A handoff tool the bot can call (`hand-to-person`, private chats,
      off unless the channel's **Let the bot hand chats to a person** is on):
      it gives the chat to a person, saves the bot's summary and reason on the
      conversation (shown above the thread), and emails the organization's
      admins the summary with a link. The bot's own last message still goes
      out. WhatsApp to the person on duty is section 6.
- [x] Bot instructions can say when to hand off; the docs show how.
- [x] The Assistant knows the setting and how to word the instructions
      (builder prompt); re-run the builder eval against its baseline.
- [x] Debounced batches already buffered when the switch happens are dropped,
      not answered (the runner records them and stays quiet).
- [ ] Bot instructions can say when to hand off (asked for a price, asked
      for a person, intake finished), and the Assistant knows how to set it.
- [x] Metering: team messages never go through a turn, so they aren't
      counted or billed; a silenced customer message isn't either.
      (Handoffs: with the tool.)

## 3. History and contacts sync

- [ ] Handle `history` (up to 6 months of past chats shared at onboarding):
      import into conversations as past messages, without running turns or
      triggers.
- [ ] Handle `smb_app_state_sync` for contact names.
- [ ] Decide what counts against storage and retention for imported history.

## 4. Ad and source attribution

- [x] Parse `referral` on inbound WhatsApp messages (`source_url`,
      `source_id`, `source_type`, `headline`, `ctwa_clid`).
- [x] Store it on the conversation (`metadata.origin`), first touch kept,
      also while a person has the chat.
- [x] A code like `[G-123]` in a private chat's first message is read on any
      platform, without relying on the model.
- [x] The bot gets one line saying where the customer came from; functions
      read `ctx.customer.origin` (MCP passes it with the customer; needs the
      new `@ganju/sdk` in the function's build).
- [x] The dashboard shows it as a tag in the list and a line in the chat.
- [x] Docs (en/es): wa.me links with a code per button and per ad, and
      `ctx.customer.origin` in the functions docs.
- [x] `@ganju/sdk` 0.0.11 published with `ToolCustomerOrigin`; the CLI
      skill (`ctx.md`, SKILL.md) and the Assistant's prompt mention
      `ctx.customer.origin` and `ctx.teamMember` (0.0.12 to publish).
- [ ] Check on dev with a prefilled link, and with a real ad when there is
      one.

## 5. Shared inbox in the dashboard

- [ ] Conversation list with state: bot, waiting for a person, assigned to
      whom, last message, unread.
- [x] Reply box at the bottom of a private conversation, on every platform:
      free text, or on WhatsApp past 24 hours an approved template with its
      variables. Sent like a function's message but not stopped by the
      bot's daily limit or a paused channel; recorded as **Team · member
      name**, and the chat passes to a person. Group chats wait.
- [ ] Take, assign and release a conversation; one owner at a time so nothing
      is answered twice.
- [ ] Live updates (several members on the same chat at once).
- [ ] Messages from the app, Web and the inbox in one thread, labelled.
- [ ] A member role limited to the inbox (no settings, billing or code).
- [ ] Works on phones. Done: a chat opens at its newest message with the
      reply box pinned to the bottom; the list shows each chat's last message
      and a **Needs a person** tag after a handoff; the status line says who
      answers. Left: check on a real phone once deployed.
- [ ] Metering: inbox replies are not assistant replies; Meta bills them as
      service messages (they go through the API).
- [ ] Branding: what a team member sees (domain, name, emails). Today the
      dashboard and trigger emails say Ganju; decide whether the inbox can
      run under the reseller's or the business's name.

## 6. Notify the team on WhatsApp

- [x] **Alert on WhatsApp** on a WhatsApp channel (shown when handoff is
      on): up to 5 personal numbers. A handoff sends each one the customer,
      the summary and the link from the business number: free text inside
      their 24-hour window, otherwise Ganju's `ganju_handoff_alert` utility
      template (es/en), which the owner sends for review with one button.
      The admins' email always goes too.
- [ ] Check on dev: alert inside the window, template approved and alert
      outside it, no template (email only). Needs a second phone: alert
      numbers count as team, and team chats don't hand off.
      2026-12-01: inside the window works (handoff from WhatsApp Web, free
      text arrived on the alert phone). Template sent for review (es, en),
      pending; the outside-window alert waits for approval.
- [ ] On-duty roster by schedule (who gets alerts when).
- [ ] Fallback when the send fails: today the email covers it.
- [ ] End-of-day reminder of open cases, built on schedules.

## 7. Team members talk to the bot

- [x] **Your team** on a WhatsApp channel: team numbers (up to 20); the
      alert numbers count as team. In their private chat the bot is told
      they're staff, the per-customer daily limit and the handoff tool don't
      apply, and no source is recorded.
- [x] Functions get `ctx.teamMember` instead of `ctx.customer`
      (`@ganju/sdk` 0.0.12); the chat isn't scoped to them, so the bot and
      functions see every customer's rows.
- [x] Team chats don't create customer records (no customer scope).
- [x] Checked on dev 2026-12-01 through WhatsApp Web: with the number as
      team, the bot answered a staff request with the project's tables.
- [ ] A team number logs a call through a function.

## 8. Data deletion on request

- [ ] Delete a project's data and conversations on request within 30 days,
      including the export copy that today is kept 90 days.
- [ ] Record that it was done (who, when) without keeping the content.

## 9. Reliability

- [x] Alert the owner when the channel stops working. A send refused for a
      reason only the owner can fix (Meta: token, permission, block,
      unregistered number; not payment or quality limits, which leave replies
      working; Telegram, Slack, Discord: a rejected token)
      flags the channel, from bot replies and from every other send (reply
      box, functions, alerts). The admins get one email (15-minute cron), the
      dashboard shows **Not working** with what to do, and a token can be
      replaced in place (same bot or number). The flag clears on the next
      message that goes out. Not caught: a webhook that stops arriving (no
      send fails); needs a check on Meta's subscription. Not needed for
      now (decided 2026-12-02): it's rare, and with few businesses a customer
      or the owner says so first.
      Checked on dev 2026-12-01: the test number's token expired, the next
      reply flagged the channel within a second, **Not working** showed in
      the list and the panel, the admin email arrived, and pasting a new
      token cleared it; the next reply went out.
      A reply the platform refused is marked not delivered (`notSent:
      "failed"`): tagged in the dashboard, left out of the daily limit, and
      the bot's history says the customer never saw it. Checked on dev the
      same day with the next expired token.
      Review fixes checked on dev 2026-12-02: the box stays on a paused
      channel, one email per problem, a new token is checked for the
      messaging permission and its app subscribed, and the bot answers again.
- [ ] Coexistence numbers are capped at 20 messages per second; check our
      send path respects it.
- [ ] Docs: what the app loses in coexistence (edit, delete for everyone,
      disappearing and view-once messages, live location, broadcast lists).

## 10. Data out

- [ ] Google Sheets: keep a sheet in sync with a table (rows added and
      updated), without the owner writing a function. Today's sheet sync goes
      the other way (a table filled from a sheet); writing out needs Google
      write access.
- [x] Outgoing webhook on insert and update of a table, signed, with
      retries, configurable from the dashboard: already there as a table
      trigger's **Call a webhook**.
- [ ] Read-only access for an outside analyst: a token or member role that
      reads Data and nothing else.
- [ ] A reusable template: the customer record table, its triggers, the team
      report function and the Sheets sync, installable in a new project in
      one step.

## 11. First launch on a real number

- [ ] Move the business's number to its own Meta app (section 17) and
      connect it with a token.
- [ ] Payment method on the business's WhatsApp account (Meta stops service
      messages without one).
- [ ] Own Gemini key on the organization, so replies don't run on our model.
- [ ] Bot instructions, intake questions, handoff rules, record table,
      team list, on-duty roster, templates approved.
- [ ] Acceptance test with the owner: site button with code, price request,
      handoff alert, reply from Ganju on a phone, voice note, handback, team
      report of a closed service and a call, record visible in Sheets and
      received by webhook.

## 12. Become a Meta Tech Provider (our own Embedded Signup)

- [ ] Business verification for the company that owns the Meta app.
- [ ] App review for advanced access to `whatsapp_business_messaging` and
      `whatsapp_business_management`.
- [ ] Embedded Signup configuration with the WhatsApp Business app onboarding
      (coexistence) option enabled.
- [ ] "Connect WhatsApp" in Channels: runs Embedded Signup, exchanges the
      code for a token, registers the number, subscribes our app to the WABA.
- [ ] One app and one webhook for every customer: route events by
      `phone_number_id`/WABA instead of per-channel app secrets and verify
      tokens. Keep the manual connection for customers with their own app.
- [ ] Add our app to a WABA that was onboarded elsewhere (section 0) without
      onboarding it again.
- [ ] Disconnect: unsubscribe our app and leave the number on the app.

## 13. Bot behaviour eval

- [x] `scripts/eval-channel-bot.mjs` with `scripts/golden/channel-bot-intake.json`
      (a made-up tow-truck intake bot): 10 attempts at a price or an arrival
      time, asking for a person, intake all at once and out of order, the
      greeting, and a handback where the team already settled the service.
      Each case is a new customer on a throwaway Telegram channel on dev
      (shared model, handoff on), read back from the database and judged by
      Claude; handoff is checked in the database.
- [x] Baseline `scripts/golden/channel-bot-baseline.json`: 44/45 after the
      handoff tool's description said to hand off right away and not re-ask
      (37/45 before, kept as `channel-bot-before-handoff-fix.json`). The one
      miss: the bot said it was passing the chat on without calling the
      tool. Compare with `--baseline` after prompt or runner changes.
      2026-12-01, with the rule against promising a person without handing
      off and a 16th case (a `[WEB-1]` link code): 46/48. Misses: once the
      bot re-asked what happened instead of handing off, once its emergency
      reply was short but cold. Previous baseline kept as
      `channel-bot-before-promise-rule.json`.
- [ ] Voice notes and bursts of 4 messages answered once, on the dev number
      (by hand).

## 14. Disconnect and branding

- [ ] Disconnect for a number onboarded through the shortcut (section 0):
      unsubscribe our app, remove its access to the WABA, number stays on
      the app; export offered before the channel goes.
- [ ] Emails a customer's team receives (trigger emails, alerts, invites):
      decide whether they can go out under the reseller's or the business's
      name instead of Ganju's.

## 15. Next stage (not needed for the first launch)

- [ ] Google Ads offline conversions: send closed services with the
      customer's phone hashed (enhanced conversions for leads), from a
      schedule, through a scheduled sheet upload or the Google Ads API
      (needs an approved developer token). The record keeps what's needed:
      phone, closed date, amount, source.
- [ ] Follow-ups and review requests after a closed service, with approved
      templates and schedules; opt-out respected.

## 16. Optional: listen alongside Meta's own agent

If Meta's business agent becomes cheaper per reply than our bot, Ganju can
step back to the record and the data out while Meta's agent answers.

- [ ] Receive the conversations Meta's agent handles (standby webhooks) and
      build the same record from them.
- [ ] Hand off from Meta's agent to the team and to our inbox.
- [ ] Compare cost per reply against our bot on the same volume.

## 17. Move an existing WhatsApp Business number to Ganju

- [x] Guide in the WhatsApp channel docs (en/es), "Use the number you already
      have": what changes, back up chats, delete the account in the app to
      free the number, add the same number in the Meta app (code by SMS or
      call, display name review), token, connect, webhook, and **publish the
      Meta app** (an unpublished app gets no real messages).
- [x] Linked from the WhatsApp token form ("How to move it").
- [ ] Check it end to end with a number we own.

## Open questions

- Does Meta send `smb_message_echoes` to a second app on the same WABA, or
  only to the app that onboarded the number?
- Does removing the onboarding provider break coexistence?
- Can a business use Embedded Signup with coexistence from its own app
  without being a Tech Provider?
- Does Meta's free tier of 1,000 service messages per number still apply
  after 2026-10-01? Plan costs without it until a bill says otherwise.
- Meta's per-message rate for Mexico in the MXN rate card (service messages
  cost the same as utility).
