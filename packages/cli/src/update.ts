import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { credentialsPath } from './credentials.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const LATEST = 'https://registry.npmjs.org/@ganju/cli/latest';

const parts = (version: string): number[] | null => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  return match ? match.slice(1).map(Number) : null;
};

/** Whether `latest` is a later release than `current`; false when unsure. */
export const isNewer = (latest: string, current: string): boolean => {
  const a = parts(latest);
  const b = parts(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
};

/**
 * Only for a person at a terminal: a pipeline pins its version on purpose, and
 * a line it didn't ask for is noise in its log.
 */
export const wantsUpdateNotice = (
  env: Record<string, string | undefined>,
  options: { tty: boolean; json: boolean; version: string }
): boolean =>
  options.tty &&
  !options.json &&
  parts(options.version) !== null &&
  !env.CI &&
  !env.GANJU_API_TOKEN &&
  !env.GANJU_NO_UPDATE_CHECK;

interface Cache {
  checkedAt: number;
  latest?: string;
}

const cachePath = (): string =>
  join(dirname(credentialsPath()), 'update-check.json');

const readCache = async (): Promise<Cache | null> => {
  try {
    const cache = JSON.parse(await readFile(cachePath(), 'utf8')) as Cache;
    return typeof cache.checkedAt === 'number' ? cache : null;
  } catch {
    return null;
  }
};

/**
 * The newer version on npm, if there is one. Asks npm at most once a day and
 * never fails or holds a command for long: no answer means no notice.
 */
export const newerVersion = async (
  current: string,
  now = Date.now()
): Promise<string | null> => {
  try {
    let cache = await readCache();
    if (!cache || now - cache.checkedAt > DAY_MS) {
      const response = await fetch(LATEST, {
        signal: AbortSignal.timeout(1500)
      }).catch(() => null);
      const body = response?.ok
        ? ((await response.json().catch(() => null)) as {
            version?: unknown;
          } | null)
        : null;
      // Written on a failure too, so an offline day costs one wait, not one
      // per command.
      cache = {
        checkedAt: now,
        latest: typeof body?.version === 'string' ? body.version : cache?.latest
      };
      // The folder the login is kept in, so as private as the login makes it.
      await mkdir(dirname(cachePath()), { recursive: true, mode: 0o700 });
      await writeFile(cachePath(), JSON.stringify(cache));
    }
    return cache.latest && isNewer(cache.latest, current) ? cache.latest : null;
  } catch {
    return null;
  }
};
