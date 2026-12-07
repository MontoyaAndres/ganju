import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/router';
import { Theme, useTheme } from '@emotion/react';
import { UI } from '@ganju/ui';
import Switch from '@mui/material/Switch';
import { utils } from '@ganju/utils';

import { i18n } from '../../../lib';

interface BillingLimits {
  maxProjects: number | null;
  maxToolsPerArtifact: number | null;
  maxPromptsPerArtifact: number | null;
  maxChannelsPerArtifact: number | null;
  maxRawStorageBytes: number | null;
  maxEmbeddedBytes: number | null;
  monthlyMessageCap: number | null;
  // How many messages/mo run on our shared AI model before the higher shared
  // rate applies. Present in the billing payload (full PlanLimits is
  // serialized); used for the note on the messages row.
  includedSharedMessages: number;
  canInvite: boolean;
  includedMessages: number;
  includedEmbeddedBytes: number;
  // Custom-tool invocations included per month. Free's is 0 — it cannot deploy
  // code — so the row only renders on a paid plan.
  includedToolCalls: number;
}

interface BillingStatus {
  plan: string;
  // Without a plan the org can build, but its bots, MCP and Assistant are off.
  noPlan?: boolean;
  // When Free stops, while the organization is still on Free.
  freeEndsAt?: string | null;
  limits: BillingLimits;
  trial?: {
    // Whether a checkout would start with a trial (the owner never had one).
    available: boolean;
    days: number;
    active: boolean;
    endsAt: string | null;
    builderCredits: number;
    sharedMessages: number;
  };
  usage: {
    projectCount: number;
    rawBytes: number;
    embeddedBytes: number;
    messagesUsed: number;
    messageCap: number | null;
    sharedMessagesUsed: number;
    includedSharedMessages: number;
    toolCallsUsed: number;
    includedToolCalls: number;
    voiceNotes?: { count: number; seconds: number; onPlatformKey: number };
    files?: { count: number; onPlatformKey: number };
    builder?: {
      used: number;
      included: number;
      cap: number;
      allowed: boolean;
      llmId: string | null;
      alerts: boolean;
    };
    data?: {
      storageBytes?: number;
      rowsRead: number;
      rowsWritten: number;
      requests: number;
      peakMb: number;
      triggerRuns: number;
    };
  };
  subscription: {
    status: string;
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: string | null;
    customDomain: boolean;
    hasBillingAccount: boolean;
  } | null;
  pricing: {
    proBaseUsd: number;
    includedMessages: number;
    includedSharedMessages: number;
    includedEmbeddedGb: number;
    messagePer1kUsd: number;
    sharedMessagePer1kUsd: number;
    embeddedPerGbUsd: number;
    includedToolCalls: number;
    toolCallPerMillionUsd: number;
    customDomainUsd: number;
    builderPer100CreditsUsd: number;
  };
}

interface BillingManagerProps {
  organizationId: string;
  // Scrolls the settings page to the Models section, so the shared-model note can
  // link the owner straight to where they connect a key.
  onGoToModels?: () => void;
}

// One usage row: a label, "used / limit" caption and a progress bar. A null
// limit with no allowance renders as "Unlimited" (no bar). `overageRate` marks
// a paid allowance that bills beyond the limit rather than blocking — going
// over is shown amber + a billed note, vs red for a hard (Free) cap.
const UsageRow = (props: {
  theme: Theme;
  label: string;
  used: number;
  limit: number | null;
  render: (n: number) => string;
  overageRate?: string;
  hint?: ReactNode;
  unlimitedText: string;
  includedText: string;
  overText: (amount: string, rate: string) => string;
}) => {
  const {
    theme,
    label,
    used,
    limit,
    render,
    overageRate,
    hint,
    unlimitedText,
    includedText,
    overText
  } = props;
  const pct =
    limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const over = limit != null && used > limit;
  const overColor = overageRate ? theme.colors.corn : theme.colors.roman;
  return (
    <div style={{ marginBottom: 14 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 13,
          marginBottom: 6
        }}
      >
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span style={{ opacity: 0.75 }}>
          {render(used)}
          {limit != null
            ? ` / ${render(limit)}${overageRate ? ` ${includedText}` : ''}`
            : ` · ${unlimitedText}`}
        </span>
      </div>
      {limit != null && (
        <div
          style={{
            height: 6,
            borderRadius: 999,
            background: 'rgba(0,0,0,0.08)',
            overflow: 'hidden'
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${pct}%`,
              background: over ? overColor : theme.colors.indigo,
              transition: 'width 0.3s ease'
            }}
          />
        </div>
      )}
      {over && overageRate && (
        <div style={{ fontSize: 12, color: overColor, marginTop: 4 }}>
          {overText(render(used - (limit as number)), overageRate)}
        </div>
      )}
      {hint && (
        <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>{hint}</div>
      )}
    </div>
  );
};

// Whether the owner and admins are emailed when an action breaks.
const BuilderAlertsField = (props: {
  organizationId: string;
  alerts: boolean;
  onSaved: () => void;
}) => {
  const { organizationId, alerts, onSaved } = props;
  const t = i18n.useT(i18n.copy.SETTINGS);
  const snackbar = UI.Alert.useSnackbar();
  const [saving, setSaving] = useState(false);

  const toggle = async (next: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      const data = await utils.fetcher({
        url: `/organization/${organizationId}/builder/settings`,
        config: {
          method: 'PUT',
          credentials: 'include',
          body: JSON.stringify({ alerts: next })
        }
      });
      if (utils.isApiError(data)) {
        snackbar.error(utils.getApiErrorMessage(data, t('toastBillingFailed')));
        return;
      }
      onSaved();
    } catch {
      snackbar.error(t('toastBillingFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <label className="settings-toggle-row" style={{ marginBottom: 14 }}>
      <Switch
        checked={alerts}
        disabled={saving}
        onChange={(_, checked) => toggle(checked)}
      />
      {t('builderAlerts')}
    </label>
  );
};

// The extra assistant credits a period may use, past the included ones.
const BuilderCapField = (props: {
  organizationId: string;
  cap: number;
  per100Usd: number;
  onSaved: () => void;
}) => {
  const { organizationId, cap, per100Usd, onSaved } = props;
  const t = i18n.useT(i18n.copy.SETTINGS);
  const snackbar = UI.Alert.useSnackbar();
  const [value, setValue] = useState(String(cap));
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(String(cap)), [cap]);

  const parsed = Number(value);
  const valid =
    value.trim() !== '' &&
    Number.isInteger(parsed) &&
    parsed >= 0 &&
    parsed <= utils.constants.BUILDER_MAX_CREDIT_CAP;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    try {
      const data = await utils.fetcher({
        url: `/organization/${organizationId}/builder/settings`,
        config: {
          method: 'PUT',
          credentials: 'include',
          body: JSON.stringify({ creditCap: parsed })
        }
      });
      if (utils.isApiError(data)) {
        snackbar.error(utils.getApiErrorMessage(data, t('toastBillingFailed')));
        return;
      }
      snackbar.success(t('builderCapSaved'));
      onSaved();
    } catch {
      snackbar.error(t('toastBillingFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'flex-start',
        marginBottom: 14
      }}
    >
      <UI.Input
        label={t('builderCapLabel')}
        name="builderCreditCap"
        type="number"
        size="small"
        value={value}
        error={!valid}
        helperText={t('builderCapHelp', {
          usd: t.n((valid ? parsed : cap) * (per100Usd / 100))
        })}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
          setValue(e.target.value)
        }
      />
      <UI.Button
        variant="outlined"
        size="small"
        disabled={!valid || saving || parsed === cap}
        onClick={save}
      >
        {t('builderCapSave')}
      </UI.Button>
    </div>
  );
};

export const BillingManager = (props: BillingManagerProps) => {
  const { organizationId, onGoToModels } = props;
  const router = useRouter();
  const theme = useTheme();
  const t = i18n.useT(i18n.copy.SETTINGS);
  const snackbar = UI.Alert.useSnackbar();

  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [confirmStartPro, setConfirmStartPro] = useState(false);
  const c = i18n.useT(i18n.copy.COMMON);

  const base = `/organization/${organizationId}/billing`;

  const fetchStatus = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const data = await utils.fetcher({
          url: base,
          config: { credentials: 'include', signal }
        });
        if (signal?.aborted) return;
        if (data && !utils.isApiError(data)) setStatus(data);
      } catch {
        // ignore — aborted or network failure
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [base]
  );

  useEffect(() => {
    if (!organizationId) return;
    const controller = new AbortController();
    fetchStatus(controller.signal);
    return () => controller.abort();
  }, [organizationId, fetchStatus]);

  // Surface the Checkout redirect result once, then strip the query param.
  useEffect(() => {
    const result = router.query.billing;
    if (result === 'trial') {
      snackbar.success(t('toastTrialStarted'));
    } else if (result === 'success') {
      snackbar.success(t('toastCheckoutSuccess'));
    } else if (result === 'cancelled') {
      snackbar.error(t('toastCheckoutCancelled'));
    }
    if (result) {
      const { billing: _omit, ...rest } = router.query;
      router.replace({ query: rest }, undefined, { shallow: true });
    }
  }, [router.query.billing]);

  // Kick off Checkout (Free → Pro) or open the Customer Portal (paid). Both
  // return a provider-hosted URL we redirect the browser to.
  const goToBilling = async (action: 'checkout' | 'portal') => {
    if (acting) return;
    setActing(true);
    try {
      const data = await utils.fetcher({
        url: `${base}/${action}`,
        config: { method: 'POST', credentials: 'include' }
      });
      if (data?.url) {
        window.location.href = data.url;
        return;
      }
      snackbar.error(utils.getApiErrorMessage(data, t('toastBillingFailed')));
    } catch {
      snackbar.error(t('toastBillingFailed'));
    } finally {
      setActing(false);
    }
  };

  // Ends the trial now: the first month is charged and the trial's caps lift.
  // The webhook moves the row, so the page refreshes after a moment.
  const startProNow = async () => {
    if (acting) return;
    setActing(true);
    try {
      const data = await utils.fetcher({
        url: `${base}/end-trial`,
        config: { method: 'POST', credentials: 'include' }
      });
      if (utils.isApiError(data)) {
        snackbar.error(utils.getApiErrorMessage(data, t('toastBillingFailed')));
        return;
      }
      snackbar.success(t('toastProStarting'));
      setConfirmStartPro(false);
      setTimeout(() => fetchStatus(), 5000);
    } catch {
      snackbar.error(t('toastBillingFailed'));
    } finally {
      setActing(false);
    }
  };

  if (loading && !status) {
    return <UI.Skeleton variant="rounded" width="100%" height={220} />;
  }

  if (!status) {
    return <p className="projects-empty">{t('billingUnavailable')}</p>;
  }

  const isFree = status.plan === utils.constants.PLAN_FREE;
  const noPlan = !!status.noPlan;
  const trial = status.trial;
  const trialing = !!trial?.active;
  const trialAvailable = !!trial?.available;
  const isEnterprise = status.plan === utils.constants.PLAN_ENTERPRISE;
  const hasBillingAccount = !!status.subscription?.hasBillingAccount;
  const planLabel = isFree
    ? 'Free'
    : status.plan === utils.constants.PLAN_PRO
      ? 'Pro'
      : 'Enterprise';
  const price = status.pricing.proBaseUsd;
  const daysLeft = trial?.endsAt
    ? Math.max(
        0,
        Math.ceil((new Date(trial.endsAt).getTime() - Date.now()) / 86_400_000)
      )
    : null;

  const description = (() => {
    if (noPlan) {
      return trialAvailable
        ? `${t('noPlanPitch')} ${t('trialPitch', { days: trial?.days ?? 7, price })}`
        : `${t('noPlanPitch')} ${t('trialUsedPitch', { price })}`;
    }
    if (isFree && status.freeEndsAt) {
      const ends = t('freeEnds', { date: t.date(status.freeEndsAt) });
      return trialAvailable
        ? `${ends} ${t('trialPitch', { days: trial?.days ?? 7, price })}`
        : `${ends} ${t('trialUsedPitch', { price })}`;
    }
    if (isFree) {
      return trialAvailable
        ? t('trialPitch', { days: trial?.days ?? 7, price })
        : t('upgradePitch', {
            messages: t.n(status.pricing.includedMessages),
            price
          });
    }
    if (trialing) {
      const date = trial?.endsAt ? t.date(trial.endsAt) : t('planEndsFallback');
      if (status.subscription?.cancelAtPeriodEnd) {
        return t('trialCanceled', { date });
      }
      return t('trialEnds', {
        date,
        left:
          daysLeft === 1
            ? t('dayLeft')
            : t('daysLeft', { n: t.n(daysLeft ?? 0) }),
        price,
        replies: t.n(trial?.sharedMessages ?? 0),
        credits: t.n(trial?.builderCredits ?? 0)
      });
    }
    if (isEnterprise) {
      return hasBillingAccount ? t('enterpriseCard') : t('enterpriseAgreement');
    }
    const period = status.subscription?.cancelAtPeriodEnd
      ? t('planEnds', {
          date: status.subscription.currentPeriodEnd
            ? t.date(status.subscription.currentPeriodEnd)
            : t('planEndsFallback')
        })
      : status.subscription?.currentPeriodEnd
        ? t('planRenews', {
            date: t.date(status.subscription.currentPeriodEnd)
          })
        : t('planActive');
    return hasBillingAccount ? `${period} ${t('portalHint')}` : period;
  })();

  // Replies on our AI model bill at several times the own-key rate, so they get
  // their own metered row rather than hiding inside the total. Without it the
  // owner's first signal that they're on the expensive counter is the invoice.
  //
  // Free is pure-shared and hard-capped with no overage path — its messages row
  // already IS this number — so the row and its note are paid-only.
  const sharedCap = status.limits.includedSharedMessages;
  const overSharedCap = status.usage.sharedMessagesUsed >= sharedCap;
  const connectModelLink = (
    <a
      href="#models"
      onClick={e => {
        if (onGoToModels) {
          e.preventDefault();
          onGoToModels();
        }
      }}
      style={{ color: theme.colors.bastille, textDecoration: 'underline' }}
    >
      {t('sharedCapLink')}
    </a>
  );
  const sharedRate = status.pricing.sharedMessagePer1kUsd;
  // Sits under the shared row, so it explains the rate rather than repeating the
  // count the row already shows. Over the allowance it points at the cheaper
  // path (connect your own key) instead of just announcing the charge.
  const sharedHint: ReactNode = overSharedCap ? (
    <>
      {t('sharedCapOverBefore', { count: t.n(sharedCap) })}
      {t('sharedCapOverMiddle', { rate: sharedRate })}
      {connectModelLink}
      {t('sharedCapOverAfter')}
    </>
  ) : (
    <>
      {t('sharedCapUnderBefore', {
        count: t.n(sharedCap),
        rate: sharedRate
      })}
      {connectModelLink}
      {t('sharedCapUnderAfter')}
    </>
  );

  return (
    <>
      <div className="settings-section-header">
        <div className="settings-section-text">
          <h2 className="settings-section-title">
            {noPlan
              ? t('noPlanHeading')
              : t('planHeading', { plan: planLabel })}
            {status.subscription && !isFree && (
              <span style={{ fontWeight: 400, opacity: 0.7, fontSize: 13 }}>
                {' '}
                · {trialing ? t('statusTrial') : status.subscription.status}
              </span>
            )}
          </h2>
          <p className="settings-section-description">{description}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {trialing && !status.subscription?.cancelAtPeriodEnd && (
            <UI.Button
              variant="contained"
              size="small"
              disabled={acting}
              onClick={() => setConfirmStartPro(true)}
            >
              {t('startProNow')}
            </UI.Button>
          )}
          {(isFree || hasBillingAccount) && (
            <UI.Button
              variant={trialing ? 'outlined' : 'contained'}
              size="small"
              disabled={acting}
              onClick={() => goToBilling(isFree ? 'checkout' : 'portal')}
            >
              {acting
                ? t('opening')
                : !isFree
                  ? t('manageBilling')
                  : trialAvailable
                    ? t('startTrialAction', { days: trial?.days ?? 7 })
                    : t('upgradeAction')}
            </UI.Button>
          )}
        </div>
      </div>

      <div style={{ marginTop: 8 }}>
        <UsageRow
          theme={theme}
          unlimitedText={t('usageUnlimited')}
          includedText={t('usageIncluded')}
          overText={(amount, rate) => t('usageOverage', { amount, rate })}
          label={t('usageMessages')}
          used={status.usage.messagesUsed}
          // Free shows the hard cap; paid shows the included allowance (overage
          // is metered, not blocked).
          limit={
            isFree ? status.usage.messageCap : status.limits.includedMessages
          }
          render={t.n}
          overageRate={
            isFree ? undefined : `$${status.pricing.messagePer1kUsd}/1k`
          }
          hint={t('messagesHintFree')}
        />
        {/* The expensive subset of the row above: replies we paid inference for.
            Free's total allowance is already all-shared, so this would just
            duplicate its messages row. */}
        {!isFree && (
          <UsageRow
            theme={theme}
            unlimitedText={t('usageUnlimited')}
            includedText={t('usageIncluded')}
            overText={(amount, rate) => t('usageOverage', { amount, rate })}
            label={t('usageSharedMessages')}
            used={status.usage.sharedMessagesUsed}
            limit={sharedCap}
            render={t.n}
            // The trial stops at its replies instead of billing past them.
            overageRate={trialing ? undefined : `$${sharedRate}/1k`}
            hint={
              trialing ? (
                <>
                  {t('sharedTrialBefore', { count: t.n(sharedCap) })}
                  {connectModelLink}
                  {t('sharedTrialAfter')}
                </>
              ) : (
                sharedHint
              )
            }
          />
        )}
        <UsageRow
          theme={theme}
          unlimitedText={t('usageUnlimited')}
          includedText={t('usageIncluded')}
          overText={(amount, rate) => t('usageOverage', { amount, rate })}
          label={t('usageEmbedded')}
          used={status.usage.embeddedBytes}
          limit={
            isFree
              ? status.limits.maxEmbeddedBytes
              : status.limits.includedEmbeddedBytes
          }
          render={t.bytes}
          overageRate={
            isFree ? undefined : `$${status.pricing.embeddedPerGbUsd}/GB`
          }
        />
        {/* Only tools the org WROTE are metered — a shipped integration or a
            proxied server costs one screened fetch. Hidden on Free, which
            cannot deploy code and would read the row as an offer. */}
        {!isFree && (
          <UsageRow
            theme={theme}
            unlimitedText={t('usageUnlimited')}
            includedText={t('usageIncluded')}
            overText={(amount, rate) => t('usageOverage', { amount, rate })}
            label={t('usageToolCalls')}
            used={status.usage.toolCallsUsed}
            limit={status.limits.includedToolCalls}
            render={t.n}
            overageRate={`$${status.pricing.toolCallPerMillionUsd}/M`}
            hint={t('toolCallsHint')}
          />
        )}
        {!isFree && status.usage.builder && (
          <>
            <UsageRow
              theme={theme}
              unlimitedText={t('usageUnlimited')}
              includedText={t('usageIncluded')}
              overText={(amount, rate) => t('usageOverage', { amount, rate })}
              label={t('usageBuilder')}
              used={Math.floor(status.usage.builder.used)}
              limit={status.usage.builder.included}
              render={t.n}
              overageRate={`$${status.pricing.builderPer100CreditsUsd}/100`}
              hint={
                status.usage.builder.llmId
                  ? t('builderOwnKeyHint')
                  : trialing
                    ? t('builderTrialHint', {
                        credits: t.n(status.usage.builder.included)
                      })
                    : t('builderHint', { cap: t.n(status.usage.builder.cap) })
              }
            />
            {!trialing && (
              <BuilderCapField
                organizationId={organizationId}
                cap={status.usage.builder.cap}
                per100Usd={status.pricing.builderPer100CreditsUsd}
                onSaved={() => fetchStatus()}
              />
            )}
            <BuilderAlertsField
              organizationId={organizationId}
              alerts={status.usage.builder.alerts}
              onSaved={() => fetchStatus()}
            />
          </>
        )}
        <UsageRow
          theme={theme}
          unlimitedText={t('usageUnlimited')}
          includedText={t('usageIncluded')}
          overText={(amount, rate) => t('usageOverage', { amount, rate })}
          label={t('usageStorage')}
          used={status.usage.rawBytes}
          limit={status.limits.maxRawStorageBytes}
          render={t.bytes}
        />
        <UsageRow
          theme={theme}
          unlimitedText={t('usageUnlimited')}
          includedText={t('usageIncluded')}
          overText={(amount, rate) => t('usageOverage', { amount, rate })}
          label={t('usageProjects')}
          used={status.usage.projectCount}
          limit={status.limits.maxProjects}
          render={t.n}
        />
        {/* Tracked, not billed: the reply a voice note feeds is the message
            that counts. Shown once there is any, so the owner can see how
            much of their traffic is voice. */}
        {!!status.usage.voiceNotes?.count && (
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>
            {t('usageVoiceNotes', {
              count: t.n(status.usage.voiceNotes.count),
              minutes: t.n(
                Math.max(1, Math.round(status.usage.voiceNotes.seconds / 60))
              )
            })}
          </div>
        )}
        {!!status.usage.files?.count && (
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>
            {t('usageFiles', { count: t.n(status.usage.files.count) })}
          </div>
        )}
        {/* Tracked, not billed: measured so a price can follow real numbers.
            Shown on the plans that have Data, or once there is any. */}
        {status.usage.data &&
          (!isFree ||
            status.usage.data.requests > 0 ||
            (status.usage.data.storageBytes ?? 0) > 0) && (
            <div className="billing-data">
              <strong>{t('usageDataTitle')}</strong>
              <p>{t('usageDataHint')}</p>
              <dl>
                <dt>{t('usageDataStorage')}</dt>
                <dd>{t.bytes(status.usage.data.storageBytes ?? 0)}</dd>
                {status.usage.data.peakMb > 0 && (
                  <>
                    <dt>{t('usageDataPeak')}</dt>
                    <dd>
                      {t.bytes(status.usage.data.peakMb * utils.constants.MB)}
                    </dd>
                  </>
                )}
                <dt>{t('usageDataRowsWritten')}</dt>
                <dd>{t.n(status.usage.data.rowsWritten)}</dd>
                <dt>{t('usageDataRowsRead')}</dt>
                <dd>{t.n(status.usage.data.rowsRead)}</dd>
                <dt>{t('usageDataRequests')}</dt>
                <dd>{t.n(status.usage.data.requests)}</dd>
                <dt>{t('usageDataTriggerRuns')}</dt>
                <dd>{t.n(status.usage.data.triggerRuns)}</dd>
              </dl>
              <style jsx>{`
                .billing-data {
                  margin-top: 16px;
                  font-size: 13px;
                }
                .billing-data p {
                  margin: 4px 0 8px;
                  opacity: 0.6;
                  font-size: 12px;
                }
                .billing-data dl {
                  display: grid;
                  grid-template-columns: max-content 1fr;
                  gap: 4px 16px;
                  margin: 0;
                }
                .billing-data dt {
                  opacity: 0.7;
                }
                .billing-data dd {
                  margin: 0;
                }
              `}</style>
            </div>
          )}
      </div>

      <UI.Alert
        open={confirmStartPro}
        title={t('confirmStartProTitle')}
        description={t('confirmStartProText', { price })}
        confirmText={t('confirmStartProAction')}
        cancelText={c('cancel')}
        loadingText={t('opening')}
        loading={acting}
        onConfirm={startProNow}
        onCancel={() => setConfirmStartPro(false)}
      />
    </>
  );
};
