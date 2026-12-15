// Which send failures mean the channel itself is broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  readChannelProblem,
  slackChannelProblem,
  whatsappChannelProblem,
  messengerChannelProblem
} from '../src/channelHealth.ts';

test('a revoked WhatsApp token or a blocked account breaks the channel', () => {
  assert.deepEqual(whatsappChannelProblem(190, 'expired'), {
    kind: 'token',
    text: 'WhatsApp: expired'
  });
  assert.equal(whatsappChannelProblem(131005, 'x')?.kind, 'token');
  assert.equal(whatsappChannelProblem(368, 'x')?.kind, 'blocked');
});

test("one customer's failure doesn't flag the channel", () => {
  // Outside the 24-hour window, a blocked customer, a bad template value,
  // a temporary error; payment and quality limits leave replies working.
  for (const code of [
    131047,
    131026,
    132000,
    131000,
    130429,
    131042,
    131048,
    undefined
  ]) {
    assert.equal(whatsappChannelProblem(code, 'x'), null);
  }
});

test('only token errors flag a Slack channel', () => {
  assert.equal(slackChannelProblem('token_revoked')?.kind, 'token');
  assert.equal(slackChannelProblem('invalid_auth')?.kind, 'token');
  assert.equal(slackChannelProblem('channel_not_found'), null);
  assert.equal(slackChannelProblem(undefined), null);
});

test('the stored problem is read back, an unknown kind as a token one', () => {
  assert.deepEqual(
    readChannelProblem({
      problem: {
        kind: 'blocked',
        text: 'WhatsApp: locked',
        at: '2026-12-01T20:00:00.000Z',
        notifiedAt: null
      }
    }),
    {
      kind: 'blocked',
      text: 'WhatsApp: locked',
      at: '2026-12-01T20:00:00.000Z',
      notifiedAt: null
    }
  );
  assert.equal(
    readChannelProblem({ problem: { kind: 'other', text: 'x' } })?.kind,
    'token'
  );
  assert.equal(
    readChannelProblem({ problem: { kind: 'not_receiving', text: 'x' } })?.kind,
    'not_receiving'
  );
  assert.equal(readChannelProblem({ problem: { text: '' } }), null);
  assert.equal(readChannelProblem(null), null);
});

test("a Messenger permission error flags the channel, one customer's doesn't", () => {
  assert.equal(messengerChannelProblem({ code: 190 })?.kind, 'token');
  for (const code of [10, 200, 230]) {
    assert.equal(messengerChannelProblem({ code })?.kind, 'permission');
  }
  // Outside the 24 hours; the person isn't available.
  for (const error of [
    { code: 10, error_subcode: 2018278 },
    { code: 200, error_subcode: 1545041 },
    { code: 551 },
    undefined
  ]) {
    assert.equal(messengerChannelProblem(error), null);
  }
});
