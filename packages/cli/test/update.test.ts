// When the CLI mentions a newer version of itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isNewer, wantsUpdateNotice } from '../src/update.ts';

test('a later release is newer, by number and not by text', () => {
  assert.equal(isNewer('0.0.38', '0.0.37'), true);
  assert.equal(isNewer('0.0.100', '0.0.99'), true);
  assert.equal(isNewer('1.0.0', '0.9.9'), true);
  assert.equal(isNewer('0.0.37', '0.0.37'), false);
  assert.equal(isNewer('0.0.36', '0.0.37'), false);
});

test('a version it cannot read is never newer', () => {
  assert.equal(isNewer('1.0.0-beta.1', '0.0.37'), false);
  assert.equal(isNewer('0.0.38', 'dev'), false);
});

test('only a person at a terminal is told', () => {
  const person = { tty: true, json: false, version: '0.0.37' };
  assert.equal(wantsUpdateNotice({}, person), true);
  assert.equal(wantsUpdateNotice({ CI: 'true' }, person), false);
  assert.equal(wantsUpdateNotice({ GANJU_API_TOKEN: 'x' }, person), false);
  assert.equal(
    wantsUpdateNotice({ GANJU_NO_UPDATE_CHECK: '1' }, person),
    false
  );
  assert.equal(wantsUpdateNotice({}, { ...person, tty: false }), false);
  assert.equal(wantsUpdateNotice({}, { ...person, json: true }), false);
  assert.equal(wantsUpdateNotice({}, { ...person, version: 'dev' }), false);
});
