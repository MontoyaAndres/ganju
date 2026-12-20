import { db } from '@ganju/db';

import type { EnvSource } from '@ganju/utils';
import type { Bindings } from '../types';

export const runCommentPrune = (
  source: EnvSource & { env: Bindings }
): Promise<void> =>
  db.channels
    .pruneComments(db.create(source))
    .catch(error => console.error('comment-prune-failed', error));
