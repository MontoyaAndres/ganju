import { test } from 'node:test';
import assert from 'node:assert/strict';

import { firstTimeZone, formatPromptNow } from '../src/promptNow.ts';

// 9:41 pm on Tuesday in Bogotá, already Wednesday in UTC.
const now = new Date('2026-12-09T02:41:00Z');

test('gives now as the wall clock in the zone, with its offset', () => {
  const text = formatPromptNow(now, 'America/Bogota');
  assert.match(
    text,
    /Tuesday, December 8, 2026 at 21:41 in America\/Bogota \(UTC-05:00\)/
  );
});

test('says UTC when no zone is known', () => {
  assert.match(
    formatPromptNow(now, null),
    /Wednesday, December 9, 2026 at 02:41 UTC\./
  );
});

test('takes the first real zone', () => {
  assert.equal(
    firstTimeZone(null, '', 'Mars/Base', ' America/Bogota ', 'UTC'),
    'America/Bogota'
  );
  assert.equal(firstTimeZone(undefined, 'nope'), null);
});
