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

The file has four parts: **To launch** (what the first real business needs),
**Later** (features nobody needs yet), **Parked** (coexistence, dropped) and
**Done** (what was built, with its results). Section numbers (§) are kept
from the earlier layout so notes that mention them still point somewhere.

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
- Live in prod since 2026-12-02: a channel that can't send is flagged, the
  admins are emailed once, and the token is replaced in place.
- Already there before: voice notes, debounced bursts, Data tables with CSV
  export, triggers, schedules, `ctx.channels.send` with templates,
  `ctx.customer` signed per private chat, members without per-seat cost.

**Decision 2026-12-01: Ganju is where the business answers.** No coexistence
(our own Meta app can't onboard one, §0) and no paid provider. A business
moves its existing number from the WhatsApp Business app to its own Meta app
and connects it with a token; the owner answers from Ganju. What was built
for coexistence (echoes, the **Connect with Meta** button, history logging)
stays in the code, parked; the button only shows where the Meta app values
are set (none today: removed from dev 2026-12-01, kept in `.env`). It
becomes useful again if Ganju is a Tech Provider: businesses could then move
their number without making a Meta app.

Rules:

- Test on the dev channel first; record the result next to each check in
  this file.
- Each change ships with its docs (en/es) and, where the Assistant can set it
  up, the Assistant's prompt and eval.
- Nothing about one customer goes in this repo: names, prices and contract
  terms live outside it.

## To launch

Everything Ganju needs for the first business is built and in prod. What is
left is checking and the business's own setup.

Decision 2026-12-03: finish §17 end to end, the inbox on a real phone (§5)
and the first business's acceptance test (§11), then onboard the next 3 to 5
businesses by hand with the same §11 list each. Self-serve waits for Tech
Provider (§12).

### Checks on dev

- [x] §6 WhatsApp alert outside the 24-hour window, with the approved
      template, and with no template (email only). Needs a second phone:
      alert numbers count as team, and team chats don't hand off.
      2026-12-01: inside the window works (handoff from WhatsApp Web, free
      text arrived on the alert phone). Template sent for review (es, en),
      approved on dev 2026-12-02. Outside the window: a handoff at 19:42
      UTC sent the alert to a number that last wrote 24 h earlier, no error
      logged; the template alert arrived on the alert phone.
      The dev channel stays set for it (handoff on, alert number saved);
      put it back afterwards.
- [ ] §4 Origin with a prefilled link, and with a real ad when there is one.
      Link done on prod 2026-12-02 (`[WEB-1]` saved as the chat's origin);
      a real ad is left, on hold until a real business runs one (owner's
      call, 2026-12-03).
- [x] §13 Voice notes and bursts of 4 messages answered once, on the dev
      number (by hand). Voice notes pass (dev and prod, 2026-12-02). Burst,
      2026-12-02 from WhatsApp Web: 4 messages got 2 replies. Three arrived
      together and got one reply; the third one sent reached Ganju about 14
      seconds after the others, after the 5-second wait had closed, and got
      its own reply. From a phone the same day: 4 messages, one batch, one
      reply. The late one was WhatsApp Web, not Ganju's wait.
- [x] §7 A team number logs work through a function. Checked on dev
      2026-12-02 with actions deployed by CLI (`guardar-pedido`,
      `reportar-entrega`, a `pedidos` table): an order from WhatsApp Web was
      saved with the phone, platform and user id from the chat (no
      duplicate after the customer confirmed), then the same number as a
      team number reported the delivery; the order turned `entregado` with
      "reportado por" the team member's name from `ctx.teamMember`.
- [ ] §5 The inbox on a real phone. Done: a chat opens at its newest message
      with the reply box pinned to the bottom; the list shows each chat's
      last message and a **Needs a person** tag after a handoff; the status
      line says who answers.
- [ ] §17 The move-your-number guide, end to end, with a number we own.
- [x] §11 rehearsal on dev, 2026-12-03: a made-up marquesita shop built by
      the Assistant recipe from one message (menu and orders tables, total,
      save and delivered actions, email per order, instructions), then run
      on the dev number from WhatsApp Web: order priced right and saved,
      complaint handed off with no made-up promise, inbox reply arrived, bot
      quiet until **Give back to the bot**, a team number marked the order
      delivered. Found: the save action only matched exact menu names, so
      the first real save failed ("Marquesita de Nutella con banano"); the
      Assistant's own test used exact names and passed. Fixed by asking the
      Assistant. Left to owners (decided 2026-12-03): they notice it on a
      first test and ask the Assistant, as here; no rule in its prompt.

- [x] §10 Set a business up in one step: built as a recipe in the
      Assistant's prompt (decided 2026-12-02), not a fixed template. The
      owner asks for it in their words; the Assistant asks what's missing,
      then builds the case table (with phone, status, origin), the action
      that saves a case from ctx.customer, the team report action for
      ctx.teamMember, the bot's instructions with the handoff rule, and an
      email trigger, and tells the owner which switches to turn on in
      Channels. Builder eval case `whatsapp-business`: 3/4 on its own, then
      3/3 in the full run on dev 2026-12-02. Full Assistant eval 40/42
      (`builder-recipe-server.json`; previous `builder-handoff-server.json`
      32/39). Misses: one import kept "frecuente" as text, and one handbook
      run timed out while its notes were still being indexed. Found while
      setting up §7: functions never got the customer's phone, so a case's
      phone came from what the model typed. Added to `ctx.customer` and
      `ctx.teamMember`, on every platform, who the person is in their chat
      app: `platform`, `userId`, `name`, `username` (Telegram, Discord) and
      `phone` (WhatsApp), read from the participant row (`chatPersonOf` in
      utils), `@ganju/sdk` 0.0.13. Slack has no username stored (only the
      `U…` id and display name); a new platform fills `username` by saving
      the handle as the participant's `metadata.username`. `phone` is the
      number as dialled (Mexico's extra 1 dropped, Brazil's ninth digit put
      back; `userId` keeps Meta's id), a placeholder or a handle is never
      given as `name`, and name and username follow the person's latest
      message.

### The first business (§11)

- [ ] Move the business's number to its own Meta app (§17) and connect it
      with a token.
- [ ] Payment method on the business's WhatsApp account (Meta stops service
      messages without one).
- [ ] Own Gemini key on the organization, so replies don't run on our model.
- [ ] Bot instructions, intake questions, handoff rules, record table,
      team list, templates approved.
- [ ] Acceptance test with the owner: site button with code, price request,
      handoff alert, reply from Ganju on a phone, voice note, handback, team
      report of a closed service and a call, record received by webhook.
      2026-12-02, first pass on the number already in prod (handoff turned
      on for it): the bot answered, handed the chat off when asked for a
      person (summary and reason saved), stayed quiet on the next customer
      message, a reply from the dashboard arrived on WhatsApp, and after
      **Give back to the bot** the bot answered again. Left: link with a
      code from a number that never wrote, WhatsApp alert, reply from a
      phone, voice note, team report, webhook.
      Same day, second pass: a `[WEB-1]` message from a number that never
      wrote opened a chat with WEB-1 as its origin (the bot tried to look
      the code up; fixed, the prompt now calls it a tracking tag), and a
      handoff sent the WhatsApp alert to the alert phone inside its 24-hour
      window. Alert template sent for review on this account (es, en).
      Found: without a payment method on the WhatsApp account, messages from
      numbers outside the app's team never reached Ganju and nothing failed
      on our side. Left: reply from a phone, voice note, alert outside the
      window, team report, webhook.
      Voice note: transcribed and answered by the bot. Sent while a person
      had the chat it was saved without words, and the owner has no phone to
      play it on; fixed, it's transcribed for the person too (bot still
      quiet). Checked on dev 2026-12-02: a 9-second audio sent while the
      chat was paused was saved with its words and no bot reply. The
      tracking-tag fix passed the eval's link-code case 3/3.
      Reply at phone width (500 px, desktop Chrome) on prod: the chat opened
      at its newest message, the reply box stayed at the bottom, and the
      reply went out as **Team**. A real phone is still to try. Left: alert
      outside the window (template in review), team report, webhook.

## Later

Not needed for the first business. Picked up when a business asks, or when
one has several people answering.

### Several people answering (§5)

- [x] Conversation list with state: bot, needs a person, with you, with
      someone else; filters All / Unread / Need a person / Mine.
- [x] Unread per member (migration 0103, `channel_conversation_read`):
      a dot when the customer wrote since that member last had the chat
      open; never opened, since the last answer. Opening (and the open
      chat's refresh) marks it read. Checked on dev 2026-12-03: a new
      customer message lit the dot and Sin leer 2; an open chat stays read.
- [x] Search every chat of the channel (`?q=`): name, number (4+ digits),
      or text said in it; up to 50 results, beyond the 200 the list shows.
      Checked on dev 2026-12-03: by text, by number, no match message,
      and the older-chats button hides while searching.
      Review fixes after that (checked on dev 2026-12-03, as support): list answers are
      ordered so an old one can't replace a search; the open chat never
      shows as unread and keeps its holder during a search (`include`
      still honored, row marked `outsideSearch`); read time is the newest
      message shown, not the clock; text search needs 3+ letters, skips
      unsent replies, and refreshes every 30 s instead of 5; a number is
      only looked up when the search is written like one. No index on
      message text yet (pg_trgm) if a channel's search gets slow.
- [x] Take, assign and release a conversation (migration 0102:
      `assigned_user_id`, `assigned_at`); one owner at a time: a reply or a
      take from someone else is refused (409) unless they take it over.
- [x] Live updates: the list and the open chat refresh every 5 seconds
      while the page is in view (no realtime channel yet).
      Checked on dev 2026-12-02: took a chat, passed it to another member
      (the reply box turned into "Diey está atendiendo…" with **Tomarlo**,
      and a reply or a take sent straight to the API got 409), took it
      back, and a message from the phone showed up in the open chat within
      seconds without reloading.
      After review: the chat is claimed in one database step before a reply
      goes out, giving back or passing on someone else's chat also needs a
      take-over, the assignee clears when the bot answers again, late
      refreshes can't land on another chat or undo a change, and the list
      holds the 200 most recent chats. Checked on dev 2026-12-02 through
      the API: take 200, pass 200, then give back, take and reply from
      another member all 409, take-over 200, give back 200. A reply sent
      with the test number's token expired failed cleanly and left the chat
      as it was. Not seen yet: a delivered reply after the claim.
- [x] A member role limited to the inbox: **Support** (`SUPPORT`), picked
      when inviting to a project. The API lets them call only the inbox
      routes (`SUPPORT_ROUTES`: channels list, conversations, messages,
      reply, take/pass/give back, members, WhatsApp templates for the reply
      box, and `/me`); the MCP server, tool approvals and a linked chat
      account need an admin. The dashboard shows them only Channels →
      Conversations. Checked on dev 2026-12-02 with a Support account:
      only Canales in the menu, /data and /tools sent back to Canales, the
      channel opened straight to its conversations with no tabs or setup
      buttons; the inbox routes answered 200 and the project, invitations
      and tokens routes 403; it took a chat, passed it to an admin, took it
      over and gave it back to the bot. Then found: other pages still
      opened (the redirect ran in the browser after the page loaded, and
      organization settings and the organization list weren't covered).
      Now every dashboard page checks on the server first: a support
      member is sent to their project's Canales from any other project
      page, and from organization settings or the organization list when
      support is all they have there. Checked on dev: project home,
      Asistente, Datos, Acciones, Conocimiento, Prompts and the
      organization's Settings all answered with a redirect to Canales; the
      organization list stayed, since that account also owns an
      organization of its own.
      After a second review: taking a chat while the bot is mid-reply
      keeps the assignment; the role is tied to the project it was read
      for (no bounce when switching projects, and the channel list waits
      for it); the list shows the 200 newest chats with **Show older
      chats**, always includes the open or linked chat, and puts chats
      with no message last; support doesn't see "forget" or the models; a
      failed reply only undoes its own claim; removing a member releases
      their chats; and "someone else is answering" shows in the member's
      language. Checked on dev 2026-12-02 as the Support account: a
      channel clicked the instant it appeared opened on its conversations
      with no tabs or setup buttons; `?limit=1` returned the newest chat
      and `&include=` added an older one; take and pass 200, a take or a
      give-back on a teammate's chat 409 with the code the dashboard
      translates ("Alguien más de tu equipo está atendiendo este chat
      ahora", then the chat showed "Diey está atendiendo" with only
      **Tomarlo**). Not exercised: the hidden "forget" button (no chat
      with remembered facts on dev), **Show older chats** past 200, a
      member removed with chats assigned, and the take-during-a-bot-turn
      race.
      2026-12-03: buttons measured on screen (Pasar a… 140×32, Devolver al
      bot 125×35, Tomarlo 80×33 in both places); removing a member who held
      a chat released it (still with a person, held by nobody). A dashboard reply after the claim reached WhatsApp.
      "Forget" for support, checked on dev 2026-12-03: the bot remembered
      a shirt size and pickup time, support sees them with no Olvidar
      button, and the memory route isn't on the support list (403).
      Alert template `ganju_handoff_alert` approved by Meta on prod and
      dev, es and en (read 2026-12-03).
- [x] Metering: inbox replies are not assistant replies; Meta bills them as
      service messages (they go through the API).
      Checked 2026-12-03: only the bot's turns count against the plan's
      messages (`incrementMessageUsage` in the runner); a reply from the
      inbox runs no model and counts nothing. Meta bills the business's own
      WhatsApp account, not us: replies inside the 24-hour window are free,
      and the handoff alert template to a team member who hasn't written in
      24 hours is a paid utility message on that account.
- [ ] Branding: what a team member sees (domain, name, emails). Today the
      dashboard and trigger emails say Ganju; decide whether the inbox can
      run under the reseller's or the business's name.

### Alerts (§6)

- [ ] On-duty roster by schedule (who gets alerts when).
- [ ] Fallback when the WhatsApp alert fails: today the email covers it.
- [ ] End-of-day reminder of open cases, built on schedules.

### Data out (§10)

- [ ] Google Sheets: keep a sheet in sync with a table (rows added and
      updated), without the owner writing a function. Today's sheet sync goes
      the other way (a table filled from a sheet); writing out needs Google
      write access.
- [ ] Read-only access for an outside analyst: a token or member role that
      reads Data and nothing else.

### Data deletion on request (§8)

- [x] Delete a project's data and conversations on request within 30 days,
      including the export copy that today is kept 90 days.
- [x] Record that it was done (who, when) without keeping the content.
      Built 2026-12-03 (migration 0104, `data_erasure`): deleting a project
      or an organization records the ids, then a first pass right away and
      an hourly job (`runErasures`) clear the stored files (knowledge,
      Drive/OneDrive copies, function code, data exports), the assistant's
      drafts, Discord connections and error logs; once the databases are
      purged (7-day grace) their rows, history and bookmark go and the
      record is marked DONE with `completed_at`. Privacy policy (en/es)
      updated. Not torn down, on purpose: WhatsApp and Telegram webhooks
      (a deleted channel's messages get a 404 before their content is
      read; unsubscribing could cut another channel on the same Meta app).
      Deleting a person's account is still blocked in the code.
      Review fixes same day: a failed step keeps the deletion open; it
      stays open a first day, cleaned hourly, for late writes; the
      organization delete checks it removed a row before clearing files;
      a database not emptied 2 days past its grace is written on the
      record (`last_error`, `data-erasure-stuck` log); error-log indexes
      (migration 0105). Done means gone from what we run: Cloudflare's
      own recovery history for an emptied database lasts up to 30 days
      more, now said in the policy.
      Checked on dev 2026-12-03 with a throwaway project `qa-erasure` in
      org "test": its uploaded file was in storage, then deleting the
      project removed the rows, the file ("The specified key does not
      exist") and its error-log row within seconds; the record is PENDING,
      next pass in an hour, as meant for the first day. Left: the record
      reaching DONE after 24 hours (it has no database, so no 7-day wait).

### Reliability (§9)

- [ ] Notice a webhook that stops arriving (no send fails, so nothing is
      flagged): needs a check on Meta's subscription. Not needed for now
      (decided 2026-12-02): it's rare, and with few businesses a customer or
      the owner says so first.

### Branding (§14)

- [ ] Emails a customer's team receives (trigger emails, alerts, invites):
      decide whether they can go out under the reseller's or the business's
      name instead of Ganju's.

### Next stage (§15)

- [ ] Google Ads offline conversions: send closed services with the
      customer's phone hashed (enhanced conversions for leads), from a
      schedule, through a scheduled sheet upload or the Google Ads API
      (needs an approved developer token). The record keeps what's needed:
      phone, closed date, amount, source.
- [ ] Follow-ups and review requests after a closed service, with approved
      templates and schedules; opt-out respected.

## Parked

Coexistence (the number stays on the WhatsApp Business app while Ganju
answers) and our own signup. Dropped 2026-12-01; picked up only if Meta lets
a business onboard through its own app, or Ganju becomes a Tech Provider.

### §0 Spike on a spare number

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
        dead and customers wait for §12;
  - [ ] with Meta's own business agent switched on in the app, whether it
        and our bot both answer the same chat (and how to keep it off);
  - [ ] a personal WhatsApp number moved to the Business app keeps its chats.
- [ ] Our own Meta app's Embedded Signup with the WhatsApp Business app
      option. Tried and failed.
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

### §1 The team's messages from the app (`smb_message_echoes`)

The parsing is built (see Done). These need the spike number:

- [ ] Check whether Meta echoes the app's automatic messages (greeting,
      away, quick replies). If it does, every new chat would pause the bot:
      tell them apart, or have the business turn them off.
- [ ] Check which spelling `message_echoes[].to` uses against the customer's
      `from`, for a Mexican number if we can.
- [ ] Confirm whether Meta echoes messages our own app sent through the API.
      Meta's reference only lists messages sent from the app or a companion
      device, so we expect not. Function and trigger sends are deduped by
      wamid already; the bot's own replies are not stored with their wamid,
      so an echo of those would pause the bot.

### §3 History and contacts sync

- [ ] Handle `history` (up to 6 months of past chats shared at onboarding):
      import into conversations as past messages, without running turns or
      triggers.
- [ ] Handle `smb_app_state_sync` for contact names.
- [ ] Decide what counts against storage and retention for imported history.

### §5, §9, §14 Coexistence leftovers

- [ ] Messages from the app, Web and the inbox in one thread, labelled.
- [ ] Coexistence numbers are capped at 20 messages per second; check our
      send path respects it.
- [ ] Docs: what the app loses in coexistence (edit, delete for everyone,
      disappearing and view-once messages, live location, broadcast lists).
- [ ] Disconnect for a number onboarded through the shortcut (§0):
      unsubscribe our app, remove its access to the WABA, number stays on
      the app; export offered before the channel goes.

### §12 Become a Meta Tech Provider (our own Embedded Signup)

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
- [ ] Add our app to a WABA that was onboarded elsewhere (§0) without
      onboarding it again.
- [ ] Disconnect: unsubscribe our app and leave the number on the app.

### §16 Listen alongside Meta's own agent

If Meta's business agent becomes cheaper per reply than our bot, Ganju can
step back to the record and the data out while Meta's agent answers.

- [ ] Receive the conversations Meta's agent handles (standby webhooks) and
      build the same record from them.
- [ ] Hand off from Meta's agent to the team and to our inbox.
- [ ] Compare cost per reply against our bot on the same volume.

### Open questions (coexistence)

- Does Meta send `smb_message_echoes` to a second app on the same WABA, or
  only to the app that onboarded the number?
- Does removing the onboarding provider break coexistence?
- Can a business use Embedded Signup with coexistence from its own app
  without being a Tech Provider?

## Done

### §1 Receive the team's messages (`smb_message_echoes`)

- [x] Parse `smb_message_echoes` in `handleWhatsappWebhook`: every kind
      counts as the team answering; text and captions are kept, anything else
      is stored as `[audio]`, `[sticker]` and so on. Edits and deletions are
      skipped. Routed by `phone_number_id` like inbound messages.
- [x] The chat is found under any spelling of the number (Mexico 52/521,
      Argentina 54/549, Brazil's ninth digit), and opened under a lock so a
      team reply and a customer message can't open it twice.
- [x] Store each as a business-side message on the customer's conversation
      (source `team`, `team: app`), deduped on the wamid. A chat the team
      starts is opened then. Not counted toward the per-customer limit.
- [x] Never run a bot turn for an echo.
- [x] The model sees these messages in history as the business speaking
      ("Written by a person on the business's team").
- [x] Show them in the dashboard conversation, labelled **Team**.

### §2 Per-conversation pause (the bot goes quiet when a person steps in)

- [x] State on `channel_conversation`: `human_at` (migration 0101), when
      the team last wrote or the bot was paused; null while the bot answers.
      It returns to the bot once `handbackAfterHours` pass.
- [x] An echo from the app or Web, or a reply from the inbox, switches the
      chat to a person. Inbound customer messages are still stored but no
      turn runs, and no read receipt or typing bubble is sent. They're
      marked, and the bot's history says a person handled them, so after the
      handback it doesn't act on them unless asked again.
- [x] Ways back to the bot:
  - [x] **Pause the bot here** / **Give back to the bot** in the dashboard
        conversation (every platform; `PUT .../conversation/:id/handler`);
  - [x] the keyword sent alone in the chat (`handbackKeyword`, default
        `#bot`);
  - [x] automatically after N hours without a team message
        (`handbackAfterHours`, 2 to 48 in the UI, default 12).
- [x] A handoff tool the bot can call (`hand-to-person`, private chats,
      off unless the channel's **Let the bot hand chats to a person** is on):
      it gives the chat to a person, saves the bot's summary and reason on the
      conversation (shown above the thread), and emails the organization's
      admins the summary with a link. The bot's own last message still goes
      out.
- [x] Bot instructions can say when to hand off (asked for a price, asked
      for a person, intake finished); the docs show how.
- [x] The Assistant knows the setting and how to word the instructions
      (builder prompt); builder eval re-run against its baseline.
- [x] Debounced batches already buffered when the switch happens are dropped,
      not answered (the runner records them and stays quiet).
- [x] Metering: team messages never go through a turn, so they aren't
      counted or billed; a silenced customer message isn't either.

### §4 Ad and source attribution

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
- [x] `@ganju/sdk` 0.0.11 and 0.0.12 published with `ToolCustomerOrigin`
      and `ctx.teamMember`; the CLI skill (`ctx.md`, SKILL.md) and the
      Assistant's prompt mention both.

### §5 Reply from the dashboard

- [x] Reply box at the bottom of a private conversation, on every platform:
      free text, or on WhatsApp past 24 hours an approved template with its
      variables. Sent like a function's message but not stopped by the
      bot's daily limit or a paused channel; recorded as **Team · member
      name**, and the chat passes to a person. Group chats wait.

### §6 Notify the team on WhatsApp

- [x] **Alert on WhatsApp** on a WhatsApp channel (shown when handoff is
      on): up to 5 personal numbers. A handoff sends each one the customer,
      the summary and the link from the business number: free text inside
      their 24-hour window, otherwise Ganju's `ganju_handoff_alert` utility
      template (es/en), which the owner sends for review with one button.
      The admins' email always goes too.

### §7 Team members talk to the bot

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

### §9 Reliability

- [x] Alert the owner when the channel stops working. A send refused for a
      reason only the owner can fix (Meta: token, permission, block,
      unregistered number; not payment or quality limits, which leave replies
      working; Telegram, Slack, Discord: a rejected token) flags the channel,
      from bot replies and from every other send (reply box, functions,
      alerts). The admins get one email (15-minute cron), the dashboard shows
      **Not working** with what to do, and a token can be replaced in place
      (same bot or number). The flag clears on the next message that goes
      out.
      Checked on dev 2026-12-01: the test number's token expired, the next
      reply flagged the channel within a second, **Not working** showed in
      the list and the panel, the admin email arrived, and pasting a new
      token cleared it; the next reply went out.
- [x] A reply the platform refused is marked not delivered (`notSent:
      "failed"`): tagged in the dashboard, left out of the daily limit, and
      the bot's history says the customer never saw it. Checked on dev
      2026-12-01 with the next expired token.
- [x] Review fixes checked on dev 2026-12-02: the box stays on a paused
      channel, one email per problem, a new token is checked for the
      messaging permission and its app subscribed, and the bot answers again.

### §10 Data out

- [x] Outgoing webhook on insert and update of a table, signed, with
      retries, configurable from the dashboard: already there as a table
      trigger's **Call a webhook**.

### §13 Bot behaviour eval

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
      2026-12-02, with the tracking-tag line and a stricter link-code case
      (the bot must not mention the code): 47/48. The one miss: once the bot
      re-asked what happened instead of handing off on the all-at-once
      intake. Previous baseline kept as `channel-bot-before-tracking-tag.json`.

### §17 Move an existing WhatsApp Business number to Ganju

- [x] Guide in the WhatsApp channel docs (en/es), "Use the number you already
      have": what changes, back up chats, delete the account in the app to
      free the number, add the same number in the Meta app (code by SMS or
      call, display name review), token, connect, webhook, and **publish the
      Meta app** (an unpublished app gets no real messages).
- [x] Linked from the WhatsApp token form ("How to move it").

## Open questions

- Does Meta's free tier of 1,000 service messages per number still apply
  after 2026-10-01? Plan costs without it until a bill says otherwise.
- Meta's per-message rate for Mexico in the MXN rate card (service messages
  cost the same as utility).
