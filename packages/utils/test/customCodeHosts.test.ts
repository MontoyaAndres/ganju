import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Schema } from '../src/schema.ts';

const accepts = (allowedHosts: string[]) =>
  Schema.CUSTOM_CODE_CONFIG_WRITE.safeParse({ allowedHosts }).success;

test('"none" is a valid list of hosts only on its own', () => {
  assert.equal(accepts(['none']), true);
  assert.equal(accepts(['None']), true);
  assert.equal(accepts(['none', 'api.acme.com']), false);
  assert.equal(accepts(['api.acme.com']), true);
  assert.equal(accepts([]), true);
});
