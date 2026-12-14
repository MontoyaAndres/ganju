import {
  bytesToBase64,
  toBase64Url,
  fromBase64Url,
  base64ToBytes
} from './base64';

// A short-lived value signed by this deployment: data that travels through a
// URL (an OAuth state, a link handed to a platform) and must come back
// unchanged. The purpose is part of what is signed, so a token minted for one
// job never verifies for another while they share one secret.

const encoder = new TextEncoder();

const importKey = (secret: string): Promise<CryptoKey> =>
  crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );

interface SignedBody<T> {
  p: string;
  exp: number;
  d: T;
}

export const mintSignedToken = async <T>(
  purpose: string,
  data: T,
  secret: string,
  ttlMs: number,
  now: number = Date.now()
): Promise<string> => {
  const body: SignedBody<T> = {
    p: purpose,
    exp: Math.ceil((now + ttlMs) / 1000),
    d: data
  };
  const payload = toBase64Url(
    bytesToBase64(encoder.encode(JSON.stringify(body)))
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    await importKey(secret),
    encoder.encode(payload)
  );
  return `${payload}.${toBase64Url(bytesToBase64(new Uint8Array(signature)))}`;
};

/** The data, or null when the token is malformed, expired, forged or for another purpose. */
export const verifySignedToken = async <T>(
  token: string,
  purpose: string,
  secret: string,
  now: number = Date.now()
): Promise<T | null> => {
  const separator = token.lastIndexOf('.');
  if (separator <= 0 || !secret) return null;
  const payload = token.slice(0, separator);
  let valid = false;
  try {
    valid = await crypto.subtle.verify(
      'HMAC',
      await importKey(secret),
      new Uint8Array(base64ToBytes(fromBase64Url(token.slice(separator + 1)))),
      encoder.encode(payload)
    );
  } catch {
    return null;
  }
  if (!valid) return null;
  let body: Partial<SignedBody<T>>;
  try {
    body = JSON.parse(
      new TextDecoder().decode(base64ToBytes(fromBase64Url(payload)))
    );
  } catch {
    return null;
  }
  if (!body || typeof body !== 'object' || body.p !== purpose) return null;
  if (typeof body.exp !== 'number' || body.exp * 1000 < now) return null;
  return (body.d ?? null) as T | null;
};
