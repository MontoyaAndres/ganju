// When `ganju test` warns that a function writes to the real database.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { discardDraft, writesData } from '../src/commands/test.ts';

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

const fakeApi = (answer: () => Promise<unknown>) => {
  const calls: Array<{ path: string; method?: string }> = [];
  const api = {
    request: (path: string, init?: { method?: string }) => {
      calls.push({ path, method: init?.method });
      return answer();
    }
  };
  return { api: api as never, calls };
};
const draft = { id: 'v-1', version: 7, status: 'draft' };

test('a test removes the draft it uploaded', async () => {
  const { api, calls } = fakeApi(async () => ({}));
  await discardDraft(api, '/p/artifact', draft);
  assert.deepEqual(calls, [
    { path: '/p/artifact/custom-code/version/v-1', method: 'DELETE' }
  ]);
});

test('--keep-draft leaves it, and an older API never fails the test', async () => {
  const kept = fakeApi(async () => ({}));
  await discardDraft(kept.api, '/p/artifact', draft, true);
  assert.equal(kept.calls.length, 0);

  const old = fakeApi(async () => {
    throw new Error('Not Found');
  });
  await discardDraft(old.api, '/p/artifact', draft);
  assert.equal(old.calls.length, 1);
});
