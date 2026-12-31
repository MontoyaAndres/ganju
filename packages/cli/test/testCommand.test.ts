// When `ganju test` warns that a function writes to the real database.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { writesData } from '../src/commands/test.ts';

test('every ctx.data call that changes rows counts as a write', () => {
  for (const method of ['insert', 'update', 'delete', 'write']) {
    assert.equal(writesData(`await e.data.${method}([])`), true, method);
  }
});

test('reads do not', () => {
  for (const method of ['describe', 'query', 'search', 'run']) {
    assert.equal(writesData(`await e.data.${method}("menu")`), false, method);
  }
});
