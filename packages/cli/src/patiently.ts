import { isApiError } from './errors.js';
import { warn } from './output.js';

const MAX_RATE_LIMIT_WAITS = 5;

// A 429 means the request never ran, so a long batch waits instead of
// stopping halfway.
export const patiently = async <T>(send: () => Promise<T>): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (
        !isApiError(error) ||
        error.status !== 429 ||
        attempt > MAX_RATE_LIMIT_WAITS
      ) {
        throw error;
      }
      const seconds = error.retryAfter ?? 60;
      warn(`rate limited; waiting ${seconds}s before going on`);
      await new Promise(resolve => setTimeout(resolve, seconds * 1000));
    }
  }
};
