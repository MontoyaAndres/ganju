import { useEffect, useState } from 'react';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';

import { i18n } from '../../../lib';

interface Props {
  // The sign-in's API path, `.../messenger-connect` or `.../instagram-connect`.
  connectUrl: string;
  title: string;
  hint: string;
  // What the sign-in came back with, to ask for its list.
  pagesToken: string;
  // The server's outcome code, once one was picked or the list expired.
  onDone: (outcome: string) => void;
}

/** The sign-in shared several Pages or accounts: which one the bot answers. */
export const MetaAccountPicker = ({
  connectUrl,
  title,
  hint,
  pagesToken,
  onDone
}: Props) => {
  const c = i18n.useT(i18n.copy.COMMON);
  const [pages, setPages] = useState<{ id: string; name: string }[] | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    utils
      .fetcher({
        url: `${connectUrl}/pages`,
        config: {
          method: 'POST',
          credentials: 'include',
          body: JSON.stringify({ pages: pagesToken })
        }
      })
      .then(data => {
        if (!current) return;
        if (Array.isArray(data?.pages)) setPages(data.pages);
        else {
          onDone(typeof data?.outcome === 'string' ? data.outcome : 'expired');
        }
      })
      .catch(() => current && onDone('failed'));
    return () => {
      current = false;
    };
  }, [connectUrl, pagesToken]);

  const pick = async (pageId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const data = await utils.fetcher({
        url: `${connectUrl}/pick`,
        config: {
          method: 'POST',
          credentials: 'include',
          body: JSON.stringify({ pages: pagesToken, pageId })
        }
      });
      onDone(typeof data?.outcome === 'string' ? data.outcome : 'failed');
    } catch {
      onDone('failed');
    } finally {
      setBusy(false);
    }
  };

  if (!pages) return null;
  return (
    <UI.Modal
      open
      title={title}
      closeLabel={c('close')}
      onClose={() => !busy && onDone('canceled')}
    >
      <div className="messenger-pages">
        <p className="panel-toggle-hint">{hint}</p>
        {pages.map(page => (
          <UI.Button
            key={page.id}
            variant="outlined"
            size="small"
            disabled={busy}
            onClick={() => pick(page.id)}
          >
            <span className="button-text">{page.name}</span>
          </UI.Button>
        ))}
      </div>
    </UI.Modal>
  );
};
