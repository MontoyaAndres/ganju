import { test } from 'node:test';
import assert from 'node:assert/strict';

import { warnOpenEgress } from '../src/lint.ts';

test('an empty or missing allowedHosts is open; "none" is not', () => {
  assert.equal(warnOpenEgress({ allowedHosts: [] }), true);
  assert.equal(warnOpenEgress({}), true);
  assert.equal(warnOpenEgress({ allowedHosts: ['none'] }), false);
  assert.equal(warnOpenEgress({ allowedHosts: ['api.acme.com'] }), false);
});
