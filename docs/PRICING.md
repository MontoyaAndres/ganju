# Pricing math

Worked cost model for Pro, its 7-day trial, and Enterprise, in plain numbers. The "Plans" summary in [TASKS.md](../TASKS.md) follows these numbers; the plan limits and prices themselves live in `PLAN_LIMITS`, the `TRIAL_*` and `PRICING_*` constants in [constants.ts](../packages/utils/src/constants.ts), which win if anything here disagrees.

## Part 1 — What things actually cost us

### Verified rates (checked August 2026)

| What | Rate |
|---|---|
| Workers Paid (`apps/api` + `apps/mcp`) | **$5/mo**, includes 10M requests + 30M CPU-ms |
| Workers for Platforms | **$25/mo**, includes **1,000 scripts** + 20M requests + 60M CPU-ms |
| Extra user script | **$0.02 per script per month** |
| Extra requests | **$0.30 per million** |
| Extra CPU | **$0.02 per million CPU-ms** |
| R2 file storage | $0.015 per GB per month |
| **Gemini 3.1 Flash-Lite** (our `DEFAULT_LLM_MODEL`) | **$0.25 per M input · $1.50 per M output** |

One Cloudflare detail worth knowing: they charge **one request** for the whole chain (dispatch worker → user worker → outbound worker). Only CPU is counted across all three. So a custom tool call is one request, not three.

### Measured from our own database (re-measured 13 Aug 2026)

Queried against `channel_message` — **2,356 assistant turns**, 26 Jun – 14 Aug. The
first pass had 137 turns; this is 17× that.

| | avg | p50 | p90 | max |
|---|---|---|---|---|
| Input tokens/turn | 1,118 | 826 | 957 | 76,094 |
| Output tokens/turn | 44 | | | |
| **Cost/turn** | **$0.00035** | | | |

**The caveat got worse, not better.** The extra volume is not more representative — it's *less*. 2,317 of the 2,356 turns come from a single 5-tool artifact, most of them generated in one sitting to push a counter past a billing threshold. That collapsed the distribution: p50 and p90 used to sit at 577 and 8,479, and now sit at 826 and 957, because almost every turn is the same shape.

So read the aggregate row as "one artifact's behaviour," not "our traffic." What the larger sample *does* buy is a much firmer per-tool-count breakdown below, since the effect it measures is structural rather than behavioural. Genuine production traffic is still unmeasured.

### Postgres — real numbers (Neon Launch, Aug 2026)

| What | Rate |
|---|---|
| Neon storage | **$0.35 per GB-month** (from the bill: `$0.09 ÷ 0.26` and `$0.94 ÷ 2.69`) |
| Neon compute | ~$0.106 per compute-hour — 29.68 hours billed at $3.15 |
| Current total | **$19 Launch base + $4.18 usage ≈ $23/mo** |

Two things this replaced: the ~$50/mo instance estimate (too high) and the ~$0.50/GB pgvector figure (far too low — see Part 2.5).

A note on the bill: **child branches held 2.69 GB against the root branch's 0.26 GB** — 10× the storage, and it's dev/preview branches rather than customer data. Pruning them is the cheapest line item available.

### Project data — SQLite Durable Objects (checked October 2026)

Each project database is one SQLite-backed Durable Object in apps/data. Cloudflare bills them on Workers Paid; the included amounts are per account, shared by every database we host, not per customer.

| What | Included per month | Then |
|---|---|---|
| Storage | 5 GB-month | **$0.20 per GB-month** |
| Rows written | 50M | **$1.00 per million** |
| Rows read | 25B | **$0.001 per million** |
| Requests | 1M | $0.15 per million |
| Duration | 400,000 GB-s | $12.50 per million GB-s |

Recheck these before setting a price. Rows written are the line that matters: a write also updates every index on the table and the row history, so one insert is several rows written. Rows read are a thousand times cheaper and round to zero for any normal use.

**Measured, so far only on dev.** Our counters match Cloudflare's analytics: on 2026-11-05 a known load in a test database (a table created, 300 rows imported, 10 unindexed queries, the table dropped) moved ours by 551,473 rows read, 919 written and 26 calls, and Cloudflare's by 551,546, 919 and 26 (`scripts/reconcile-data-usage.mjs`). The heaviest test database (40 MB; 6.8M rows read and 0.95M written in a month, mostly seeding a 50,000-row table and rebuilding it) would cost about **$0.97** at the rates above if nothing were included, $0.95 of it rows written. Our estimate for a busy restaurant (10,000 orders a month, 50 MB) is well under $0.25. Real customer traffic is still unmeasured.

### The project assistant — Claude Sonnet 5.5 since 2026-11-23 (measured on Opus 5.5, November 2026)

The Assistant tab runs on `claude-sonnet-5-5` through our own Anthropic key ([MODELS.md](MODELS.md)), and is the one place where a customer's request costs us dollars rather than fractions of a cent. So it isn't bundled: it is measured in **credits**, one per $0.01 of model cost at Anthropic's list price for the model that ran (the `PRICES` table in [`builder/llm.ts`](../apps/api/src/controllers/builder/llm.ts)), computed from each response's usage and stored on its `builder_message` row.

**Measured with the eval** (`scripts/eval-builder.mjs --server` on dev, 2026-11-11, baseline in [`scripts/golden/builder-phase7-server.json`](../scripts/golden/builder-phase7-server.json)): ten typical owner requests, three runs each, each carried through planning, building, applying and testing.

| | per request |
|---|---|
| Credits | **22.9 avg** (about $0.23), 42 max |
| Model calls | 10.7 |
| Owner turns | 3.1 |

These numbers are from Opus 5.5. Sonnet 5.5 costs half per token ($2/$10 per M, cache reads $0.10), so with the same steps a request costs about half the credits. Measured on Sonnet 5.5 on 2026-12-19 (13 cases, 26 runs, `scripts/golden/builder-sonnet-5-5-server.json`): 11.5 credits avg, 24.7 max.

Range by request: a new action with its table 29–42 credits (stock, orders, bookings, opening hours, a spreadsheet import), a change to an action about 20, a knowledge or menu change 12–18, a polite "that can't run on a schedule" 10–20, and answers that change nothing (a request it can't do, explaining a broken action) about 5–8. That is what the prompt's estimate to the owner is built on (on Sonnet 5.5: 15 to 35 for a new action, under 10 for knowledge or a small fix; on another model the prompt scales them by its price).

**Caching carries it.** Across the 30 runs, 6.5M tokens were read from the cache against 824 uncached input tokens and 335k cache writes; output (188k tokens) was about half the cost. Without the stable cached prefix (a system prompt with nothing per project in it, and the tools), every one of the ~11 calls per request would pay full input price on the instructions and the SDK types again.

One thing the stored numbers can't do: `builder_message.cache_write_tokens` holds 1-hour and 5-minute cache writes together, which are priced differently (on Sonnet 5.5, $4 and $2.50 per M). `cost_micros` is computed from the split before it is merged, so it is right; re-pricing a period from the token columns alone can only bracket it.

### Estimates still to confirm

| What | Estimate | Note |
|---|---|---|
| Containers (resource-handler) | ~$20/mo | Sleeps when idle, so usage-shaped. |
| Embedding API (ingest) | unmeasured | `gemini-embedding-001`, a **one-time** cost per GB ingested rather than recurring. At ~250M tokens per GB of text it could rival a month of storage for the same GB. Worth pricing before assuming storage is the whole story. |

## Part 2 — The five things worth knowing

**1. User scripts are basically free.**

1,000 scripts come with the $25 base, extras are 2 cents each per month:

| Customers with custom code | Script cost/month |
|---|---|
| 1,000 | $0 (included) |
| 5,000 | $80 |
| 10,000 | $180 |

**$0.02 per customer.** There is no meaningful per-artifact monthly floor, so **"unlimited projects" on Pro is safe.** Meter storage and inference instead.

**2. We're already on the cheapest sensible model.**

`DEFAULT_LLM_MODEL = 'gemini-3.1-flash-lite'` ([constants.ts:562](../packages/utils/src/constants.ts#L562)) — Google's "most cost-efficient GA model, optimized for high-volume agentic tasks." ~4× cheaper than Claude Haiku, half of Gemini 3 Flash.

The guidance is **don't upgrade it**, not "go cheaper." Moving the shared key to Gemini 3 Flash doubles every number below; to a Sonnet-class model, roughly 15×'s them.

**3. ⚠️ Tool count is the real cost driver — and this plan increases tool count.**

The most important thing the measurement turned up:

| Tools on the artifact | Turns | Avg input tokens | Cost/turn |
|---|---|---|---|
| 5 | 2,317 | 937 | ~$0.0003 |
| 6 | 3 | 4,161 | ~$0.0012 |
| **12** | **36** | **12,526** | **~$0.0036** |

**2.4× the tools produced 13× the input tokens.** Every tool's JSON schema is re-sent on every model call, and a turn makes ~3 calls.

This is the number worth trusting from the re-measure. The 5-tool row went from 100 turns to 2,317 and its average moved only 1,103 → 937; the 12-tool row barely moved at all. The ratio held — 11.9× before, 13.4× now — on 17× the data. It's a structural property of how tool schemas are serialised, not an artefact of who was chatting. Extrapolating:

| Tools | Est. input/turn | Est. cost/turn | 1,000 turns |
|---|---|---|---|
| 12 | 13k | $0.004 | $4 |
| 40 | ~40k | $0.011 | $11 |
| 80 | ~80k | $0.021 | $21 |

This is the "tool-list explosion" risk that custom tools were expected to bring, now measured rather than theoretical. Custom tools invite exactly this growth. **Mitigation: cap the number of tools exposed to a channel (~40).** It bounds our cost per turn *and* improves the agent's tool selection, which degrades badly past a few dozen options anyway. MCP-client traffic doesn't need the cap — that token cost lands on the customer's own model.

**Planning number used below: $0.004/turn** — the 12-tool artifact's real cost, not the $0.00035 average, because artifacts that install custom tools will be tool-rich. The re-measure put that row at **$0.0036**, so the planning figure stands with ~10% headroom. Every worked example in Part 5 still uses $0.004.

**4. Inference still dominates compute — by ~1,700×.**

| Thing | Our cost |
|---|---|
| 1 custom tool call (100ms CPU) | $0.0000023 |
| 1,000,000 tool calls | ~$2.30 |
| 1 channel turn | ~$0.004 |
| 1,000 channel turns | ~**$4** |

Be relaxed about tool calls. Be careful about who pays for inference — and about how many tool schemas ride along on every turn.

**5. Embedded content costs several times what it looks like — originally ~13×, now ~7×.**

The billed unit is `sum(octet_length(chunk.content))` — chunk text, written by [embedding.ts](../apps/api/src/utils/embedding.ts). But storing that text also stores a `halfvec` and its HNSW index entry, and **that overhead is fixed per chunk regardless of how little text the chunk holds.**

The table below is the original 3072-dimension measurement, kept because it's what motivated the change. **The embedding is now 1536 dimensions and the current figure is ~6.9× / ~$2.41 per GB** — see the shipped note at the end of this section.

Measured on 8,960 real chunks (12.48 MB of content occupying 161 MB, with 7 dead tuples — so this is steady state, not bloat):

| | Per chunk | Share |
|---|---|---|
| Content (heap) | 1,324 B | 7% |
| **TOAST — the vector** | **11,761 B** | **62%** |
| **HNSW index** | **5,258 B** | **29%** |
| Other indexes | 88 B | <1% |
| **Total** | **~18.4 KB** for ~1.5 KB of text | **12.9×** |

The vector is 3072 × 2 = 6,144 bytes, but TOAST nearly doubles it: a chunk row exceeds the 8 KB page limit, so the vector goes external, and with content p90 at 2,165 bytes many chunk texts get TOASTed too.

**At 3072 dimensions a billed GB cost `12.9 × $0.35` ≈ $4.51/GB-month.** The original $0.50/GB rate — documented as "at cost" — was 9× under.

Both terms are attackable, since expansion ≈ `(fixed + content) ÷ content`. The first row is where we started, the second is where we are:

| Change | Expansion | Cost/GB |
|---|---|---|
| 3072 dims, 2,000-char chunks (was) | 12.9× | $4.51 |
| **1536 dims (current)** | **~6.9×** | **~$2.41** |
| 4,000-char chunks | ~6.3× | $2.20 |
| Both | ~4.0× | $1.40 |

**The 1536 option was tested, and it's better than it looks** (13 Aug, on the 8,960-chunk dev corpus, 30 real user questions from `channel_message`):

| Measurement | Result |
|---|---|
| Truncated-3072 vs API-native 1536 | **cosine 1.000000** — identical |
| HNSW index size | 47.2 MB → **23.6 MB** (exactly 50%) |
| **HNSW approximation noise** (exact@3072 vs HNSW@3072) | **73% top-10 agreement** |
| **Dimension effect** (exact@3072 vs exact@1536) | **93% top-10 agreement**, same top-1 in 24/30 |

Two conclusions, both load-bearing:

1. **Halving the vector perturbs results less than the index already does.** The HNSW index you run in production disagrees with exact search 27% of the time; dropping to 1536 disagrees only 7%. Retrieval quality is not the obstacle — a naive A/B without the exact-search control shows ~78% and looks alarming, but that figure is mostly index approximation, not dimensionality.
2. **Migration needs no re-embedding.** Because truncation is exact, existing vectors convert in place with `l2_normalize(subvector(embedding::vector, 1, 1536))` — no API calls, no cost, no re-ingest.

Projected after the change: ~10.1 KB/chunk against 1.46 KB of content ≈ **6.9× expansion, ~$2.41/GB** — close enough to the $2 price to be sustainable, and it halves the cost of the *included* GB that most customers sit inside.

One implementation note: the API returns non-normalised vectors when `outputDimensionality` is set, so the embed path must L2-normalise before storing — hence [l2Normalize](../packages/utils/src/l2Normalize.ts), called from both embed paths.

**Shipped on dev, 14 Aug** ([migration 0063](../packages/db/drizzle/0063_reflective_young_avengers.sql)). Rehearsed on a clone of the real table first: 8,960 rows converted, all unit-length, table 118.8 → 59.7 MB and HNSW index 47.1 → 23.6 MB, both exactly 50%. Raising `CHUNK_TARGET_CHARS` from 2,000 remains an independent further lever.

## Part 3 — The gap in the original sketch

The original pricing sketch in TASKS.md (since replaced by the plans below) gave Pro 3,000 included messages that "can run on our AI model or the org's own key."

At $0.004/turn that's **$12 of inference on a $29 plan** — with 5 GB of included storage on top, roughly half the revenue. Not fatal, but it's the one line where a customer can consume our money without limit, and it gets worse as their tool count grows.

The overage rate has the same shape: **$2 per 1,000** is right as a platform fee when the customer brings their own key (we just run the loop), but it's ~2× below cost when the turn runs on ours (~$4 per 1,000, more for tool-rich artifacts).

### The fix: split the counter, and *sell* shared-key inference

The tempting fix is "Pro must bring its own key." **Don't.** A trial works on our shared key with no setup, so most trials are running on our key on the day they convert. Requiring BYO would break the customer's working bot on the day they start paying us.

Keep it available, give it a generous buffer, price the rest to make money:

| Counter | Price | Our cost | Margin |
|---|---|---|---|
| First **1,000** messages/month on **our** model | included | ~$4 (up to ~$11 tool-rich) | buffer |
| Beyond 1,000, on **our** model | **$15 per 1,000** | ~$4–11 | 1.4–3.75× |
| Any messages on the **customer's** key | **$2 per 1,000** | ~$0 | platform fee |

A 1,000-turn buffer is ~33/day — a typical small-business bot's entire month. Most Pro customers on the shared key never see the overage, and worst case is ~$4.

**The $15 rate depends on the tool cap.** Without it, an 80-tool artifact costs ~$21 per 1,000 turns and the overage runs at a loss. With a ~40-tool channel cap, cost tops out near $11 and $15 stays profitable.

**Two more dependencies:**

- **Don't upgrade the shared model.** Keep the tightened turn envelope (history depth, tool-loop iterations) on shared-key turns.
- **Track shared-key turns separately from total turns.** The original sketch used one org-total counter, which can't enforce a sub-cap. Done: `incrementMessageUsage` bumps `subscription.shared_message_count` alongside `message_count` for every turn that ran on our key, in one statement.

## Part 4 — The plans

### Trial: 7 days of Pro, $0

Every new organization starts here. There is no unpaid plan to fall back to: the trial converts to Pro or the organization ends up without a plan.

| | |
|---|---|
| Length | `TRIAL_DAYS` = 7 |
| Card | Required at checkout; nothing charged during the trial |
| At day 7 | Pro starts unless canceled; $29 for the first month, usage billed per period after that |
| Reminder | Polar emails one 3 days before the trial ends |
| What's in it | Everything in Pro |
| Replies on our model | `TRIAL_SHARED_MESSAGES` = 300, hard stop (Polar bills no usage during a trial, so there is no overage to meter) |
| Assistant credits | `TRIAL_BUILDER_CREDITS` = 300, hard stop |
| Replies on the customer's own key | Not capped by the 300 |
| Full Pro allowances | From the first paid month; the owner can start Pro early from Billing |
| Who gets one | One trial per person (the organization owner); a second organization of the same owner starts paid |

**Without a plan** (trial canceled or ended unpaid, or Pro canceled after the paid period): `NO_PLAN_LIMITS`. Everything built is kept and can still be edited, but bots don't answer, the MCP server refuses requests (`NO_PLAN_MCP_MESSAGE`) and the Assistant is off until the organization starts Pro.

**Cost to us, fully maxed:** 300 × $0.004 = $1.20 of inference + 300 credits = $3.00 of Assistant cost + one week of Pro's storage and tool-call allowances (~$1.10 if both were maxed) = **~$5.30 per trial**. A typical trial that tries the bot and asks the Assistant for a couple of actions is closer to **~$1**. The card requirement and one trial per owner bound how many there are.

The free option is self-hosting: Ganju is Apache-2.0, and someone who wants it at no cost runs their own instance on their own Cloudflare, Postgres and model keys.

### Pro — $29/month

| | |
|---|---|
| MCP servers | **Unlimited** (unlimited orgs, projects, artifacts) |
| Tools / prompts | Unlimited (channels see at most ~40 — see Part 2.3) |
| Custom code | ✅ WfP, CLI, managed connections |
| LLM | Bring your own key |
| Included storage | **1 GB** embedded content (~500,000 pages of text) |
| Included messages | 3,000/month — of which **1,000 may run on Ganju's model** |
| Included tool calls | 1,000,000/month |
| Project assistant | 1,000 credits/month ($10 of model cost) |
| Project data | ✅ a database per project, up to 9 GB and 50 tables; measured, billed at $0 for now |
| Support | 24/7 |

**Overage**

| | Price | Our cost | Margin |
|---|---|---|---|
| Embedded content | **$2/GB** | ~$2.41/GB | ~break-even — see below |
| Messages on **your** key | $2 per 1,000 | ~$0 | platform fee |
| Messages on **Ganju's** model | $15 per 1,000 | ~$4–11 | 1.4–3.75× |
| Custom tool calls | $5 per million | ~$2.30/M | ~2× |
| Assistant credits | $2 per 100 | $1 per 100 | 2× |

Only tools the customer **wrote** count against that million. Calls to the shipped integrations, and to proxied MCP servers, stay bundled: they cost one screened fetch from a Worker we already pay for, so metering them would bill for something that rounds to zero and turn the tool list into a thing to ration.

**Storage is priced at roughly break-even, on purpose.** When $2/GB was set it sat well under the then-current $4.51/GB. Rather than raise the price again, the gap was closed from the cost side: halving the embedding to 1536 dimensions took the real figure to **~$2.41/GB** (Part 2.5). $2 against $2.41 is close enough to live with, the exposure is bounded by the 1 GB allowance, and raising `CHUNK_TARGET_CHARS` would tip it positive without another price change.

**If a customer maxes every included allowance:** $4.00 inference + $2.41 storage + $2.30 tool calls + $0.02 script + $10.00 assistant credits = **$18.73**, leaving **$10.27 (35%)**. The assistant is the largest line: without it the same customer costs $8.73 (70%). A typical BYO-key customer with a few hundred MB and a few assistant requests (about 23 credits each, Part 1) costs ~$3 → **~90%**.

**Why $29 and not $20?** Not margin — $20 is safe. It's positioning: code hosting, a CLI, and managed OAuth put this beside Zapier Professional (~$30), n8n Starter (~€24), Pipedream (~$29). $20 anchors it as a tool; $29 anchors it as a platform.

**Add-on (unchanged):** custom slug `https://<company>.mcp.ganju.ai/` — $15/mo.

### Enterprise — from ~$500/month, contact us

Everything in Pro, plus:

- **Bring your own OAuth apps** — your company on the Google/Microsoft consent screen, no dependency on our verification status
- Dedicated dispatch namespace, raised CPU ceilings, raised tool caps
- Arbitrary MCP server URLs (not just the curated catalog)
- SSO, SLA, contract terms, dedicated support

Infrastructure costs very little here. The price is for the contract, support, and SSO.

## Part 5 — Five worked examples

### Ana — bakery owner (trial, then Pro on our model)

One Telegram bot, 12 MB of PDFs, 60 messages a month, all on our model. Her trial week uses about 15 replies and 50 Assistant credits (~$0.56 to us). From day 7:

| | |
|---|---|
| She pays | **$29** |
| Inference (60 × $0.004) | $0.24 |
| Storage | $0.01 |
| **Costs us** | **$0.25/month** |
| **We keep** | **$28.75 (99%)** |

### Carlos — agency developer (Pro, brings his own key)

Four client MCP servers, six custom tools he wrote, 2 GB of client docs, his own OpenAI key, 1,200 messages, 40k tool calls.

| | |
|---|---|
| Base | $29.00 |
| Storage overage: 1 GB × $2 | $2.00 |
| **He pays** | **$31.00** |
| 4 scripts × $0.02 | $0.08 |
| 2 GB embedded × $2.41 | $4.82 |
| 40k tool calls | $0.10 |
| Messages (his key) | $0 |
| **Costs us** | **$4.99** |
| **We keep** | **$26.01 (84%)** |

Storage is still his whole cost base — but at 1536 dimensions it's half what it was. Under the original $0.50/GB he'd have paid a flat $29 and appeared to cost $1.18.

### Marta — restaurant group (Pro, no key of her own)

One MCP server on WhatsApp + Telegram, 1 GB of menus and policies, **1,600 messages a month all on Ganju's model.** No interest in managing an API key.

| | |
|---|---|
| Base | $29.00 |
| Shared-model overage: 600 × $15/1,000 | $9.00 |
| **She pays** | **$38.00** |
| Inference 1,600 × $0.004 | $6.40 |
| Storage 1 GB (included) × $2.41 | $2.41 |
| 30k tool calls + script | $0.09 |
| **Costs us** | **$8.90** |
| **We keep** | **$29.10 (77%)** |

She sits exactly on the included 1 GB, so she pays no storage overage while it costs us $2.41. Under 1,000 messages she'd pay a flat $29 and cost us $6.50 — **78% margin, no overage conversation.** That's the common case.

### Lucía — SaaS support team (Pro, heavy, own key)

One MCP server, three channels, 12 GB of documentation, 9,000 messages on their own Anthropic key, 800k tool calls.

| | |
|---|---|
| Base | $29.00 |
| Storage overage: 11 GB × $2 | $22.00 |
| Message overage: 6,000 × $2/1,000 | $12.00 |
| **She pays** | **$63.00** |
| Storage 12 GB × $2.41 | $28.86 |
| 800k tool calls | $1.90 |
| Script | $0.02 |
| **Costs us** | **$30.78** |
| **We keep** | **$32.22 (51%)** |

**This row is why the 1536 change was worth making.** She's the most valuable kind of customer — heavy, own key, 12 GB indexed — and on the old 3072 basis she cost $56 against $63 of revenue, netting **11%**. Halving the embedding took her to **51%** without touching the price. Had that not worked, the alternative was $5/GB, which would have meant telling heavy users their storage bill had gone up 10× from where it started.

### Nordwind GmbH — enterprise

40 MCP servers, their own Google + Microsoft OAuth apps, SSO, 80 GB embedded, 200k messages/month on their key, 20M tool calls.

| | |
|---|---|
| They pay (negotiated) | **$1,200** |
| 40 scripts | $0.80 |
| 80 GB embedded × $2.41 | $192.80 |
| 20M tool calls (CPU-heavy) | ~$45.00 |
| **Costs us** | **~$239** |
| **We keep** | **~$961 (80%)** |

At list rates 80 GB alone would bill $581, so the negotiated $1,200 is comfortable. Enterprise still has to be quoted against real storage cost rather than the original $40 figure — at this volume storage is the largest variable in the deal.

## Part 6 — Break-even

**Fixed platform cost, regardless of customer count:**

| | |
|---|---|
| Workers for Platforms | $25 |
| Workers Paid | $5 |
| Postgres (Neon Launch, real) | $23 |
| Containers (estimate) | $20 |
| R2, queues, email, misc | $10 |
| **Total** | **~$83/month** |

Workers for Platforms is the largest line, and as of 14 Aug it **is** being paid — the add-on was enabled and both dispatch namespaces created for Custom Tools Phase 2. So the ~$83 above is now the real figure rather than a forecast, where it used to be ~$58. The $25 is a flat per-account fee covering 1,000 scripts; it does not scale with customers until well past that.

The three heavier Pro examples in Part 5 (Carlos, Marta, Lucía) net $26.01, $29.10 and $32.22 — call it **~$29 blended**, because overage revenue rises alongside the usage that causes it:

> **3 Pro customers pay for the entire platform.**

Each additional Pro customer then carries roughly:

- **5 fully-maxed trials that never convert** ($29 ÷ ~$5.30), or
- **29 typical trials that never convert** ($29 ÷ ~$1)

**A month with 100 trials started and 30% converting** (the conversion rate is an assumption until there is real data):

| | |
|---|---|
| 30 Pro × $29 | +$870 |
| 70 unconverted trials × ~$1 | −$70 |
| 30 Pro serving cost × ~$5 | −$150 |
| Platform fixed | −$83 |
| **Net** | **+$567/month** |

Note this snapshot deliberately assumes **no overage at all** on either side: $29 flat revenue against a light customer — a few hundred MB of content (~$0.75) plus ~1,000 shared-key turns (~$4). Using Part 5's blended $15 serving cost here would be wrong, because that average includes Lucía, and a customer who costs that much is also paying $63 rather than $29.

A trial that never converts costs ~$1 typically and ~$5.30 at most, so trials are a marketing cost, not a risk.

## Part 7 — Status

**Decided:** Pro is **$29**. Shared-key policy is **1,000 included turns on Ganju's model, then $15 per 1,000** — never BYO-required. Embedded storage is **1 GB included, $2/GB beyond** (was 5 GB / $0.50).

**Measured:** cost per turn, from our own `channel_message` rows, re-measured 13 Aug on 2,356 turns. Planning on **$0.004/turn**.

**Verified end to end (13 Aug, test mode):** shared-key turns increment `shared_message_count` in lockstep with `message_count` on a channel with `llm_id = null`; the hourly cron reports the overage to `ganju_shared_messages`; the meter total and `reported_shared_message_overage` agree exactly, which is what proves the delta logic reports each overage **once** rather than re-billing it hourly; and `ganju_channel_messages` stays empty while every turn is shared, which is what proves a shared turn bills at $15 and never also at $2. Re-runnable via [scripts/verify-shared-metering.mjs](../scripts/verify-shared-metering.mjs).

### Built

The guardrails the model depends on are now in code:

- **Channel tool cap — `CHANNEL_MAX_TOOLS = 40`** ([constants.ts](../packages/utils/src/constants.ts), enforced in [runner.ts](../apps/api/src/controllers/channel/runner.ts)). Applied to channel turns only; MCP-client traffic pays its own tokens. The RAG core (`RESOURCE_TOOL_KEYS`) is pinned so a cut can never drop `send-resource`, and every truncation logs what it dropped.
- **Split counter.** `subscription.shared_message_count` ([migration 0061](../packages/db/drizzle/0061_square_champions.sql)) counts only turns that ran on our model. `checkMessageCap` returns `sharedUsed`; the runner's shared-model gate and the billing dashboard both read it instead of the org total. Own-key traffic no longer draws down an allowance that exists to bound *our* inference bill.
- **CPU ceiling.** `[limits] cpu_ms = 30000` is now explicit on [apps/mcp](../apps/mcp/wrangler.toml), matching `apps/api`.
- **Model guard.** A comment at `DEFAULT_LLM_MODEL` stating that every number in this document derives from Flash-Lite's rate.
- **Storage repriced, then made honest.** 1 GB included (was 5) at **$2/GB** (was $0.50), and the embedding halved to 1536 dimensions so the real cost is ~$2.41/GB rather than ~$4.51. Price and cost were moved toward each other from both ends.
- **$29 and the two message rates.** `PRICING_PRO_BASE_USD = 29`, `PRICING_INCLUDED_SHARED_MESSAGES = 1_000`, `PRICING_SHARED_MESSAGE_PER_1K_USD = 15`, mirrored through the billing API, dashboard, marketing site, docs and terms.
- **Custom tool calls are metered.** `subscription.tool_call_count` counts dispatches into a customer's own code — not native or proxied tools, which cost one screened fetch — and reports overage above **1,000,000/month** to a fourth meter (`ganju_custom_tool_calls`) at **$5 per million**. Counted in apps/mcp, one statement per request, and only for a call that actually reached the isolate. The line in Part 4 that sold this had nothing behind it until now.
- **A monthly ceiling on that compute.** `toolCallHardCap` — 20,000,000 on Pro, `null` on Enterprise, 0 for an organization without a plan. The per-script CPU ceiling bounds one call and the rate limiter bounds a minute; this is what bounds a month. Refused at dispatch with the reason, never by dropping the tool from `tools/list`.
- **An abuse process, not just controls** — the runbook in [ABUSE.md](ABUSE.md), and the one command it leans on.
- **Project data is measured from day one.** Five counters on `subscription` (rows read, rows written, requests, peak storage in MB, trigger runs), snapshotted into `usage_period`, shown as a Data block on the billing page, and reported to four Polar meters at $0. A monthly reconcile against Cloudflare's analytics keeps the counters honest. Ganju's own reads (the hourly size, the index job, the abandoned-database flow) are counted and billed like the customer's.
- **The project assistant is sold in credits.** 1,000 credits ($10 of model cost) included in Pro, then $2 per 100 — 2× cost (`PRICING_BUILDER_*`) — reported hourly to `ganju_builder_credits` past the allowance. An admin's monthly cap on extra credits (`subscription.builder_credit_cap`, default 2,000) stops new turns rather than capping the meter, so lowering it can't take back what was used; the organization's own Anthropic key uses no credits at all. Its "try it as a customer" chat on our model is charged the same way, at `SHARED_MODEL_PRICE`. Per request it measures 22.9 credits (Part 1), so the allowance is about 40 requests a month.
- **Shared-key turns are sold, not blocked.** The runner's old gate stopped a channel at the shared allowance; it now only trips at `PRICING_SHARED_KEY_HARD_CAP` (100,000/mo) as an abuse backstop. Between the allowance and the backstop, shared turns keep running and report to a second meter (`ganju_shared_messages`) at $15/1,000. Own-key turns keep reporting to the original meter at $2/1,000, and no turn bills to both. The metering split reproduces every worked example in Part 5.

### Billing — Polar, live

**The provider changed.** Stripe does not support Colombia as a seller country, and an account would have meant incorporating abroad — $500 for Atlas plus $1,300–2,500 a year in agent fees, franchise tax and US federal filings. Polar is a merchant of record that pays out through Stripe Connect Express, supports Colombian payouts, needs no entity, and is the only alternative found with real usage metering. Paddle and Lemon Squeezy do not clearly publish Colombia as a seller country, and local gateways have no metering at all. **There were no live Stripe customers**, so nothing migrated — this was a replacement, not a data move. The break-even against incorporating abroad and using Stripe directly is roughly 135 concurrent paying organizations; revisit if that is ever crossed.

**What it costs.** Polar's Starter tier is 5% + 50¢, plus 1.5% on international cards, plus the Connect payout and COP conversion — call it **~7–8% effective**, against Stripe's ~3.9%. The margin tables above are computed against *inference and storage* cost and are gross of payment processing, so they still read correctly; net of processing, take another ~7–8% off the top. On $29 with ~$1.05 of inference behind it, that is a change from roughly 90% to roughly 86% gross margin — not a number that moves any decision in this document. Polar's own Pro tier ($20/mo) drops the rate to 3.8% + 40¢ and pays for itself around $1,379/mo in sales; stay on Starter until then.

**Live in production** with one **Pro** product carrying the $29 base and five billed metered prices (plus the four data meters at $0, below), one **Enterprise** product (private, metered-only), and nine meters filtering on event `name` and aggregating `sum` over `units`:

| Meter | Event name | `unit_amount` (cents/unit) | Displays as |
| --- | --- | --- | --- |
| Messages | `ganju_channel_messages` | `0.2` | $2.00 / 1,000 messages |
| Shared messages | `ganju_shared_messages` | `1.5` | $15.00 / 1,000 messages |
| Embedded storage | `ganju_embedded_storage` | `0.1953125` | $2.00 / 1,024 MB |
| Custom-tool calls | `ganju_custom_tool_calls` | `0.0005` | $5.00 / 1,000,000 calls |
| Assistant credits | `ganju_builder_credits` | `2` | $2.00 / 100 credits |
| Data storage | `ganju_data_storage` | $0 (`metered_tiers`) | peak MB in the period |
| Data rows written | `ganju_data_rows_written` | $0 (`metered_tiers`) | rows |
| Data rows read | `ganju_data_rows_read` | $0 (`metered_tiers`) | rows |
| Data trigger runs | `ganju_data_trigger_runs` | $0 (`metered_tiers`) | runs |

The four data meters are attached to Pro and Enterprise at $0 so usage reaches Polar from day one; Polar refuses a `metered_unit` price of 0, so a $0 price is a single graduated tier at 0. They are reported in full, not past an allowance. Pricing Data is then a price change in Polar (new customers only, see below) plus the allowance logic in the sweep, not new plumbing.

How it is wired, the setup for a new instance and the traps are in [DEPLOYMENT.md](DEPLOYMENT.md#billing).

**Package pricing is gone, and it was load-bearing.** Under Stripe the tool-call rate was deliberately a package of 1,000 at $0.005 rather than $5 per million, because Stripe rounds a partial package **up**: a customer ten calls past the allowance would owe the whole $5. Polar has no package pricing at all — metered prices are per single unit, entered as the cost of one unit, with unit/volume/graduated tiers and no rounding. So the trap the package size was defending against does not exist, and the readability it bought comes instead from the meter's **unit multiplier**, which is presentation only: `0.0005` cents per call still renders as "$5.00 / 1,000,000 calls" on the invoice.

The consequence was not only editorial. The marketing estimator was mirroring Stripe's round-up with `Math.ceil(extraMessages / 1_000)`, which under Polar quotes **above** the real invoice — 1,200 messages past the allowance estimated $4.00 against an actual $2.40. It now computes exact per-unit.

**Storage is metered in MB and labelled in MB.** `$2/GB` is `2 ÷ 1024` cents per reported MB, because `MB` and `GB` in [constants.ts](../packages/utils/src/constants.ts) are binary and the sweep reports whole MB. The meter's unit label names the *raw* event unit — labelling it `GB` renders "$2.00 / 1,024 GB", a claim that $2 buys a terabyte.

**Changing a price.** Unlike Stripe, a Polar price is not immutable: changing a product's pricing model affects **new customers only**, and existing subscribers keep the model they signed up under. That is the same practical outcome as archiving a Stripe price, reached without creating a second object.

### Still open

1. **Re-measure once there's production traffic.** Still open, and the 13 Aug re-measure doesn't close it — 2,317 of its 2,356 turns are one artifact's synthetic traffic, so the *per-tool-count* effect is now well established while the *distribution* of real customer behaviour remains entirely unmeasured. What would actually settle it: several artifacts, several tool counts, human-paced conversations.
2. **Confirm retrieval quality on live traffic after the 1536 change.** Shipped on dev (Part 2.5) and the cost is now ~$2.41/GB, so the $2 price holds and the ~$5/GB fallback is off the table. The residual risk is narrow: the equivalence test used `RETRIEVAL_QUERY` vectors, while documents embed with `RETRIEVAL_DOCUMENT`. Matryoshka shouldn't care, but one real search against freshly-ingested content confirms it for free.
3. **Watch the first real billing cycle in production.** The two paths nothing but a real month exercises: the hand-rolled webhook signature check on a live `subscription.updated` (`cycled`), and the period rollover writing its `usage_period` row and resetting the `reported_*` marks before the next sweep.
4. **Confirm the checkout speaks Spanish.** It needs Polar's checkout-localization flag on the *production* organization; without it `locale: "es"` is accepted and silently stored as `en`, so the only check is reading a checkout back.
5. **Price project data.** After a month or two of production numbers: decide what Pro includes (probably 1 GB and some millions of rows written), the overage per GB and per million rows written, and whether rows read stay free. Then set the Polar prices, add the allowance to the sweep, and update the pricing pages, which today say "measured, not billed yet". Decided 2026-11-05 to wait for those numbers. The cost of waiting: a Polar price change reaches new customers only, so every Pro customer who subscribes before then keeps Data at $0 unless moved to the new pricing by hand.
6. **The marketing estimator models only the own-key rate.** A two-rate slider tested worse than one, so the calculator quotes $2/1,000 and its hint says the estimate assumes your own key. Revisit if support questions say otherwise.
