const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

// Everything else a caller sets may carry a credential, whatever its name.
const CROSS_ORIGIN_HEADERS = new Set([
  'accept',
  'accept-language',
  'content-type',
  'user-agent'
]);

export class RedirectRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RedirectRefusedError';
  }
}

export interface ScreenedFetchInit {
  method: string;
  headers: Headers;
  body?: string;
  signal?: AbortSignal;
}

/**
 * `fetch` with each redirect followed by hand. `screen` returns why a URL may
 * not be requested, or null; it runs on every hop, the first included. Once a
 * redirect leaves the origin, only headers that can't hold a credential go on.
 */
export const screenedFetch = async (
  url: string,
  init: ScreenedFetchInit,
  screen: (url: URL) => string | null,
  fetchImpl: typeof fetch = fetch
): Promise<Response> => {
  let current = new URL(url);
  let { method, body } = init;
  let headers = new Headers(init.headers);

  for (let hop = 0; ; hop++) {
    const refused = screen(current);
    if (refused) throw new RedirectRefusedError(refused);

    const response = await fetchImpl(current.toString(), {
      method,
      headers,
      body,
      redirect: 'manual',
      signal: init.signal
    });
    const location = response.headers.get('location');
    if (!REDIRECT_STATUSES.has(response.status) || !location) return response;

    await response.body?.cancel().catch(() => undefined);
    if (hop >= MAX_REDIRECTS) {
      throw new RedirectRefusedError('too many redirects');
    }

    let next: URL;
    try {
      next = new URL(location, current);
    } catch {
      throw new RedirectRefusedError('the redirect address is invalid');
    }

    if (next.origin !== current.origin) {
      headers = new Headers(
        [...headers].filter(([name]) => CROSS_ORIGIN_HEADERS.has(name))
      );
    }
    // As browsers do: 303 always becomes a GET, 301 and 302 only from a POST.
    if (
      (response.status === 303 && method !== 'GET' && method !== 'HEAD') ||
      ((response.status === 301 || response.status === 302) &&
        method === 'POST')
    ) {
      method = 'GET';
      body = undefined;
      headers.delete('content-type');
    }
    current = next;
  }
};
