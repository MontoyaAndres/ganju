import { test } from 'node:test';
import assert from 'node:assert/strict';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { jwt } from 'better-auth/plugins/jwt';
import { oauthProvider } from '@better-auth/oauth-provider';

import { OAUTH_CLIENT_REGISTRATION } from '../src/utils/oauthRegistration';

const baseURL = 'http://localhost:8080';

const auth = betterAuth({
  baseURL,
  basePath: '/auth',
  secret: 'test-secret-that-is-long-enough-for-better-auth',
  database: memoryAdapter({}),
  logger: { disabled: true },
  plugins: [
    jwt(),
    oauthProvider({
      loginPage: `${baseURL}/login`,
      consentPage: `${baseURL}/consent`,
      silenceWarnings: { oauthAuthServerConfig: true, openidConfig: true },
      ...OAUTH_CLIENT_REGISTRATION
    })
  ]
});

const register = async (redirectUri: string) => {
  const res = await auth.handler(
    new Request(`${baseURL}/auth/oauth2/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'test client',
        redirect_uris: [redirectUri],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none'
      })
    })
  );
  return {
    status: res.status,
    body: (await res.json()) as Record<string, unknown>
  };
};

test('a desktop client with a loopback callback registers as native', async () => {
  for (const uri of [
    'http://localhost:53682/callback',
    'http://127.0.0.1:53682/callback',
    'http://[::1]:53682/callback'
  ]) {
    const { status, body } = await register(uri);
    assert.ok(status < 300, `${uri}: ${JSON.stringify(body)}`);
    assert.equal(body.application_type, 'native', uri);
  }
});

test('a website client needs https', async () => {
  const ok = await register('https://example.com/callback');
  assert.ok(ok.status < 300, JSON.stringify(ok.body));
  assert.equal(ok.body.application_type, 'web');

  const refused = await register('http://example.com/callback');
  assert.equal(refused.status, 400);
  assert.equal(refused.body.error, 'invalid_redirect_uri');
});
