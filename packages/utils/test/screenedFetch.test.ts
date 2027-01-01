import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RedirectRefusedError, screenedFetch } from '../src/screenedFetch';
import { isBlockedUrl } from '../src/ssrf';

type Call = { url: string; method: string; headers: Headers; body: unknown };

const stub = (answers: Array<[number, string?]>) => {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    assert.equal(init.redirect, 'manual');
    calls.push({
      url,
      method: init.method!,
      headers: new Headers(init.headers),
      body: init.body
    });
    const [status, location] = answers[calls.length - 1] ?? [200];
    return new Response(null, {
      status,
      headers: location ? { location } : {}
    });
  }) as unknown as typeof fetch;
  return { calls, impl };
};

const screen = (url: URL) =>
  isBlockedUrl(url.toString()) ? `blocked ${url.hostname}` : null;

const request = (method = 'GET', body?: string) => ({
  method,
  body,
  headers: new Headers({
    'X-Api-Key': 'secret',
    Authorization: 'Bearer secret',
    Accept: 'application/json',
    ...(body ? { 'Content-Type': 'application/json' } : {})
  })
});

test('a redirect to a private address is never requested', async () => {
  for (const target of [
    'http://169.254.169.254/latest/meta-data',
    'http://127.0.0.1/',
    'http://[::1]/',
    'file:///etc/passwd'
  ]) {
    const { calls, impl } = stub([[302, target]]);
    await assert.rejects(
      screenedFetch('https://api.example.com/', request(), screen, impl),
      RedirectRefusedError
    );
    assert.equal(calls.length, 1, target);
  }
});

test('a blocked first address is never requested', async () => {
  const { calls, impl } = stub([]);
  await assert.rejects(
    screenedFetch('http://10.0.0.1/', request(), screen, impl),
    RedirectRefusedError
  );
  assert.equal(calls.length, 0);
});

test('credentials stay on the origin they were set for', async () => {
  const { calls, impl } = stub([
    [302, '/v2'],
    [302, 'https://other.example.net/'],
    [302, 'https://api.example.com/back']
  ]);
  await screenedFetch('https://api.example.com/v1', request(), screen, impl);
  assert.deepEqual(
    calls.map(c => [
      c.url,
      c.headers.get('x-api-key'),
      c.headers.get('authorization'),
      c.headers.get('accept')
    ]),
    [
      [
        'https://api.example.com/v1',
        'secret',
        'Bearer secret',
        'application/json'
      ],
      [
        'https://api.example.com/v2',
        'secret',
        'Bearer secret',
        'application/json'
      ],
      ['https://other.example.net/', null, null, 'application/json'],
      ['https://api.example.com/back', null, null, 'application/json']
    ]
  );
});

test('a downgrade to http or another port drops credentials', async () => {
  for (const target of [
    'http://api.example.com/',
    'https://api.example.com:8443/'
  ]) {
    const { calls, impl } = stub([[307, target]]);
    await screenedFetch('https://api.example.com/', request(), screen, impl);
    assert.equal(calls[1].headers.get('x-api-key'), null, target);
  }
});

test('the method and body follow the redirect status', async () => {
  for (const [status, method, expected, body] of [
    [301, 'POST', 'GET', undefined],
    [302, 'POST', 'GET', undefined],
    [303, 'PUT', 'GET', undefined],
    [302, 'PUT', 'PUT', '{}'],
    [307, 'POST', 'POST', '{}'],
    [308, 'POST', 'POST', '{}']
  ] as const) {
    const { calls, impl } = stub([[status, '/next']]);
    await screenedFetch(
      'https://api.example.com/',
      request(method, '{}'),
      screen,
      impl
    );
    assert.equal(calls[1].method, expected, `${status} ${method}`);
    assert.equal(calls[1].body, body, `${status} ${method}`);
  }
});

test('a redirect loop stops', async () => {
  const { calls, impl } = stub(Array(20).fill([302, '/again']));
  await assert.rejects(
    screenedFetch('https://api.example.com/', request(), screen, impl),
    /too many redirects/
  );
  assert.equal(calls.length, 6);
});
