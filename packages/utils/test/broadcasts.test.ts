import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  broadcastDueStep,
  broadcastNextRun,
  broadcastRoute,
  broadcastTemplateParams,
  isUsWhatsappNumber,
  normaliseBroadcast
} from '../src/broadcasts.ts';

const base = {
  name: 'Frase del día',
  channelIds: ['ch1', 'ch1', 'ch2'],
  audience: { kind: 'everyone' },
  content: { kind: 'fixed', text: ' Hola a todos ' },
  schedule: null
};

test('a broadcast is checked and tidied', () => {
  const b = normaliseBroadcast(base);
  assert.deepEqual(b.channelIds, ['ch1', 'ch2']);
  assert.deepEqual(b.content, {
    kind: 'fixed',
    text: 'Hola a todos',
    resourceId: null
  });
  assert.equal(b.schedule, null);
  const rotate = normaliseBroadcast({
    ...base,
    content: {
      kind: 'rotate',
      table: 'frases',
      textColumn: 'texto',
      whenDone: 'restart'
    },
    schedule: { every: 'week', at: '08:00', days: ['Monday', 'fri'] }
  });
  assert.deepEqual(rotate.content, {
    kind: 'rotate',
    table: 'frases',
    orderColumn: 'id',
    textColumn: 'texto',
    resourceColumn: null,
    whenDone: 'restart'
  });
  assert.deepEqual(rotate.schedule, {
    every: 'week',
    at: '08:00',
    days: ['mon', 'fri']
  });
  assert.throws(
    () => normaliseBroadcast({ ...base, channelIds: [] }),
    /channelIds/
  );
  assert.throws(
    () =>
      normaliseBroadcast({
        ...base,
        audience: { kind: 'table', table: 'subs' }
      }),
    /idColumn/
  );
  assert.throws(
    () =>
      normaliseBroadcast({ ...base, schedule: { every: 'day', at: '25:00' } }),
    /24-hour/
  );
});

test('when it runs: now, once, or the next due time in the zone', () => {
  const now = new Date('2026-12-09T13:00:00Z');
  assert.equal(broadcastNextRun(null, now)?.toISOString(), now.toISOString());
  assert.equal(
    broadcastNextRun({ once: '2026-12-10T14:00:00.000Z' }, now)?.toISOString(),
    '2026-12-10T14:00:00.000Z'
  );
  assert.equal(
    broadcastNextRun({ once: '2026-12-01T14:00:00.000Z' }, now),
    null
  );
  // One that went out an hour ago isn't armed again by a later save.
  assert.equal(
    broadcastNextRun({ once: '2026-12-09T12:00:00.000Z' }, now),
    null
  );
  // 08:00 in Bogotá is 13:00 UTC: today's has just passed, so tomorrow's.
  assert.equal(
    broadcastNextRun(
      { every: 'day', at: '08:00' },
      now,
      'America/Bogota'
    )?.toISOString(),
    '2026-12-10T13:00:00.000Z'
  );
  assert.equal(
    broadcastDueStep(null, new Date('2026-12-09T08:00:00Z'), now),
    'run'
  );
  assert.equal(
    broadcastDueStep(null, new Date('2026-12-09T06:00:00Z'), now),
    'skip'
  );
});

test('each customer gets a message, a template, or is skipped with a reason', () => {
  const wa = {
    platform: 'whatsapp',
    insideWindow: false,
    optedOut: false,
    hasChat: true,
    audience: 'everyone' as const,
    template: { category: 'MARKETING' },
    externalUserId: '573001112233'
  };
  assert.deepEqual(broadcastRoute(wa), { route: 'template' });
  assert.deepEqual(broadcastRoute({ ...wa, insideWindow: true }), {
    route: 'message'
  });
  assert.deepEqual(broadcastRoute({ ...wa, template: null }), {
    route: 'skipped',
    reason: 'no_template'
  });
  // Instagram has no templates: outside the 24 hours there's no way in.
  assert.deepEqual(broadcastRoute({ ...wa, platform: 'instagram' }), {
    route: 'skipped',
    reason: 'outside_window'
  });
  assert.deepEqual(
    broadcastRoute({ ...wa, platform: 'instagram', insideWindow: true }),
    { route: 'message' }
  );
  assert.deepEqual(broadcastRoute({ ...wa, optedOut: true }), {
    route: 'skipped',
    reason: 'opted_out'
  });
  assert.deepEqual(broadcastRoute({ ...wa, externalUserId: '13055551234' }), {
    route: 'skipped',
    reason: 'us_marketing'
  });
  assert.deepEqual(
    broadcastRoute({
      ...wa,
      externalUserId: '13055551234',
      template: { category: 'UTILITY' }
    }),
    { route: 'template' }
  );
  assert.deepEqual(broadcastRoute({ ...wa, platform: 'telegram' }), {
    route: 'message'
  });
  assert.deepEqual(broadcastRoute({ ...wa, platform: 'discord' }), {
    route: 'skipped',
    reason: 'discord_needs_list'
  });
  assert.deepEqual(
    broadcastRoute({ ...wa, platform: 'discord', audience: 'table' }),
    { route: 'message' }
  );
  assert.deepEqual(broadcastRoute({ ...wa, hasChat: false }), {
    route: 'skipped',
    reason: 'no_chat'
  });
});

test('US numbers, not Canada or the Caribbean', () => {
  assert.equal(isUsWhatsappNumber('13055551234'), true);
  assert.equal(isUsWhatsappNumber('14165551234'), false);
  assert.equal(isUsWhatsappNumber('18095551234'), false);
  assert.equal(isUsWhatsappNumber('573055551234'), false);
});

test('template params take the name and the text', () => {
  assert.deepEqual(
    broadcastTemplateParams(['{{name}}', 'tu frase: {{text}}', 'fijo'], {
      name: 'Ana',
      text: 'Sonríe'
    }),
    ['Ana', 'tu frase: Sonríe', 'fijo']
  );
});

test('a number is priced at its market on the rate card', async () => {
  const { whatsappMarket, whatsappMessageRate } =
    await import('../src/whatsappRates.ts');
  assert.equal(whatsappMarket('573102129584'), 'Colombia');
  assert.equal(whatsappMarket('18095551234'), 'Rest of Latin America');
  assert.equal(whatsappMarket('14165551234'), 'North America');
  assert.equal(whatsappMarket('77011234567'), 'Kazakhstan');
  assert.equal(whatsappMarket('79161234567'), 'Russia');
  assert.equal(whatsappMarket('5932123456'), 'Rest of Latin America');
  assert.equal(whatsappMarket('9999'), 'Other');
});

test('a message is priced with the rate card in force that day', async () => {
  const { whatsappMessageRate, whatsappRateCardDate } =
    await import('../src/whatsappRates.ts');
  const december = new Date('2026-12-31T23:59:59Z');
  const january = new Date('2027-01-01T00:00:00Z');
  const rate = (
    waId: string,
    kind: 'MARKETING' | 'UTILITY' | 'service',
    now: Date
  ) => whatsappMessageRate(waId, kind, now).usd;

  assert.equal(whatsappRateCardDate(december), '2026-10-01');
  assert.equal(whatsappRateCardDate(january), '2027-01-01');
  assert.equal(whatsappRateCardDate(new Date('2026-01-01')), '2026-10-01');

  assert.equal(rate('573102129584', 'service', december), 0.0008);
  assert.equal(rate('573102129584', 'service', january), 0.002);
  assert.equal(rate('573102129584', 'UTILITY', january), 0.002);
  assert.equal(rate('573102129584', 'MARKETING', december), 0.0125);
  assert.equal(rate('573102129584', 'MARKETING', january), 0.0125);
  assert.equal(rate('919812345678', 'MARKETING', january), 0.009);
  assert.equal(rate('628123456789', 'service', january), 0.0199);
  // Unchanged markets keep the earlier card's rate.
  assert.equal(rate('5215512345678', 'MARKETING', january), 0.0397);
  assert.equal(rate('9999', 'service', january), 0.0077);
});
