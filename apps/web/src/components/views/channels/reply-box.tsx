import { useEffect, useMemo, useState } from 'react';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';

import { i18n } from '../../../lib';

// A person on the team answers the customer from the conversation. On
// WhatsApp, past 24 hours since the customer last wrote, Meta only takes an
// approved template.

interface Template {
  name: string;
  language: string;
  body: string;
  variableCount: number;
  status: string;
  sendable: boolean;
  headerFormat: string | null;
  headerResource: { id: string } | null;
}

interface Props {
  // The channel's API path, `/organization/:id/project/:id/channel/:id`.
  channelBase: string;
  platform: string;
  conversationId: string;
  scope: string;
  // When the customer last wrote, if they have.
  lastCustomerAt: string | null;
  onSent: () => void;
  // A teammate took the chat before this reply went out.
  onHeld: () => void;
  // The text box gained or lost focus: on a phone, the keyboard is up.
  onTyping?: (typing: boolean) => void;
}

const WINDOW_MS = 24 * 60 * 60 * 1000;

const templateKey = (template: { name: string; language: string }) =>
  `${template.name}\u0000${template.language}`;

export const ReplyBox = ({
  channelBase,
  platform,
  conversationId,
  scope,
  lastCustomerAt,
  onSent,
  onHeld,
  onTyping
}: Props) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const snackbar = UI.Alert.useSnackbar();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [templateId, setTemplateId] = useState('');
  const [params, setParams] = useState<string[]>([]);

  const needsTemplate =
    platform === utils.constants.CHANNEL_PLATFORM_WHATSAPP &&
    (!lastCustomerAt || Date.now() - Date.parse(lastCustomerAt) >= WINDOW_MS);

  useEffect(() => {
    if (!needsTemplate) return;
    utils
      .fetcher({
        url: `${channelBase}/whatsapp/template`,
        config: { credentials: 'include' }
      })
      .then(data =>
        setTemplates(
          ((data?.templates ?? []) as Template[]).filter(
            template =>
              template.status === 'APPROVED' &&
              template.sendable &&
              // A media header goes with the file it was made with.
              (!template.headerFormat ||
                template.headerFormat === 'TEXT' ||
                !!template.headerResource)
          )
        )
      )
      .catch(() => setTemplates([]));
  }, [channelBase, needsTemplate]);

  // A text box removed while focused fires no blur.
  useEffect(() => () => onTyping?.(false), [onTyping, needsTemplate]);

  const template = useMemo(
    () => templates?.find(item => templateKey(item) === templateId) ?? null,
    [templates, templateId]
  );

  if (scope !== utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE) {
    return <p className="reply-box-hint">{t('replyGroupsLater')}</p>;
  }

  const send = async () => {
    if (sending) return;
    const body = needsTemplate
      ? template && {
          template: {
            name: template.name,
            language: template.language,
            params: params.map(param => param.trim())
          }
        }
      : text.trim() && { text: text.trim() };
    if (!body) return;
    setSending(true);
    try {
      const data = await utils.fetcher({
        url: `${channelBase}/conversation/${conversationId}/reply`,
        config: {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }
      });
      if (data && !data.error && data.messageId) {
        setText('');
        setTemplateId('');
        setParams([]);
        onSent();
      } else if (data?.code === 'held') {
        snackbar.error(t('inboxHeldToast'));
        onHeld();
      } else {
        snackbar.error(
          typeof data?.error === 'string' ? data.error : t('replyFailed')
        );
      }
    } catch {
      snackbar.error(t('replyFailed'));
    } finally {
      setSending(false);
    }
  };

  const preview = template
    ? template.body.replace(
        /\{\{\s*(\d+)\s*\}\}/g,
        (match, n: string) => params[Number(n) - 1]?.trim() || match
      )
    : '';
  const ready = needsTemplate
    ? !!template &&
      params.length === template.variableCount &&
      params.every(param => param.trim())
    : !!text.trim();

  return (
    <div className="reply-box">
      {needsTemplate ? (
        <>
          <p className="reply-box-hint">{t('replyNeedsTemplate')}</p>
          {templates && templates.length === 0 ? (
            <p className="reply-box-hint">{t('replyNoTemplates')}</p>
          ) : (
            <UI.Select
              label={t('replyTemplate')}
              name="replyTemplate"
              value={templateId}
              disabled={sending || !templates}
              options={(templates ?? []).map(item => ({
                label: `${item.name} (${item.language})`,
                value: templateKey(item)
              }))}
              onChange={e => {
                const value = e.target.value as string;
                const next = templates?.find(
                  item => templateKey(item) === value
                );
                setTemplateId(value);
                setParams(Array(next?.variableCount ?? 0).fill(''));
              }}
            />
          )}
          {params.map((param, i) => (
            <UI.Input
              key={i}
              label={`{{${i + 1}}}`}
              size="small"
              value={param}
              disabled={sending}
              onChange={e =>
                setParams(prev =>
                  prev.map((value, k) => (k === i ? e.target.value : value))
                )
              }
            />
          ))}
          {template && <p className="reply-box-preview">{preview}</p>}
        </>
      ) : (
        <>
          <UI.ChatComposer
            value={text}
            onChange={setText}
            onSubmit={send}
            placeholder={sending ? t('replySending') : t('replyLabel')}
            busy={sending}
            sendLabel={t('replySend')}
            submitOn="mod-enter"
            onFocus={() => onTyping?.(true)}
            onBlur={() => onTyping?.(false)}
          />
          <p className="reply-box-hint is-below">{t('replyHint')}</p>
        </>
      )}
      {needsTemplate && (
        <div className="reply-box-actions">
          <p className="reply-box-hint">{t('replyHint')}</p>
          <UI.Button
            variant="contained"
            size="small"
            disabled={sending || !ready}
            onClick={send}
          >
            <span className="button-text">
              {sending ? t('replySending') : t('replySend')}
            </span>
          </UI.Button>
        </div>
      )}
    </div>
  );
};
