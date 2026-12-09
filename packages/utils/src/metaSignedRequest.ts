import { base64ToBytes, base64UrlToUtf8, fromBase64Url } from './base64';

// Meta's deauthorize and data deletion callbacks post a `signed_request`:
// `<signature>.<payload>`, both base64url, the signature an HMAC-SHA256 of
// the encoded payload keyed with the app secret.

export interface MetaSignedRequest {
  algorithm: string;
  user_id: string;
  issued_at?: number;
}

/** The payload when the signature holds, null for anything else. */
export const parseMetaSignedRequest = async (
  signedRequest: string,
  appSecret: string
): Promise<MetaSignedRequest | null> => {
  const [signature, payload, ...rest] = signedRequest.split('.');
  if (!signature || !payload || rest.length > 0 || !appSecret) return null;
  let expected: Uint8Array;
  let data: Partial<MetaSignedRequest>;
  try {
    expected = base64ToBytes(fromBase64Url(signature));
    data = JSON.parse(base64UrlToUtf8(payload));
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  if (String(data.algorithm).toUpperCase() !== 'HMAC-SHA256') return null;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    expected as BufferSource,
    new TextEncoder().encode(payload)
  );
  if (!valid || !data.user_id) return null;
  return {
    algorithm: String(data.algorithm),
    user_id: String(data.user_id),
    ...(typeof data.issued_at === 'number' ? { issued_at: data.issued_at } : {})
  };
};
