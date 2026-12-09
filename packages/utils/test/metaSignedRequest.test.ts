// Meta's signed_request on the deauthorize and data deletion callbacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import { parseMetaSignedRequest } from '../src/metaSignedRequest.ts';

const SECRET = 'app-secret';

const sign = (payload: object, secret = SECRET) => {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  return `${signature}.${encoded}`;
};

test('a request signed with the app secret is read', async () => {
  assert.deepEqual(
    await parseMetaSignedRequest(
      sign({ algorithm: 'HMAC-SHA256', user_id: '1234', issued_at: 1700 }),
      SECRET
    ),
    { algorithm: 'HMAC-SHA256', user_id: '1234', issued_at: 1700 }
  );
});

test('another secret, a changed payload or junk is refused', async () => {
  const payload = { algorithm: 'HMAC-SHA256', user_id: '1234' };
  assert.equal(
    await parseMetaSignedRequest(sign(payload, 'other'), SECRET),
    null
  );
  const [signature] = sign(payload).split('.');
  const forged = Buffer.from(
    JSON.stringify({ ...payload, user_id: '999' })
  ).toString('base64url');
  assert.equal(
    await parseMetaSignedRequest(`${signature}.${forged}`, SECRET),
    null
  );
  assert.equal(await parseMetaSignedRequest('nope', SECRET), null);
  assert.equal(await parseMetaSignedRequest('a.b.c', SECRET), null);
  assert.equal(await parseMetaSignedRequest('aaaa.bnVsbA', SECRET), null);
});

test('another algorithm or a missing user is refused', async () => {
  assert.equal(
    await parseMetaSignedRequest(
      sign({ algorithm: 'none', user_id: '1234' }),
      SECRET
    ),
    null
  );
  assert.equal(
    await parseMetaSignedRequest(sign({ algorithm: 'HMAC-SHA256' }), SECRET),
    null
  );
});
