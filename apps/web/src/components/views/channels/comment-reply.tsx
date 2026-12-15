import { useEffect, useState } from 'react';
import Switch from '@mui/material/Switch';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';
import type { CommentReplyConfig } from '@ganju/utils';

import { i18n } from '../../../lib';

// Comment-to-DM: who gets a private message for commenting on the account's
// posts, and what it says.

interface Props {
  // The channel's API path, `/organization/:id/project/:id/channel/:id`.
  channelBase: string;
  config: unknown;
  saving: boolean;
  // Whether it was saved.
  onSave: (commentReply: CommentReplyConfig) => Promise<boolean>;
}

interface Stats {
  sent: number;
  failed: number;
  limited: number;
  lastError: string | null;
}

const LIMITS = [100, 500, 1000, 2000];

const splitKeywords = (value: string) => [
  ...new Set(
    value
      .split(/[,;\n]/)
      .map(keyword => keyword.trim())
      .filter(Boolean)
  )
];

export const CommentReply = ({
  channelBase,
  config,
  saving,
  onSave
}: Props) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const saved = utils.resolveCommentReply(config);
  const savedKey = JSON.stringify(saved);
  const [draft, setDraft] = useState(saved);
  const [keywords, setKeywords] = useState(saved.keywords.join(', '));
  const [stats, setStats] = useState<Stats | null>(null);

  // Saved here or somewhere else: the form shows what is stored.
  useEffect(() => {
    setDraft(saved);
    setKeywords(saved.keywords.join(', '));
  }, [savedKey, channelBase]);

  useEffect(() => {
    let current = true;
    setStats(null);
    if (!saved.enabled) return;
    utils
      .fetcher({
        url: `${channelBase}/instagram/comments`,
        config: { credentials: 'include' }
      })
      .then(data => {
        if (current && data && !data.error) setStats(data as Stats);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [channelBase, saved.enabled]);

  const set = (patch: Partial<CommentReplyConfig>) =>
    setDraft(current => ({ ...current, ...patch }));

  const next: CommentReplyConfig = {
    ...draft,
    keywords: splitKeywords(keywords),
    message: draft.message.trim(),
    publicReply: draft.publicReply.trim()
  };
  const tooLong =
    new TextEncoder().encode(next.message).length >
    utils.COMMENT_MESSAGE_MAX_BYTES;
  const badKeywords =
    next.keywords.length > utils.COMMENT_KEYWORDS_MAX ||
    next.keywords.some(keyword => keyword.length > utils.COMMENT_KEYWORD_MAX);
  const publicTooLong =
    next.publicReply.length > utils.COMMENT_PUBLIC_REPLY_MAX;
  const ready =
    !!next.message &&
    (next.everyComment || next.keywords.length > 0) &&
    !tooLong &&
    !badKeywords &&
    !publicTooLong;
  const changed =
    JSON.stringify({ ...next, enabled: saved.enabled }) !== savedKey;

  return (
    <div className="comment-reply">
      <div className="panel-toggle-row">
        <div>
          <p className="panel-toggle-label">{t('commentToggle')}</p>
          <p className="panel-toggle-hint">{t('commentHint')}</p>
        </div>
        <Switch
          checked={draft.enabled}
          disabled={saving}
          onChange={(_, checked) => {
            set({ enabled: checked });
            // Off at once; on waits for a message and is saved with it.
            if (!checked && saved.enabled) {
              onSave({ ...saved, enabled: false }).then(done => {
                // Still on at the server: the switch says so.
                if (!done) set({ enabled: true });
              });
            }
          }}
        />
      </div>
      {draft.enabled && (
        <>
          <UI.Select
            label={t('commentWhich')}
            name="commentWhich"
            value={draft.everyComment ? 'every' : 'keywords'}
            disabled={saving}
            options={[
              { label: t('commentWithKeywords'), value: 'keywords' },
              { label: t('commentEvery'), value: 'every' }
            ]}
            onChange={e => set({ everyComment: e.target.value === 'every' })}
          />
          {!draft.everyComment && (
            <UI.Input
              label={t('commentKeywords')}
              name="commentKeywords"
              size="small"
              placeholder={t('commentKeywordsExample')}
              value={keywords}
              disabled={saving}
              error={badKeywords}
              helperText={
                badKeywords
                  ? t('commentKeywordsInvalid', {
                      count: utils.COMMENT_KEYWORDS_MAX,
                      length: utils.COMMENT_KEYWORD_MAX
                    })
                  : t('commentKeywordsHint')
              }
              onChange={e => setKeywords(e.target.value)}
            />
          )}
          <UI.Input
            label={t('commentMessage')}
            name="commentMessage"
            size="small"
            multiline
            minRows={3}
            placeholder={t('commentMessageExample')}
            value={draft.message}
            disabled={saving}
            error={tooLong}
            helperText={t(
              tooLong ? 'commentMessageTooLong' : 'commentMessageHint'
            )}
            onChange={e => set({ message: e.target.value })}
          />
          <UI.Input
            label={t('commentPublic')}
            name="commentPublic"
            size="small"
            placeholder={t('commentPublicExample')}
            value={draft.publicReply}
            disabled={saving}
            error={publicTooLong}
            helperText={
              publicTooLong
                ? t('commentPublicTooLong', {
                    count: utils.COMMENT_PUBLIC_REPLY_MAX
                  })
                : t('commentPublicHint')
            }
            onChange={e => set({ publicReply: e.target.value })}
          />
          <UI.Select
            label={t('commentLimit')}
            name="commentLimit"
            value={String(draft.dailyLimit)}
            disabled={saving}
            helperText={t('commentLimitHint')}
            options={[...new Set([...LIMITS, draft.dailyLimit])]
              .sort((a, b) => a - b)
              .map(limit => ({
                label: t(
                  limit === utils.COMMENT_DAILY_LIMIT_DEFAULT
                    ? 'commentLimitRecommended'
                    : 'commentLimitValue',
                  { count: t.n(limit) }
                ),
                value: String(limit)
              }))}
            onChange={e => set({ dailyLimit: Number(e.target.value) })}
          />
          <UI.Button
            variant="contained"
            size="small"
            disabled={saving || !ready || (saved.enabled && !changed)}
            onClick={() => onSave({ ...next, enabled: true })}
          >
            <span className="button-text">
              {t(saved.enabled ? 'commentSave' : 'commentTurnOn')}
            </span>
          </UI.Button>
          {saved.enabled && stats && (
            <p className="panel-toggle-hint">
              {t('commentStats', { count: t.n(stats.sent) })}
              {stats.limited > 0 &&
                ` ${t('commentStatsLimited', { count: t.n(stats.limited) })}`}
              {stats.failed > 0 &&
                ` ${t('commentStatsFailed', {
                  count: t.n(stats.failed),
                  error: stats.lastError ?? ''
                })}`}
            </p>
          )}
        </>
      )}
    </div>
  );
};
