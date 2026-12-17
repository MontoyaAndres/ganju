import { useEffect, useMemo, useState } from 'react';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';

import Autocomplete from '@mui/material/Autocomplete';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import {
  Add,
  AssessmentOutlined,
  Close,
  DeleteOutlined,
  EditOutlined,
  MoreVert,
  SendOutlined
} from '@mui/icons-material';

import { BroadcastsContent } from './broadcastsStyles';
import { i18n } from '../../../lib';

import type { Translate } from '../../../lib';

// A project's broadcasts: the list, the form, the review before anything goes
// out, and each run's report. The server decides who gets what; this shows
// it before the owner confirms.

type T = Translate<(typeof i18n.copy.BROADCASTS)['en']>;

export interface BroadcastChannel {
  id: string;
  platform: string;
  label: string;
  conversationCount: number;
}

type Schedule =
  | null
  | { once: string }
  | { every: 'day' | 'week'; at: string; days?: string[] | null };

interface Broadcast {
  id: string;
  name: string;
  channelIds: string[];
  audience:
    | { kind: 'everyone'; activeDays?: number | null }
    | {
        kind: 'table';
        table: string;
        idColumn: string;
        where?: Record<string, unknown> | null;
      };
  content:
    | { kind: 'fixed'; text: string; resourceId?: string | null }
    | {
        kind: 'rotate';
        table: string;
        orderColumn: string;
        textColumn: string;
        resourceColumn?: string | null;
        whenDone: 'restart' | 'stop';
      };
  template: { name: string; language: string; params: string[] } | null;
  schedule: Schedule;
  timeZone: string;
  enabled: boolean;
  status: string;
  nextRunAt: string | null;
  lastRun?: Run | null;
}

interface Run {
  id: string;
  dueAt: string;
  startedAt: string | null;
  status: 'sending' | 'done' | 'failed' | 'canceled';
  error: string | null;
  sent: { text?: string } | null;
  counts: Record<string, number> | null;
}

interface Recipient {
  id: string;
  channelId: string;
  name: string | null;
  externalUserId: string | null;
  route: 'message' | 'template' | 'skipped';
  skipReason: string | null;
  status: string | null;
  error: string | null;
}

interface Estimate {
  total: number;
  message: number;
  template: number;
  skipped: Record<string, number>;
  cost: { market: string; messages: number; usd: number }[];
  usd: number;
  rateCardDate: string;
  limits: {
    channelId: string;
    limit: number | null;
    templates: number;
    fits: boolean;
  }[];
  templateMissing: string[];
  templateMismatch: string[];
  fileMissing?: boolean;
  content: { text: string; exhausted?: boolean };
}

interface DataTable {
  name: string;
  customerScoped?: boolean;
  columns: { name: string; type: string; unique?: boolean }[];
}

interface Template {
  name: string;
  language: string;
  status: string;
  sendable: boolean;
  variableCount: number;
  headerFormat: string | null;
}

interface FileOption {
  id: string;
  title: string;
  mimeType: string;
}

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'video/mp4', 'application/pdf'];
// The values a template variable takes besides fixed text.
const PARAM_NAME = '{{name}}';
const PARAM_TEXT = '{{text}}';

const request = async <R,>(
  url: string,
  method = 'GET',
  body?: unknown
): Promise<{ ok: boolean; data: R; error: string }> => {
  try {
    const data = await utils.fetcher({
      url,
      config: {
        method,
        credentials: 'include',
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
      }
    });
    if (!data || data.error || data.errors) {
      return {
        ok: false,
        data: null as R,
        error: utils.getApiErrorMessage(data, '')
      };
    }
    return { ok: true, data: data as R, error: '' };
  } catch {
    return { ok: false, data: null as R, error: '' };
  }
};

interface Props {
  organizationId: string;
  projectId: string;
  channels: BroadcastChannel[];
  open: boolean;
  onClose: () => void;
}

type View =
  | { kind: 'list' }
  | { kind: 'edit'; broadcast: Broadcast | null }
  | { kind: 'report'; broadcast: Broadcast };

export const Broadcasts = ({
  organizationId,
  projectId,
  channels,
  open,
  onClose
}: Props) => {
  const t = i18n.useT(i18n.copy.BROADCASTS);
  const c = i18n.useT(i18n.copy.COMMON);
  const snackbar = UI.Alert.useSnackbar();
  const base = `/organization/${organizationId}/project/${projectId}`;
  const [view, setView] = useState<View>({ kind: 'list' });
  const [list, setList] = useState<Broadcast[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Broadcast | null>(null);

  const load = async () => {
    const result = await request<{ broadcasts: Broadcast[] }>(
      `${base}/broadcast`
    );
    setFailed(!result.ok);
    if (result.ok) setList(result.data.broadcasts);
  };

  useEffect(() => {
    if (!open) return;
    setView({ kind: 'list' });
    load();
  }, [open, base]);

  const act = async (id: string, run: () => Promise<boolean>) => {
    if (busy) return;
    setBusy(id);
    const ok = await run().catch(() => false);
    setBusy(null);
    if (!ok) snackbar.error(t('toastFailed'));
    await load();
  };

  const toggle = (b: Broadcast, enabled: boolean) =>
    act(b.id, async () => {
      const result = await request(`${base}/broadcast/${b.id}`, 'PATCH', {
        enabled
      });
      if (!result.ok && result.error) snackbar.error(result.error);
      return result.ok || !!result.error;
    });

  const sendNow = (b: Broadcast) =>
    act(b.id, async () => {
      const result = await request(`${base}/broadcast/${b.id}/send`, 'POST');
      if (result.ok) snackbar.success(t('toastSending'));
      else if (result.error) snackbar.error(result.error);
      return result.ok || !!result.error;
    });

  const remove = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    await act(target.id, async () => {
      const result = await request(`${base}/broadcast/${target.id}`, 'DELETE');
      if (result.ok) snackbar.success(t('toastDeleted'));
      return result.ok;
    });
  };

  const title =
    view.kind === 'edit'
      ? view.broadcast
        ? view.broadcast.name
        : t('newBroadcast')
      : view.kind === 'report'
        ? t('reportTitle', { name: view.broadcast.name })
        : t('title');

  return (
    <UI.Modal
      open={open}
      title={title}
      closeLabel={c('close')}
      width={880}
      onClose={onClose}
    >
      <BroadcastsContent>
        {view.kind === 'list' && (
          <>
            <div className="broadcasts-top">
              <p className="broadcasts-hint">{t('intro')}</p>
              <UI.Button
                variant="contained"
                size="small"
                onClick={() => setView({ kind: 'edit', broadcast: null })}
              >
                <Add />
                <span className="button-text">{t('newBroadcast')}</span>
              </UI.Button>
            </div>
            {failed && <p className="broadcasts-error">{t('loadFailed')}</p>}
            {!list && !failed && <UI.Skeleton variant="rounded" height={72} />}
            {list && list.length === 0 && (
              <p className="broadcasts-hint">{t('empty')}</p>
            )}
            {list?.map(b => (
              <BroadcastRow
                key={b.id}
                t={t}
                broadcast={b}
                busy={busy === b.id}
                onToggle={enabled => toggle(b, enabled)}
                onEdit={() => setView({ kind: 'edit', broadcast: b })}
                onSendNow={() => sendNow(b)}
                onReport={() => setView({ kind: 'report', broadcast: b })}
                onDelete={() => setDeleting(b)}
              />
            ))}
            {deleting && (
              <div className="broadcasts-confirm">
                <p>{t('deleteConfirm', { name: deleting.name })}</p>
                <div className="broadcasts-actions">
                  <UI.Button size="small" onClick={() => setDeleting(null)}>
                    {c('cancel')}
                  </UI.Button>
                  <UI.Button
                    size="small"
                    variant="contained"
                    color="error"
                    onClick={remove}
                  >
                    {t('delete')}
                  </UI.Button>
                </div>
              </div>
            )}
          </>
        )}
        {view.kind === 'edit' && (
          <BroadcastForm
            t={t}
            base={base}
            channels={channels}
            broadcast={view.broadcast}
            onBack={() => setView({ kind: 'list' })}
            onSaved={() => {
              setView({ kind: 'list' });
              load();
            }}
          />
        )}
        {view.kind === 'report' && (
          <BroadcastReport
            t={t}
            base={base}
            channels={channels}
            broadcast={view.broadcast}
            onBack={() => {
              setView({ kind: 'list' });
              load();
            }}
          />
        )}
      </BroadcastsContent>
    </UI.Modal>
  );
};

const scheduleText = (t: T, b: Broadcast) => {
  const s = b.schedule;
  if (!s) return t('scheduleNow');
  if ('once' in s) {
    return t('scheduleOnce', {
      date: t.date(s.once, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: b.timeZone
      })
    });
  }
  if (s.every === 'day') return t('scheduleDaily', { at: s.at });
  return t('scheduleWeekly', {
    at: s.at,
    days: (s.days ?? ['mon']).map(d => t(`day_${d}` as 'day_mon')).join(', ')
  });
};

const runText = (t: T, run: Run | null | undefined) => {
  if (!run) return null;
  if (run.status === 'sending') return t('lastRunSending');
  if (run.status === 'failed') {
    return t('lastRunFailed', { error: run.error ?? '' });
  }
  if (run.status === 'canceled') return t('lastRunCanceled');
  const counts = run.counts ?? {};
  let sent = 0;
  let failedCount = 0;
  let skipped = 0;
  for (const [key, n] of Object.entries(counts)) {
    if (key.startsWith('skipped:')) skipped += n;
    else if (key.endsWith(':failed')) failedCount += n;
    else if (!key.endsWith(':queued') && !key.endsWith(':sending')) sent += n;
  }
  return t('lastRun', {
    date: t.date(run.startedAt ?? run.dueAt, {
      dateStyle: 'medium',
      timeStyle: 'short'
    }),
    sent,
    failed: failedCount,
    skipped
  });
};

const BroadcastRow = ({
  t,
  broadcast: b,
  busy,
  onToggle,
  onEdit,
  onSendNow,
  onReport,
  onDelete
}: {
  t: T;
  broadcast: Broadcast;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onSendNow: () => void;
  onReport: () => void;
  onDelete: () => void;
}) => {
  const repeating = !!b.schedule && 'every' in b.schedule;
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const pick = (action: () => void) => () => {
    setMenuAnchor(null);
    action();
  };
  return (
    <div className="broadcast-row">
      <div className="broadcast-row-text">
        <span className="broadcast-row-name">{b.name}</span>
        <span className="broadcast-row-meta">
          {scheduleText(t, b)}
          {b.enabled && b.nextRunAt
            ? ` · ${t('nextRun', {
                date: t.date(b.nextRunAt, {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                  timeZone: b.timeZone
                })
              })}`
            : ''}
        </span>
        {b.lastRun && (
          <span className="broadcast-row-meta">{runText(t, b.lastRun)}</span>
        )}
      </div>
      <div className="broadcast-row-actions">
        {repeating && (
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={b.enabled}
                disabled={busy}
                onChange={(_, checked) => onToggle(checked)}
              />
            }
            label={b.enabled ? t('on') : t('off')}
          />
        )}
        <IconButton
          size="small"
          aria-label={t('moreActions')}
          aria-haspopup="menu"
          disabled={busy}
          onClick={event => setMenuAnchor(event.currentTarget)}
        >
          <MoreVert fontSize="small" />
        </IconButton>
        <Menu
          anchorEl={menuAnchor}
          open={!!menuAnchor}
          onClose={() => setMenuAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          // Above the broadcasts modal.
          style={{ zIndex: 1400 }}
        >
          {b.schedule && (
            <MenuItem onClick={pick(onEdit)}>
              <ListItemIcon>
                <EditOutlined fontSize="small" />
              </ListItemIcon>
              {t('edit')}
            </MenuItem>
          )}
          <MenuItem onClick={pick(onSendNow)}>
            <ListItemIcon>
              <SendOutlined fontSize="small" />
            </ListItemIcon>
            {t('sendNow')}
          </MenuItem>
          <MenuItem onClick={pick(onReport)}>
            <ListItemIcon>
              <AssessmentOutlined fontSize="small" />
            </ListItemIcon>
            {t('report')}
          </MenuItem>
          <MenuItem sx={{ color: 'error.main' }} onClick={pick(onDelete)}>
            <ListItemIcon sx={{ color: 'inherit' }}>
              <DeleteOutlined fontSize="small" />
            </ListItemIcon>
            {t('delete')}
          </MenuItem>
        </Menu>
      </div>
    </div>
  );
};

// A file from Knowledge that a broadcast can send.
const FilePicker = ({
  t,
  base,
  value,
  onChange
}: {
  t: T;
  base: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) => {
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<FileOption[]>([]);
  const [picked, setPicked] = useState<FileOption | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const q = search.trim();
      const result = await request<{ items: FileOption[] }>(
        `${base}/artifact/resource/pick?media=1&limit=50${q ? `&q=${encodeURIComponent(q)}` : ''}`
      );
      if (cancelled || !result.ok) return;
      const items = (result.data.items ?? []).filter(item =>
        MEDIA_TYPES.includes(item.mimeType.split(';')[0].trim().toLowerCase())
      );
      setOptions(items);
      if (value && !picked) {
        setPicked(items.find(item => item.id === value) ?? null);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, base]);

  return (
    <Autocomplete
      size="small"
      options={options}
      value={picked}
      filterOptions={x => x}
      getOptionLabel={option => option.title}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      noOptionsText={t('fileNone')}
      onInputChange={(_, next, reason) => {
        if (reason === 'input') setSearch(next);
      }}
      onChange={(_, next) => {
        setPicked(next);
        onChange(next?.id ?? null);
      }}
      renderInput={params => (
        <TextField {...params} label={t('file')} helperText={t('fileHelp')} />
      )}
    />
  );
};

// A datetime-local value from an ISO time, in the browser's zone.
const localInput = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const BroadcastForm = ({
  t,
  base,
  channels,
  broadcast,
  onBack,
  onSaved
}: {
  t: T;
  base: string;
  channels: BroadcastChannel[];
  broadcast: Broadcast | null;
  onBack: () => void;
  onSaved: () => void;
}) => {
  const c = i18n.useT(i18n.copy.COMMON);
  const snackbar = UI.Alert.useSnackbar();
  const b = broadcast;
  const [name, setName] = useState(b?.name ?? '');
  const [channelIds, setChannelIds] = useState<string[]>(
    b?.channelIds ??
      channels.filter(ch => ch.platform !== 'discord').map(ch => ch.id)
  );
  const [who, setWho] = useState<'everyone' | 'table'>(
    b?.audience.kind ?? 'everyone'
  );
  const [activeDays, setActiveDays] = useState(
    b?.audience.kind === 'everyone' && b.audience.activeDays
      ? String(b.audience.activeDays)
      : ''
  );
  const [audienceTable, setAudienceTable] = useState(
    b?.audience.kind === 'table' ? b.audience.table : ''
  );
  const [idColumn, setIdColumn] = useState(
    b?.audience.kind === 'table' ? b.audience.idColumn : 'participant_id'
  );
  const [conditions, setConditions] = useState<
    { column: string; value: string }[]
  >(
    b?.audience.kind === 'table' && b.audience.where
      ? Object.entries(b.audience.where).map(([column, value]) => ({
          column,
          value: String(value)
        }))
      : []
  );
  const [what, setWhat] = useState<'fixed' | 'rotate'>(
    b?.content.kind ?? 'fixed'
  );
  const [text, setText] = useState(
    b?.content.kind === 'fixed' ? b.content.text : ''
  );
  const [resourceId, setResourceId] = useState<string | null>(
    b?.content.kind === 'fixed' ? (b.content.resourceId ?? null) : null
  );
  const [rotateTable, setRotateTable] = useState(
    b?.content.kind === 'rotate' ? b.content.table : ''
  );
  const [orderColumn, setOrderColumn] = useState(
    b?.content.kind === 'rotate' ? b.content.orderColumn : 'id'
  );
  const [textColumn, setTextColumn] = useState(
    b?.content.kind === 'rotate' ? b.content.textColumn : ''
  );
  const [resourceColumn, setResourceColumn] = useState(
    b?.content.kind === 'rotate' ? (b.content.resourceColumn ?? '') : ''
  );
  const [whenDone, setWhenDone] = useState<'restart' | 'stop'>(
    b?.content.kind === 'rotate' ? b.content.whenDone : 'restart'
  );
  const [templateKey, setTemplateKey] = useState(
    b?.template ? `${b.template.name}|${b.template.language}` : ''
  );
  const [params, setParams] = useState<string[]>(b?.template?.params ?? []);
  const schedule = b?.schedule ?? null;
  const [when, setWhen] = useState<'now' | 'once' | 'repeat'>(
    !schedule ? 'now' : 'once' in schedule ? 'once' : 'repeat'
  );
  const [onceAt, setOnceAt] = useState(
    schedule && 'once' in schedule ? localInput(schedule.once) : ''
  );
  const [every, setEvery] = useState<'day' | 'week'>(
    schedule && 'every' in schedule ? schedule.every : 'day'
  );
  const [at, setAt] = useState(
    schedule && 'every' in schedule ? schedule.at : '08:00'
  );
  const [days, setDays] = useState<string[]>(
    schedule && 'every' in schedule && schedule.days ? schedule.days : ['mon']
  );
  const [tables, setTables] = useState<DataTable[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [review, setReview] = useState<{
    estimate: Estimate;
    nextRunAt: string | null;
    timeZone: string;
  } | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    request<{ tables: DataTable[] }>(`${base}/artifact/data/table`).then(
      result => setTables(result.ok ? result.data.tables : [])
    );
  }, [base]);

  // The approved templates Ganju can send on the chosen WhatsApp channels.
  const whatsappIds = channelIds.filter(
    id => channels.find(ch => ch.id === id)?.platform === 'whatsapp'
  );
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      whatsappIds.map(id =>
        request<{ templates: Template[] }>(
          `${base}/channel/${id}/whatsapp/template`
        )
      )
    ).then(results => {
      if (cancelled) return;
      const found = new Map<string, Template>();
      for (const result of results) {
        for (const tpl of result.ok ? result.data.templates : []) {
          if (tpl.status !== 'APPROVED' || !tpl.sendable) continue;
          found.set(`${tpl.name}|${tpl.language}`, tpl);
        }
      }
      setTemplates([...found.values()]);
    });
    return () => {
      cancelled = true;
    };
  }, [base, whatsappIds.join(',')]);

  const template = templates.find(
    tpl => `${tpl.name}|${tpl.language}` === templateKey
  );
  const tableOf = (name: string) => tables.find(tb => tb.name === name);
  const audienceColumns = tableOf(audienceTable)?.columns ?? [];
  const rotateColumns = tableOf(rotateTable)?.columns ?? [];

  const input = () => {
    const where = Object.fromEntries(
      conditions
        .filter(cond => cond.column)
        .map(cond => [
          cond.column,
          cond.value === 'true'
            ? true
            : cond.value === 'false'
              ? false
              : cond.value
        ])
    );
    return {
      name: name.trim(),
      channelIds,
      audience:
        who === 'everyone'
          ? {
              kind: 'everyone',
              activeDays: activeDays ? Number(activeDays) : null
            }
          : {
              kind: 'table',
              table: audienceTable,
              idColumn,
              where: Object.keys(where).length ? where : null
            },
      content:
        what === 'fixed'
          ? { kind: 'fixed', text, resourceId }
          : {
              kind: 'rotate',
              table: rotateTable,
              orderColumn,
              textColumn,
              resourceColumn: resourceColumn || null,
              whenDone
            },
      template: template
        ? {
            name: template.name,
            language: template.language,
            params: Array.from(
              { length: template.variableCount },
              (_, i) => params[i] ?? ''
            )
          }
        : null,
      schedule:
        when === 'now'
          ? null
          : when === 'once'
            ? { once: onceAt ? new Date(onceAt).toISOString() : '' }
            : { every, at, ...(every === 'week' ? { days } : {}) }
    };
  };

  const ready =
    !!name.trim() &&
    channelIds.length > 0 &&
    (what === 'fixed' ? !!text.trim() : !!rotateTable && !!textColumn) &&
    (who === 'everyone' || (!!audienceTable && !!idColumn)) &&
    (when !== 'once' || !!onceAt);

  const reviewIt = async () => {
    if (!ready) {
      setError(t('required'));
      return;
    }
    setError(null);
    setWorking(true);
    const result = await request<{
      estimate: Estimate;
      nextRunAt: string | null;
      timeZone: string;
    }>(`${base}/broadcast/estimate`, 'POST', input());
    setWorking(false);
    if (!result.ok) {
      setError(result.error || t('toastFailed'));
      return;
    }
    setReview(result.data);
  };

  const confirm = async () => {
    setWorking(true);
    const body = input();
    const result = b
      ? await request(`${base}/broadcast/${b.id}`, 'PUT', body)
      : await request(`${base}/broadcast`, 'POST', body);
    setWorking(false);
    if (!result.ok) {
      setError(result.error || t('toastFailed'));
      return;
    }
    snackbar.success(body.schedule === null ? t('toastSent') : t('toastSaved'));
    onSaved();
  };

  if (review) {
    return (
      <BroadcastReview
        t={t}
        name={name}
        channels={channels}
        review={review}
        scheduled={when !== 'now'}
        saving={working}
        error={error}
        onBack={() => setReview(null)}
        onConfirm={confirm}
      />
    );
  }

  const countOf = (id: string) =>
    channels.find(ch => ch.id === id)?.conversationCount ?? 0;

  return (
    <div className="broadcast-form">
      <UI.Input
        size="small"
        label={t('name')}
        placeholder={t('namePlaceholder')}
        value={name}
        onChange={e => setName(e.target.value)}
      />

      <p className="broadcast-section">{t('channels')}</p>
      <div className="broadcast-checks">
        {channels.map(ch => (
          <FormControlLabel
            key={ch.id}
            control={
              <Checkbox
                size="small"
                checked={channelIds.includes(ch.id)}
                onChange={(_, checked) =>
                  setChannelIds(prev =>
                    checked ? [...prev, ch.id] : prev.filter(id => id !== ch.id)
                  )
                }
              />
            }
            label={`${ch.label} · ${t.plural('chats', countOf(ch.id))}`}
          />
        ))}
      </div>
      <p className="broadcasts-hint">{t('channelsHelp')}</p>

      <p className="broadcast-section">{t('who')}</p>
      <UI.Select
        size="small"
        label={t('who')}
        value={who}
        options={[
          { value: 'everyone', label: t('whoEveryone') },
          { value: 'table', label: t('whoTable') }
        ]}
        onChange={e => setWho(e.target.value as 'everyone' | 'table')}
      />
      {who === 'everyone' ? (
        <UI.Input
          size="small"
          type="number"
          label={t('activeDays')}
          value={activeDays}
          helperText={t('activeDaysHelp')}
          onChange={e => setActiveDays(e.target.value.replace(/\D/g, ''))}
        />
      ) : (
        <>
          <div className="broadcast-row-fields">
            <UI.Select
              size="small"
              label={t('table')}
              value={audienceTable}
              options={tables.map(tb => ({ value: tb.name, label: tb.name }))}
              onChange={e => {
                const next = String(e.target.value);
                setAudienceTable(next);
                setIdColumn(
                  tableOf(next)?.customerScoped ? 'participant_id' : ''
                );
                setConditions([]);
              }}
            />
            <UI.Select
              size="small"
              label={t('idColumn')}
              value={idColumn}
              options={[
                ...(tableOf(audienceTable)?.customerScoped
                  ? [{ value: 'participant_id', label: 'participant_id' }]
                  : []),
                ...audienceColumns
                  .filter(col => col.type === 'text')
                  .map(col => ({ value: col.name, label: col.name }))
              ]}
              onChange={e => setIdColumn(String(e.target.value))}
            />
          </div>
          <p className="broadcasts-hint">{t('idColumnHelp')}</p>
          {conditions.length > 0 && (
            <p className="broadcast-section">{t('conditions')}</p>
          )}
          {conditions.map((cond, i) => (
            <div key={i} className="broadcast-row-fields">
              <UI.Select
                size="small"
                label={t('conditionColumn')}
                value={cond.column}
                options={audienceColumns.map(col => ({
                  value: col.name,
                  label: col.name
                }))}
                onChange={e =>
                  setConditions(prev =>
                    prev.map((p, j) =>
                      j === i ? { ...p, column: String(e.target.value) } : p
                    )
                  )
                }
              />
              <UI.Input
                size="small"
                label={t('conditionValue')}
                value={cond.value}
                onChange={e =>
                  setConditions(prev =>
                    prev.map((p, j) =>
                      j === i ? { ...p, value: e.target.value } : p
                    )
                  )
                }
              />
              <IconButton
                size="small"
                onClick={() =>
                  setConditions(prev => prev.filter((_, j) => j !== i))
                }
              >
                <Close fontSize="small" />
              </IconButton>
            </div>
          ))}
          {audienceTable && conditions.length < 3 && (
            <div>
              <UI.Button
                size="small"
                variant="outlined"
                onClick={() =>
                  setConditions(prev => [...prev, { column: '', value: '' }])
                }
              >
                <Add />
                <span className="button-text">{t('addCondition')}</span>
              </UI.Button>
            </div>
          )}
        </>
      )}

      <p className="broadcast-section">{t('what')}</p>
      <UI.Select
        size="small"
        label={t('what')}
        value={what}
        options={[
          { value: 'fixed', label: t('whatFixed') },
          { value: 'rotate', label: t('whatRotate') }
        ]}
        onChange={e => setWhat(e.target.value as 'fixed' | 'rotate')}
      />
      {what === 'fixed' ? (
        <>
          <UI.Input
            size="small"
            label={t('text')}
            multiline
            minRows={4}
            value={text}
            helperText={`${text.length}/4000`}
            onChange={e => setText(e.target.value.slice(0, 4000))}
          />
          <FilePicker
            t={t}
            base={base}
            value={resourceId}
            onChange={setResourceId}
          />
        </>
      ) : (
        <>
          <div className="broadcast-row-fields">
            <UI.Select
              size="small"
              label={t('table')}
              value={rotateTable}
              options={tables.map(tb => ({ value: tb.name, label: tb.name }))}
              onChange={e => {
                setRotateTable(String(e.target.value));
                setTextColumn('');
                setResourceColumn('');
                setOrderColumn('id');
              }}
            />
            <UI.Select
              size="small"
              label={t('textColumn')}
              value={textColumn}
              options={rotateColumns
                .filter(col => col.type === 'text' || col.type === 'long_text')
                .map(col => ({ value: col.name, label: col.name }))}
              onChange={e => setTextColumn(String(e.target.value))}
            />
          </div>
          <div className="broadcast-row-fields">
            <UI.Select
              size="small"
              label={t('orderColumn')}
              value={orderColumn}
              helperText={t('orderColumnHelp')}
              options={[
                { value: 'id', label: 'id' },
                ...rotateColumns
                  .filter(col => col.unique)
                  .map(col => ({ value: col.name, label: col.name }))
              ]}
              onChange={e => setOrderColumn(String(e.target.value))}
            />
            <UI.Select
              size="small"
              label={t('resourceColumn')}
              value={resourceColumn}
              options={[
                { value: '', label: t('none') },
                ...rotateColumns
                  .filter(col => col.type === 'file')
                  .map(col => ({ value: col.name, label: col.name }))
              ]}
              onChange={e => setResourceColumn(String(e.target.value))}
            />
          </div>
          <UI.Select
            size="small"
            label={t('whenDone')}
            value={whenDone}
            options={[
              { value: 'restart', label: t('whenDoneRestart') },
              { value: 'stop', label: t('whenDoneStop') }
            ]}
            onChange={e => setWhenDone(e.target.value as 'restart' | 'stop')}
          />
        </>
      )}

      {whatsappIds.length > 0 && (
        <>
          <p className="broadcast-section">{t('template')}</p>
          {templates.length === 0 ? (
            <p className="broadcasts-hint">{t('noTemplates')}</p>
          ) : (
            <>
              <UI.Select
                size="small"
                label={t('template')}
                value={templateKey || 'none'}
                helperText={t('templateHelp')}
                options={[
                  { value: 'none', label: t('templateNone') },
                  ...templates.map(tpl => ({
                    value: `${tpl.name}|${tpl.language}`,
                    label: `${tpl.name} · ${tpl.language}`
                  }))
                ]}
                onChange={e => {
                  const next = String(e.target.value);
                  setTemplateKey(next === 'none' ? '' : next);
                  // The customer's name first, then the message's text: the
                  // usual "Hi {{1}}, {{2}}".
                  const picked = templates.find(
                    tpl => `${tpl.name}|${tpl.language}` === next
                  );
                  setParams(
                    Array.from(
                      { length: picked?.variableCount ?? 0 },
                      (_, i) => (i === 0 ? PARAM_NAME : PARAM_TEXT)
                    )
                  );
                }}
              />
              {Array.from({ length: template?.variableCount ?? 0 }, (_, i) => {
                const value = params[i] ?? '';
                const kind =
                  value === PARAM_NAME
                    ? 'name'
                    : value === PARAM_TEXT
                      ? 'text'
                      : 'fixed';
                const set = (next: string) =>
                  setParams(prev => {
                    const copy = [...prev];
                    copy[i] = next;
                    return copy;
                  });
                return (
                  <div key={i} className="broadcast-row-fields">
                    <UI.Select
                      size="small"
                      label={t('templateParam', { n: i + 1 })}
                      value={kind}
                      options={[
                        { value: 'name', label: t('templateParamName') },
                        { value: 'text', label: t('templateParamText') },
                        { value: 'fixed', label: t('templateParamFixed') }
                      ]}
                      onChange={e => {
                        const next = String(e.target.value);
                        set(
                          next === 'name'
                            ? PARAM_NAME
                            : next === 'text'
                              ? PARAM_TEXT
                              : ''
                        );
                      }}
                    />
                    {kind === 'fixed' && (
                      <UI.Input
                        size="small"
                        label={t('templateParamFixed')}
                        value={value}
                        onChange={e => set(e.target.value)}
                      />
                    )}
                  </div>
                );
              })}
            </>
          )}
        </>
      )}

      <p className="broadcast-section">{t('when')}</p>
      <UI.Select
        size="small"
        label={t('when')}
        value={when}
        options={[
          ...(b ? [] : [{ value: 'now', label: t('whenNow') }]),
          { value: 'once', label: t('whenOnce') },
          { value: 'repeat', label: t('whenRepeat') }
        ]}
        onChange={e => setWhen(e.target.value as 'now' | 'once' | 'repeat')}
      />
      {when === 'once' && (
        <UI.Input
          size="small"
          type="datetime-local"
          label={t('onceAt')}
          value={onceAt}
          onChange={e => setOnceAt(e.target.value)}
        />
      )}
      {when === 'repeat' && (
        <>
          <div className="broadcast-row-fields">
            <UI.Select
              size="small"
              label={t('every')}
              value={every}
              options={[
                { value: 'day', label: t('everyDay') },
                { value: 'week', label: t('everyWeek') }
              ]}
              onChange={e => setEvery(e.target.value as 'day' | 'week')}
            />
            <UI.Input
              size="small"
              type="time"
              label={t('at')}
              value={at}
              onChange={e => setAt(e.target.value)}
            />
          </div>
          {every === 'week' && (
            <div className="broadcast-checks">
              {WEEK.map(day => (
                <FormControlLabel
                  key={day}
                  control={
                    <Checkbox
                      size="small"
                      checked={days.includes(day)}
                      onChange={(_, checked) =>
                        setDays(prev =>
                          checked
                            ? WEEK.filter(d => d === day || prev.includes(d))
                            : prev.filter(d => d !== day)
                        )
                      }
                    />
                  }
                  label={t(`day_${day}`)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {error && (
        <p className="broadcasts-error" role="alert">
          {utils.localizeDataError(error, t.lang)}
        </p>
      )}
      <div className="broadcasts-actions">
        <UI.Button size="small" disabled={working} onClick={onBack}>
          {c('cancel')}
        </UI.Button>
        <UI.Button
          size="small"
          variant="contained"
          disabled={working}
          onClick={reviewIt}
        >
          {working ? t('reviewing') : t('review')}
        </UI.Button>
      </div>
    </div>
  );
};

const BroadcastReview = ({
  t,
  name,
  channels,
  review,
  scheduled,
  saving,
  error,
  onBack,
  onConfirm
}: {
  t: T;
  name: string;
  channels: BroadcastChannel[];
  review: { estimate: Estimate; nextRunAt: string | null; timeZone: string };
  scheduled: boolean;
  saving: boolean;
  error: string | null;
  onBack: () => void;
  onConfirm: () => void;
}) => {
  const e = review.estimate;
  const reached = e.message + e.template;
  const skipped = Object.entries(e.skipped).filter(([, n]) => n > 0);
  const label = (id: string) => channels.find(ch => ch.id === id)?.label ?? id;
  return (
    <div className="broadcast-form">
      <p className="broadcast-section">{t('confirmTitle', { name })}</p>
      <dl className="broadcast-counts">
        <div>
          <dt>{t('confirmMessage')}</dt>
          <dd>{t.n(e.message)}</dd>
        </div>
        <div>
          <dt>{t('confirmTemplate')}</dt>
          <dd>{t.n(e.template)}</dd>
        </div>
        {skipped.map(([reason, n]) => (
          <div key={reason}>
            <dt>
              {t('confirmSkipped')}: {t(`skip_${reason}` as 'skip_opted_out')}
            </dt>
            <dd>{t.n(n)}</dd>
          </div>
        ))}
      </dl>

      <p className="broadcast-section">{t('confirmContent')}</p>
      <p className="broadcast-preview">{e.content.text}</p>
      {e.content.exhausted && (
        <p className="broadcasts-warning">{t('confirmRotationDone')}</p>
      )}

      {e.cost.length > 0 ? (
        <>
          <p className="broadcasts-hint">
            {t('confirmCost', {
              usd: e.usd.toFixed(4),
              date: e.rateCardDate
            })}
          </p>
          <ul className="broadcast-cost">
            {e.cost.map(row => (
              <li key={row.market}>
                {t('confirmCostMarket', {
                  market: row.market,
                  count: row.messages,
                  usd: (row.usd / row.messages).toFixed(4)
                })}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="broadcasts-hint">{t('confirmNoCost')}</p>
      )}

      {e.limits
        .filter(limit => !limit.fits)
        .map(limit => (
          <p key={limit.channelId} className="broadcasts-warning">
            {label(limit.channelId)}:{' '}
            {t('confirmLimit', {
              limit: limit.limit ?? '',
              count: limit.templates
            })}
          </p>
        ))}
      {e.templateMissing.length > 0 && (
        <p className="broadcasts-warning">
          {t('confirmTemplateMissing', { count: e.templateMissing.length })}
        </p>
      )}
      {e.fileMissing && (
        <p className="broadcasts-warning">{t('confirmFileMissing')}</p>
      )}
      {e.templateMismatch.length > 0 && (
        <p className="broadcasts-warning">{t('confirmTemplateMismatch')}</p>
      )}
      {scheduled && review.nextRunAt && (
        <p className="broadcasts-hint">
          {t('confirmNext', {
            date: t.date(review.nextRunAt, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
              timeZone: review.timeZone
            })
          })}{' '}
          {t('timeZone', { zone: review.timeZone })}
        </p>
      )}
      {reached === 0 && (
        <p className="broadcasts-warning">{t('confirmNobody')}</p>
      )}
      {error && (
        <p className="broadcasts-error" role="alert">
          {utils.localizeDataError(error, t.lang)}
        </p>
      )}
      <div className="broadcasts-actions">
        <UI.Button size="small" disabled={saving} onClick={onBack}>
          {t('back')}
        </UI.Button>
        <UI.Button
          size="small"
          variant="contained"
          disabled={saving || (reached === 0 && !scheduled)}
          onClick={onConfirm}
        >
          {saving
            ? t('saving')
            : scheduled
              ? t.plural('confirmSchedule', reached)
              : t.plural('confirmSend', reached)}
        </UI.Button>
      </div>
    </div>
  );
};

const BroadcastReport = ({
  t,
  base,
  channels,
  broadcast,
  onBack
}: {
  t: T;
  base: string;
  channels: BroadcastChannel[];
  broadcast: Broadcast;
  onBack: () => void;
}) => {
  const labelOf = (id: string) =>
    channels.find(ch => ch.id === id)?.label ?? '';
  const snackbar = UI.Alert.useSnackbar();
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<Recipient[] | null>(null);

  const loadRuns = async () => {
    const result = await request<{ runs: Run[] }>(
      `${base}/broadcast/${broadcast.id}`
    );
    const list = result.ok ? result.data.runs : [];
    setRuns(list);
    setRunId(prev => prev ?? list[0]?.id ?? null);
  };

  useEffect(() => {
    loadRuns();
  }, [broadcast.id]);

  useEffect(() => {
    if (!runId) return;
    setRecipients(null);
    request<{ recipients: Recipient[] }>(
      `${base}/broadcast/${broadcast.id}/run/${runId}/recipient`
    ).then(result => setRecipients(result.ok ? result.data.recipients : []));
  }, [runId]);

  const run = useMemo(() => runs?.find(r => r.id === runId), [runs, runId]);

  const cancel = async () => {
    if (!run) return;
    const result = await request(
      `${base}/broadcast/${broadcast.id}/run/${run.id}/cancel`,
      'POST'
    );
    if (!result.ok) snackbar.error(result.error || t('toastFailed'));
    await loadRuns();
    setRunId(run.id);
  };

  return (
    <div className="broadcast-form">
      {!runs && <UI.Skeleton variant="rounded" height={72} />}
      {runs && runs.length === 0 && (
        <p className="broadcasts-hint">{t('noRuns')}</p>
      )}
      {runs && runs.length > 0 && (
        <>
          <UI.Select
            size="small"
            label={t('runs')}
            value={runId ?? ''}
            options={runs.map(r => ({
              value: r.id,
              label: `${t.date(r.startedAt ?? r.dueAt, {
                dateStyle: 'medium',
                timeStyle: 'short'
              })} · ${t(`runStatus_${r.status}` as 'runStatus_done')}`
            }))}
            onChange={e => setRunId(String(e.target.value))}
          />
          {run?.sent?.text && (
            <p className="broadcast-preview">{run.sent.text}</p>
          )}
          {run?.error && <p className="broadcasts-error">{run.error}</p>}
          {run?.status === 'sending' && (
            <div>
              <UI.Button size="small" variant="outlined" onClick={cancel}>
                {t('cancelRun')}
              </UI.Button>
            </div>
          )}
          <p className="broadcast-section">{t('recipients')}</p>
          {!recipients && <UI.Skeleton variant="rounded" height={48} />}
          {recipients && (
            <table className="broadcast-recipients">
              <tbody>
                {recipients.map(r => (
                  <tr key={r.id}>
                    <td>{r.name || r.externalUserId || '—'}</td>
                    <td>{labelOf(r.channelId)}</td>
                    <td>{t(`route_${r.route}` as 'route_message')}</td>
                    <td>
                      {r.route === 'skipped'
                        ? t(`skip_${r.skipReason}` as 'skip_opted_out')
                        : r.status
                          ? t(`status_${r.status}` as 'status_sent')
                          : ''}
                      {r.error
                        ? ` · ${utils.localizeDataError(r.error, t.lang)}`
                        : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="broadcasts-hint">{t('replies')}</p>
        </>
      )}
      <div className="broadcasts-actions">
        <UI.Button size="small" onClick={onBack}>
          {t('back')}
        </UI.Button>
      </div>
    </div>
  );
};
