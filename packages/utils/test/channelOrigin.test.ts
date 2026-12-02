// How a chat records where the customer came from.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  formatOriginPrompt,
  originFromText,
  originFromWhatsappReferral,
  readConversationOrigin
} from '../src/channelOrigin.ts';

const AT = new Date('2026-12-01T15:00:00Z');

test("a click-to-WhatsApp ad is read from Meta's referral", () => {
  assert.deepEqual(
    originFromWhatsappReferral(
      {
        source_url: 'https://fb.me/abc',
        source_id: '120200',
        source_type: 'ad',
        headline: 'Grúas 24 horas',
        ctwa_clid: 'ARAk'
      },
      AT
    ),
    {
      kind: 'ad',
      id: '120200',
      url: 'https://fb.me/abc',
      headline: 'Grúas 24 horas',
      clickId: 'ARAk',
      at: AT.toISOString()
    }
  );
  assert.equal(originFromWhatsappReferral({ source_type: 'post' }, AT), null);
  assert.equal(originFromWhatsappReferral(undefined, AT), null);
});

test('a code in square brackets is read from the text', () => {
  assert.equal(
    originFromText('Hola, quiero una cotización [G-123]', AT)?.id,
    'G-123'
  );
  assert.equal(originFromText('[web_1] hola', AT)?.kind, 'code');
  assert.equal(originFromText('hola [ ] [-x]', AT), null);
  assert.equal(originFromText('no code here', AT), null);
});

test("the conversation's origin is read back, or nothing", () => {
  assert.equal(readConversationOrigin(null), null);
  assert.equal(readConversationOrigin({ origin: { kind: 'tv' } }), null);
  const origin = readConversationOrigin({
    origin: { kind: 'code', id: 'G-1', at: AT.toISOString() }
  });
  assert.equal(origin?.id, 'G-1');
  assert.match(formatOriginPrompt(origin!), /code G-1/);
  // The bot is told the tag isn't a question.
  assert.match(formatOriginPrompt(origin!), /\[G-1\].*tracking tag/);
  assert.doesNotMatch(
    formatOriginPrompt({ ...origin!, id: null }),
    /null|tracking tag/
  );
});
