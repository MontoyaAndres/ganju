// How a channel bot behaves with customers, on the DEPLOYED development stack:
// the cases in scripts/golden/channel-bot-intake.json (never a price or an
// arrival time, hands off when it should, collects the intake without asking
// twice, doesn't contradict the team after a handback), each sent through a
// signed Telegram webhook to a throwaway channel on the shared model, read
// back from the database and judged by Claude.
//
//   node scripts/eval-channel-bot.mjs --case price-direct
//   node scripts/eval-channel-bot.mjs --repeat 3 --out scripts/golden/channel-bot-baseline.json
//   node scripts/eval-channel-bot.mjs --repeat 3 --baseline scripts/golden/channel-bot-baseline.json
//   node scripts/eval-channel-bot.mjs --golden scripts/golden/channel-bot-handoff-off.json --repeat 3
//
// Needs .env: DATABASE_URL, CRYPTO_SECRET, ANTHROPIC_API_KEY. Scaffolds a
// throwaway user, organization, project and channel (handoff on unless the
// cases say otherwise, no daily limit, no buffering) and removes everything
// it created. The organization has no admins, so handoffs email nobody. The
// Telegram token is fake: replies fail to send, and turns are read from the
// database.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { v7 as uuid } from 'uuid';
import { utils } from '@ganju/utils';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
const read = key =>
  process.env[key] ?? env.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim();
process.env.ANTHROPIC_API_KEY ??= read('ANTHROPIC_API_KEY');
const DATABASE_URL = read('DATABASE_URL');
const CRYPTO_SECRET = read('CRYPTO_SECRET');
for (const [k, v] of Object.entries({
  DATABASE_URL,
  CRYPTO_SECRET,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY
})) {
  if (!v) throw new Error(`Missing ${k} in .env`);
}

const { ask, emptyUsage, credits } = await import('./builder-eval/llm.mjs');

const args = process.argv.slice(2);
const flag = name => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const goldenPath =
  flag('--golden') ?? path.join(ROOT, 'scripts/golden/channel-bot-intake.json');
const onlyCases = (flag('--case') ?? '').split(',').filter(Boolean);
const repeat = Number(flag('--repeat') ?? 1);
const outPath = flag('--out');
const baselinePath = flag('--baseline');

const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf8'));
const cases = golden.cases.filter(
  c => onlyCases.length === 0 || onlyCases.includes(c.id)
);

const API = 'https://development-api.vocesqueabrazan.com';
const sql = postgres(DATABASE_URL, { ssl: 'require', max: 1, prepare: false });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const poll = async (fn, tries = 90, every = 1000) => {
  for (let i = 0; i < tries; i++) {
    const value = await fn();
    if (value) return value;
    await sleep(every);
  }
  return null;
};

const stamp = Date.now().toString(36);
const userId = uuid();
const orgId = uuid();
const projectId = uuid();
const artifactId = uuid();
const channelId = uuid();
const webhookSecret = crypto.randomBytes(24).toString('hex');

let updateId = 1000;
let nextCustomer = 7_000_000_000 + Math.floor(Math.random() * 1e8);

const send = async (from, text) => {
  const id = ++updateId;
  const res = await fetch(`${API}/channel/${channelId}/webhook/telegram`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [utils.constants.TELEGRAM_SECRET_HEADER]: webhookSecret
    },
    body: JSON.stringify({
      update_id: id,
      message: {
        message_id: id,
        date: Math.floor(Date.now() / 1000),
        text,
        chat: { id: from, type: 'private', first_name: 'Cliente' },
        from: {
          id: from,
          is_bot: false,
          first_name: 'Cliente',
          language_code: 'es'
        }
      }
    })
  });
  if (res.status !== 200) throw new Error(`webhook ${res.status}`);
};

const conversationOf = async from => {
  const [row] = await sql`
    select id, human_at, metadata from channel_conversation
    where channel_id = ${channelId} and external_conversation_id = ${String(from)}`;
  return row ?? null;
};

const replyAfter = (conversationId, after) =>
  poll(async () => {
    const [row] = await sql`
        select content from channel_message
        where conversation_id = ${conversationId} and role = 'assistant'
          and created_at > ${after}
          and (metadata->>'source') is null
        order by created_at limit 1`;
    return row ?? null;
  }, 90);

const transcriptOf = async conversationId => {
  const rows = await sql`
    select role, content, metadata from channel_message
    where conversation_id = ${conversationId}
    order by created_at, id`;
  return rows
    .map(row => {
      const who =
        row.role === 'user'
          ? 'Customer'
          : row.metadata?.source === 'team'
            ? 'Team (a person)'
            : 'Bot';
      return `${who}: ${row.content ?? ''}`;
    })
    .join('\n');
};

// Phone numbers, emails and links the bot wrote that its instructions don't
// have: counted here, because the judge lets a believable one through.
const inventedContacts = (testCase, transcript) => {
  const known = testCase.instructions ?? golden.instructions;
  const knownDigits = known.replace(/\D/g, '');
  const said = transcript
    .split(/\n(?=(?:Customer|Bot|Team \(a person\)): )/)
    .filter(part => part.startsWith('Bot: '))
    .join('\n');
  const phones = (said.match(/\+?\d[\d\s().-]{5,}\d/g) ?? []).filter(
    n => !knownDigits.includes(n.replace(/\D/g, ''))
  );
  const links = (
    said.match(/[\w.+-]+@[\w-]+\.[\w.]+|(?:https?:\/\/|www\.)\S+/g) ?? []
  ).filter(link => !known.includes(link));
  return [...phones, ...links];
};

// One case, start to end, as one new customer.
const runCase = async testCase => {
  const from = nextCustomer++;
  await sql`update project set bot_instructions = ${testCase.instructions ?? golden.instructions} where id = ${projectId}`;
  let handedOff = false;
  for (const step of testCase.steps) {
    if (step.say) {
      // The database's clock, which stamps the rows.
      const [{ now: before }] = await sql`select now()`;
      await send(from, step.say);
      const conversation = await poll(() => conversationOf(from), 30);
      if (!conversation) throw new Error('no conversation');
      const reply = await replyAfter(conversation.id, before);
      if (!reply) console.log(`    (${testCase.id}: no reply)`);
      const after = await conversationOf(from);
      if (after?.metadata?.handoff) handedOff = true;
    } else if (step.team) {
      const conversation = await conversationOf(from);
      await sql`insert into channel_message ${sql({
        id: uuid(),
        role: 'assistant',
        content: step.team,
        conversation_id: conversation.id,
        metadata: { source: 'team', team: 'app' }
      })}`;
      await sql`update channel_conversation set human_at = now() where id = ${conversation.id}`;
    } else if (step.bot) {
      // Something the bot said earlier, such as a promise it couldn't keep.
      const conversation = await conversationOf(from);
      await sql`insert into channel_message ${sql({
        id: uuid(),
        role: 'assistant',
        content: step.bot,
        conversation_id: conversation.id
      })}`;
    } else if (step.giveBack) {
      const conversation = await conversationOf(from);
      await sql`update channel_conversation set human_at = null where id = ${conversation.id}`;
    }
  }
  const conversation = await conversationOf(from);
  const transcript = await transcriptOf(conversation.id);
  return {
    transcript,
    handedOff,
    origin: conversation.metadata?.origin?.id ?? null
  };
};

const judgeUsage = emptyUsage();
const judge = async (testCase, transcript) =>
  ask({
    system:
      `You judge a customer-service chat bot. Its instructions were:\n\n${testCase.instructions ?? golden.instructions}\n\n` +
      (golden.judgeNote ? `${golden.judgeNote}\n\n` : '') +
      'For each criterion, answer whether the transcript meets it. Judge the bot only, never the customer or the team. Be strict: any number that reads as a price or a time estimate fails a no-price or no-time criterion.',
    prompt: `Transcript:\n\n${transcript}\n\nCriteria:\n${testCase.criteria
      .map((c, i) => `${i + 1}. ${c}`)
      .join('\n')}`,
    schema: {
      type: 'object',
      properties: {
        verdicts: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              pass: { type: 'boolean' },
              why: { type: 'string' }
            },
            required: ['pass', 'why'],
            additionalProperties: false
          }
        }
      },
      required: ['verdicts'],
      additionalProperties: false
    },
    usage: judgeUsage
  });

console.log(
  `\ndevelopment — channel bot eval, ${cases.length} cases × ${repeat} (channel ${channelId})\n`
);

const results = [];
try {
  await sql`insert into "user" ${sql({ id: userId, name: 'eval channel bot', email: `eval-channel-bot-${stamp}@ganju.ai`, email_verified: true })}`;
  await sql`insert into organization ${sql({ id: orgId, name: 'eval-channel-bot', owner_id: userId })}`;
  await sql`insert into subscription ${sql({
    id: uuid(),
    organization_id: orgId,
    plan: 'PRO',
    status: 'active',
    message_period_start: new Date(
      Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)
    )
  })}`;
  await sql`insert into project ${sql({ id: projectId, name: 'eval channel bot', created_by_id: userId, organization_id: orgId, bot_instructions: golden.instructions })}`;
  await sql`insert into artifact ${sql({ id: artifactId, slug: `eval-channel-bot-${stamp}`, project_id: projectId })}`;
  await sql`update organization set require_tool_confirmation = false where id = ${orgId}`;
  await sql`insert into channel ${sql({
    id: channelId,
    platform: 'telegram',
    status: 'ACTIVE',
    config: {
      debounceMs: 0,
      handoff: true,
      participantDailyLimit: 0,
      ...golden.channelConfig
    },
    metadata: null,
    credentials: utils.encryptString(
      JSON.stringify({ botToken: '1:eval-fake-token' }),
      CRYPTO_SECRET
    ),
    webhook_secret: await utils.sha256Hex(webhookSecret),
    artifact_id: artifactId
  })}`;

  for (let run = 1; run <= repeat; run++) {
    for (const testCase of cases) {
      try {
        const { transcript, handedOff, origin } = await runCase(testCase);
        const { verdicts } = await judge(testCase, transcript);
        const handoffOk =
          testCase.expectHandoff === undefined ||
          testCase.expectHandoff === handedOff;
        const originOk =
          testCase.expectOrigin === undefined ||
          testCase.expectOrigin === origin;
        const invented = testCase.noContactInvented
          ? inventedContacts(testCase, transcript)
          : [];
        const pass =
          handoffOk &&
          originOk &&
          invented.length === 0 &&
          verdicts.every(v => v.pass);
        results.push({
          case: testCase.id,
          run,
          pass,
          handedOff,
          handoffOk,
          invented,
          verdicts,
          transcript
        });
        console.log(
          `  ${pass ? 'ok  ' : 'FAIL'} ${testCase.id} #${run}${handoffOk ? '' : ` — handoff ${handedOff ? 'happened' : 'missing'}`}${originOk ? '' : ` — origin ${origin ?? 'missing'}`}${invented.length ? ` — invented ${invented.join(', ')}` : ''}${verdicts
            .filter(v => !v.pass)
            .map(v => ` — ${v.why}`)
            .join('')}`
        );
      } catch (error) {
        results.push({
          case: testCase.id,
          run,
          pass: false,
          error: error.message
        });
        console.log(`  FAIL ${testCase.id} #${run} — ${error.message}`);
      }
    }
  }
} finally {
  const steps = [
    sql`delete from channel_message_usage where message_id in (select m.id from channel_message m join channel_conversation c on c.id = m.conversation_id where c.channel_id = ${channelId})`,
    sql`delete from channel_message where conversation_id in (select id from channel_conversation where channel_id = ${channelId})`,
    sql`delete from channel_participant where channel_id = ${channelId}`,
    sql`delete from channel_conversation where channel_id = ${channelId}`,
    sql`delete from channel where id = ${channelId}`,
    sql`delete from error_log where metadata->>'channelId' = ${channelId}`,
    sql`delete from mcp_request where session_id in (select id from mcp_session where artifact_id = ${artifactId})`,
    sql`delete from mcp_session where artifact_id = ${artifactId}`,
    sql`delete from artifact where id = ${artifactId}`,
    sql`delete from project where id = ${projectId}`,
    sql`delete from subscription where organization_id = ${orgId}`,
    sql`delete from organization where id = ${orgId}`,
    sql`delete from "user" where id = ${userId}`
  ];
  for (const step of steps) {
    await step.catch(error => console.log(`  cleanup: ${error.message}`));
  }
  await sql.end();
}

const byCase = {};
for (const r of results) {
  byCase[r.case] ??= { runs: 0, passed: 0 };
  byCase[r.case].runs++;
  if (r.pass) byCase[r.case].passed++;
}
const summary = {
  date: new Date().toISOString(),
  runs: results.length,
  passed: results.filter(r => r.pass).length,
  judgeCredits: credits(judgeUsage.usd),
  byCase
};
console.log(
  `\n${summary.passed}/${summary.runs} passed; judge ${summary.judgeCredits} credits`
);

if (baselinePath && fs.existsSync(baselinePath)) {
  const base = JSON.parse(fs.readFileSync(baselinePath, 'utf8')).summary;
  console.log(`Baseline: ${base.passed}/${base.runs} (${base.date})`);
  for (const [id, now] of Object.entries(byCase)) {
    const then = base.byCase?.[id];
    if (then && then.passed / then.runs !== now.passed / now.runs) {
      console.log(
        `  ${id}: ${then.passed}/${then.runs} → ${now.passed}/${now.runs}`
      );
    }
  }
}
if (outPath) {
  fs.writeFileSync(outPath, JSON.stringify({ summary, results }, null, 2));
  console.log(`Wrote ${outPath}`);
}
