import { useEffect, useState } from 'react';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';

import { i18n } from '../../../lib';
import { templateStatusLabel } from './templates';

// Who hears on their own WhatsApp when the bot hands a chat over, and the
// template that lets the alert through past WhatsApp's 24-hour window.

interface Props {
  // The channel's API path, `/organization/:id/project/:id/channel/:id`.
  channelBase: string;
  config: unknown;
  saving: boolean;
  onSave: (alertNumbers: string[]) => void;
}

interface TemplateRow {
  name: string;
  language: string;
  status: string;
}

export const HandoffAlerts = ({
  channelBase,
  config,
  saving,
  onSave
}: Props) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const tt = i18n.useT(i18n.copy.WHATSAPP_TEMPLATES);
  const snackbar = UI.Alert.useSnackbar();
  const saved = utils.resolveAlertNumbers(config);
  const [templates, setTemplates] = useState<TemplateRow[] | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadTemplates = () =>
    utils
      .fetcher({
        url: `${channelBase}/whatsapp/template`,
        config: { credentials: 'include' }
      })
      .then(data =>
        setTemplates(
          ((data?.templates ?? []) as TemplateRow[]).filter(
            row => row.name === utils.HANDOFF_ALERT_TEMPLATE_NAME
          )
        )
      )
      .catch(() => setTemplates([]));

  useEffect(() => {
    loadTemplates();
  }, [channelBase]);

  const submitTemplate = async () => {
    setSubmitting(true);
    try {
      for (const template of utils.HANDOFF_ALERT_TEMPLATES) {
        if (templates?.some(row => row.language === template.language)) {
          continue;
        }
        const data = await utils.fetcher({
          url: `${channelBase}/whatsapp/template`,
          config: {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: utils.HANDOFF_ALERT_TEMPLATE_NAME,
              language: template.language,
              category: 'UTILITY',
              body: template.body,
              examples: [...template.examples],
              labels: utils.HANDOFF_ALERT_TEMPLATE_LABELS
            })
          }
        });
        if (!data || data.error) {
          snackbar.error(
            typeof data?.error === 'string'
              ? data.error
              : t('alertTemplateFailed')
          );
          return;
        }
      }
      snackbar.success(t('alertTemplateSent'));
    } finally {
      // Also after a failure: one language may have gone through.
      await loadTemplates();
      setSubmitting(false);
    }
  };

  // A language still to send: none yet, or one failed the first time.
  const missing =
    !!templates &&
    utils.HANDOFF_ALERT_TEMPLATES.some(
      template => !templates.some(row => row.language === template.language)
    );
  const approved = templates?.some(
    row => row.status === utils.WHATSAPP_TEMPLATE_STATUS_APPROVED
  );
  // Meta may still approve it: anything else (rejected, paused, disabled)
  // needs the owner.
  const waiting = templates?.some(
    row => row.status === 'PENDING' || row.status === 'IN_APPEAL'
  );
  const status = !templates
    ? null
    : approved
      ? t('alertTemplateApproved')
      : templates.length > 0
        ? waiting
          ? t('alertTemplateWaiting')
          : t('alertTemplateStopped', {
              status: [
                ...new Set(
                  templates.map(row => templateStatusLabel(tt, row.status))
                )
              ].join(', ')
            })
        : t('alertTemplateMissing');

  return (
    <div className="handoff-alerts">
      <UI.Input
        key={saved.join(',')}
        label={t('alertNumbers')}
        name="alertNumbers"
        size="small"
        placeholder="+57 300 123 4567, +57 310 765 4321"
        defaultValue={saved.map(number => `+${number}`).join(', ')}
        disabled={saving}
        helperText={t('alertNumbersHint')}
        onBlur={e => {
          const next = e.target.value
            .split(/[,;\n]/)
            .map(value => value.trim())
            .filter(Boolean);
          const cleaned = utils.resolveAlertNumbers({ alertNumbers: next });
          // Checked before "nothing changed": a bad extra number must say so.
          const typed = new Set(next.map(value => value.replace(/\D/g, '')));
          if (cleaned.length !== typed.size) {
            snackbar.error(t('alertNumbersInvalid'));
            return;
          }
          if (cleaned.join(',') === saved.join(',')) return;
          onSave(cleaned.map(number => `+${number}`));
        }}
      />
      {saved.length > 0 && status && (
        <div className="handoff-alerts-template">
          <p className="handoff-alerts-hint">{status}</p>
          {missing && (
            <UI.Button
              size="small"
              variant="outlined"
              disabled={submitting}
              onClick={submitTemplate}
            >
              <span className="button-text">{t('alertTemplateSubmit')}</span>
            </UI.Button>
          )}
        </div>
      )}
    </div>
  );
};
