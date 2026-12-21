import { useEffect, useState, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { currentLocale, type AppLocale } from '../../i18n';
import type {
  AntigravityQuotaWindow,
  ClaudeQuotaBucket,
  ClaudeQuotaWindow,
  CliQuotaState,
  CliQuotasResponse,
  CliErrorCode,
  CliQuotaIssue,
  CliRateLimitDetail,
  CodexQuotaWindow,
} from '../../api/types';
import {
  AntigravityBadgeIcon,
  ChevronDownIcon,
  ClaudeBadgeIcon,
  CodexBadgeIcon,
  RefreshIcon,
} from '../icons/MonolineIcons';

interface CliUsagePanelProps {
  readonly data: CliQuotasResponse | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onRefresh: () => void;
  readonly detailed?: boolean | undefined;
}

interface UsageWindow {
  readonly id: string;
  readonly label: string;
  readonly remaining: number | null;
  readonly resetsAtSec: number | null;
  readonly disabled: boolean;
}

interface UsageGroup {
  readonly id: 'codex' | 'antigravity' | 'claude';
  readonly label: string;
  readonly Icon: typeof CodexBadgeIcon;
  readonly status: string | null;
  readonly windows: readonly UsageWindow[];
  readonly issue: CliQuotaIssue | null;
  readonly observedAtMs: number | null;
  readonly rateLimit: CliRateLimitDetail | null;
  readonly errorCode: CliErrorCode | null;
}

const INTL_LOCALES: Readonly<Record<AppLocale, string>> = { ko: 'ko-KR', en: 'en-US' };
const RESET_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
};
const CHECKED_TIME_OPTIONS: Intl.DateTimeFormatOptions = { ...RESET_TIME_OPTIONS, month: 'numeric' };
const STALE_AFTER_MS = 60_000;

function formatResetTime(ms: number): string {
  return new Intl.DateTimeFormat(INTL_LOCALES[currentLocale()], RESET_TIME_OPTIONS).format(ms);
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat(INTL_LOCALES[currentLocale()], { maximumFractionDigits: 1 }).format(value);
}

function windowLabel(minutes: number | null, fallback: string, t: TFunction): string {
  if (minutes === null) return fallback;
  if (minutes % 1440 === 0) return t('admin.cliUsage.windowDays', { n: minutes / 1440 });
  if (minutes % 60 === 0) return t('admin.cliUsage.windowHours', { n: minutes / 60 });
  return t('admin.cliUsage.windowMinutes', { n: minutes });
}

function quotaStatus(
  state: CliQuotaState,
  issue: CliQuotaIssue | null,
  t: TFunction,
): string | null {
  if (issue === 'limited') return t('admin.cliUsage.limited');
  if (issue === 'error') return t('admin.cliUsage.providerError');
  if (issue === 'invalid') return t('admin.cliUsage.invalid');
  if (issue === 'unreported') return t('admin.cliUsage.notReported');
  switch (state) {
    case 'available':
      return t('admin.cliUsage.notReported');
    case 'not_configured':
      return t('admin.cliUsage.notConnected');
    case 'unavailable':
      return t('admin.cliUsage.unavailable');
  }
}

function normalizeResetSec(resetsAtSec: number | null): number | null {
  return resetsAtSec !== null && resetsAtSec > 0 ? resetsAtSec : null;
}

function codexWindow(window: CodexQuotaWindow, id: string, fallback: string, t: TFunction): UsageWindow {
  return {
    id,
    label: windowLabel(window.durationMinutes, fallback, t),
    remaining: 100 - window.usedPercent,
    resetsAtSec: normalizeResetSec(window.resetsAtSec),
    disabled: false,
  };
}

function antigravityWindow(window: AntigravityQuotaWindow, t: TFunction): UsageWindow {
  const bucketPrefix = window.group === 'claude_gpt_oss' ? 'Claude' : 'Gemini';
  return {
    id: window.group + ':' + String(window.durationMinutes),
    label: `${bucketPrefix} ${windowLabel(window.durationMinutes, t('admin.cliUsage.limit'), t)}`,
    remaining: window.remainingFraction === null ? null : window.remainingFraction * 100,
    resetsAtSec: window.remainingFraction === null ? null : normalizeResetSec(window.resetsAtSec),
    disabled: window.remainingFraction === null,
  };
}

function sortAntigravityBucket(
  windows: readonly AntigravityQuotaWindow[],
  group: 'gemini' | 'claude_gpt_oss',
): readonly AntigravityQuotaWindow[] {
  return windows
    .filter((window) => window.group === group)
    .sort((left, right) => left.durationMinutes - right.durationMinutes);
}

const CLAUDE_BUCKET_ORDER: Readonly<Record<ClaudeQuotaBucket, number>> = {
  all_models: 0,
  fable: 1,
  sonnet: 2,
  opus: 3,
};

const CLAUDE_BUCKET_LABEL: Readonly<Record<Exclude<ClaudeQuotaBucket, 'all_models'>, string>> = {
  fable: 'Fable',
  sonnet: 'Sonnet',
  opus: 'Opus',
};

function claudeBucketLabel(bucket: ClaudeQuotaBucket, t: TFunction): string {
  return bucket === 'all_models' ? t('admin.cliUsage.allModels') : CLAUDE_BUCKET_LABEL[bucket];
}

function claudeWindow(window: ClaudeQuotaWindow, t: TFunction): UsageWindow {
  const durationText = windowLabel(window.durationMinutes, t('admin.cliUsage.limit'), t);
  const label =
    window.bucket === 'all_models' && window.durationMinutes < 1440
      ? durationText
      : `${durationText} (${claudeBucketLabel(window.bucket, t)})`;
  return {
    id: `claude:${window.bucket}:${String(window.durationMinutes)}`,
    label,
    remaining: Math.max(0, Math.min(100, 100 - window.usedPercent)),
    resetsAtSec: normalizeResetSec(window.resetsAtSec),
    disabled: false,
  };
}

function sortClaudeWindows(windows: readonly ClaudeQuotaWindow[]): readonly ClaudeQuotaWindow[] {
  return [...windows].sort((left, right) => {
    const orderDiff = CLAUDE_BUCKET_ORDER[left.bucket] - CLAUDE_BUCKET_ORDER[right.bucket];
    return orderDiff !== 0 ? orderDiff : left.durationMinutes - right.durationMinutes;
  });
}

function buildCodexUsageGroup(data: CliQuotasResponse | null, t: TFunction): UsageGroup {
  const windows: UsageWindow[] = [];
  if (data?.primary != null) {
    windows.push(codexWindow(data.primary, 'primary', t('admin.cliUsage.primary'), t));
  }
  if (data?.secondary != null) {
    windows.push(codexWindow(data.secondary, 'secondary', t('admin.cliUsage.secondary'), t));
  }
  const observedAtMs = data === null
    ? null
    : windows.length > 0
      ? data.codexAccountObservedAtMs ?? null
      : data.codexObservedAtMs ?? null;
  return {
    id: 'codex',
    label: 'Codex',
    Icon: CodexBadgeIcon,
    status: data === null ? null : quotaStatus(data.codexState, data.codexIssue ?? null, t),
    windows,
    issue: data?.codexIssue ?? null,
    observedAtMs,
    rateLimit: data?.codexRateLimit ?? null,
    errorCode: data?.codexErrorCode ?? null,
  };
}

function buildAntigravityUsageGroup(data: CliQuotasResponse | null, t: TFunction): UsageGroup {
  const provider = data?.antigravity;
  const windows = provider === null || provider === undefined
    ? []
    : [
        ...sortAntigravityBucket(provider.windows, 'gemini'),
        ...sortAntigravityBucket(provider.windows, 'claude_gpt_oss'),
      ].map((window) => antigravityWindow(window, t));
  return {
    id: 'antigravity',
    label: 'Antigravity',
    Icon: AntigravityBadgeIcon,
    status: data === null
      ? null
      : provider === null || provider === undefined
        ? t('admin.cliUsage.notReported')
        : quotaStatus(provider.state, provider.issue ?? null, t),
    windows,
    issue: provider?.issue ?? null,
    observedAtMs: provider?.observedAtMs ?? null,
    rateLimit: provider?.rateLimit ?? null,
    errorCode: provider?.errorCode ?? null,
  };
}

function buildClaudeUsageGroup(data: CliQuotasResponse | null, t: TFunction): UsageGroup {
  const provider = data?.claude;
  const windows = provider === null || provider === undefined
    ? []
    : sortClaudeWindows(provider.windows).map((window) => claudeWindow(window, t));
  return {
    id: 'claude',
    label: 'Claude Code',
    Icon: ClaudeBadgeIcon,
    status: data === null
      ? null
      : provider === null || provider === undefined
        ? t('admin.cliUsage.notReported')
        : quotaStatus(provider.state, provider.issue ?? null, t),
    windows,
    issue: provider?.issue ?? null,
    observedAtMs: provider?.observedAtMs ?? null,
    rateLimit: provider?.rateLimit ?? null,
    errorCode: provider?.errorCode ?? null,
  };
}

function buildUsageGroups(data: CliQuotasResponse | null, t: TFunction): readonly UsageGroup[] {
  return [
    buildCodexUsageGroup(data, t),
    buildAntigravityUsageGroup(data, t),
    buildClaudeUsageGroup(data, t),
  ];
}

function mostRestrictive(windows: readonly UsageWindow[]): UsageWindow | null {
  let result: UsageWindow | null = null;
  for (const window of windows) {
    if (window.remaining === null) continue;
    if (result === null || result.remaining === null || window.remaining < result.remaining) {
      result = window;
    }
  }
  return result;
}

function remainingLabel(remaining: number, t: TFunction): string {
  if (remaining === 0) return t('admin.cliUsage.exhausted');
  if (remaining > 0 && remaining < 0.1) return t('admin.cliUsage.remainingTiny');
  return t('admin.cliUsage.remaining', { percent: formatPercent(remaining) });
}

function exactResetLabel(resetsAtSec: number | null, t: TFunction): string | null {
  if (resetsAtSec === null || resetsAtSec <= 0) return null;
  return t('admin.cliUsage.resetAt', { time: formatResetTime(resetsAtSec * 1000) });
}

function summaryResetLabel(resetsAtSec: number | null, nowMs: number, t: TFunction): string | null {
  if (resetsAtSec === null || resetsAtSec <= 0) return null;
  const remainingMinutes = Math.ceil((resetsAtSec * 1000 - nowMs) / 60_000);
  if (remainingMinutes <= 0) return t('admin.cliUsage.resetPassed');
  if (remainingMinutes <= 60) {
    return t('admin.cliUsage.resetInMinutes', { n: remainingMinutes });
  }
  if (remainingMinutes <= 36 * 60) {
    return t('admin.cliUsage.resetInHours', { n: Math.ceil(remainingMinutes / 60) });
  }
  return exactResetLabel(resetsAtSec, t);
}

function providerIssueLabel(group: UsageGroup, t: TFunction): string | null {
  if (group.windows.length === 0 || group.issue === null) return null;
  return quotaStatus('unavailable', group.issue, t) ?? t('admin.cliUsage.notReported');
}

function providerTimeLabels(group: UsageGroup, nowMs: number, t: TFunction): readonly string[] {
  if (group.observedAtMs === null) return [t('admin.cliUsage.observationTimeUnknown')];
  const labels = [checkedLabel(group.observedAtMs, nowMs, t)];
  if (nowMs - group.observedAtMs >= STALE_AFTER_MS) labels.push(t('admin.cliUsage.stale'));
  return labels;
}

function providerRateLimitLabels(group: UsageGroup, nowMs: number, t: TFunction): readonly string[] {
  const rateLimit = group.rateLimit;
  if (rateLimit === null) return [];
  const labels: string[] = [];
  if (rateLimit.windowKind !== null) labels.push(rateLimit.windowKind);
  if (rateLimit.retryAfterSec !== null) {
    labels.push(t('admin.cliUsage.retryAfter', { n: Math.ceil(rateLimit.retryAfterSec / 60) }));
  }
  if (rateLimit.resetsAtSec !== null) {
    const reset = summaryResetLabel(rateLimit.resetsAtSec, nowMs, t);
    if (reset !== null) labels.push(reset);
  }
  return labels;
}

function providerObservationDetails(group: UsageGroup, nowMs: number, t: TFunction): string {
  const hasDetails = group.windows.length > 0 || group.issue !== null || group.observedAtMs !== null ||
    group.rateLimit !== null || group.errorCode !== null;
  if (!hasDetails) return '';
  const issueLabel = providerIssueLabel(group, t);
  const details = [
    ...(issueLabel === null ? [] : [issueLabel]),
    ...providerTimeLabels(group, nowMs, t),
    ...providerRateLimitLabels(group, nowMs, t),
    ...(group.errorCode === null ? [] : [t('admin.cliUsage.errorCode', { code: group.errorCode })]),
  ];
  return details.join(' · ');
}

function checkedLabel(observedAtMs: number, nowMs: number, t: TFunction): string {
  const ageMinutes = Math.max(0, Math.floor((nowMs - observedAtMs) / 60_000));
  if (ageMinutes < 1) return t('admin.cliUsage.checkedJustNow');
  if (ageMinutes < 60) return t('admin.cliUsage.checkedMinutesAgo', { n: ageMinutes });
  if (ageMinutes < 24 * 60) return t('admin.cliUsage.checkedHoursAgo', { n: Math.floor(ageMinutes / 60) });
  const time = new Intl.DateTimeFormat(INTL_LOCALES[currentLocale()], CHECKED_TIME_OPTIONS).format(observedAtMs);
  return t('admin.cliUsage.checkedAt', { time });
}

function useQuotaObservationClock(
  data: CliQuotasResponse | null,
  t: TFunction,
): { readonly checked: string | null; readonly nowMs: number } {
  const observedAtMs = data?.observedAtMs ?? null;
  const observationTimes = [
    data?.observedAtMs ?? null,
    data?.codexObservedAtMs ?? null,
    data?.antigravity?.observedAtMs ?? null,
    data?.claude?.observedAtMs ?? null,
  ].filter((time): time is number => time !== null);
  const observationKey = observationTimes.join(':');
  const [nowMs, setNowMs] = useState(Date.now);
  useEffect(() => {
    if (observationKey.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [observationKey]);
  const effectiveNowMs = Math.max(nowMs, ...observationTimes);
  if (data === null) return { checked: null, nowMs: effectiveNowMs };
  if (observedAtMs === null) {
    return { checked: t('admin.cliUsage.observationTimeUnknown'), nowMs: effectiveNowMs };
  }
  const checked = checkedLabel(observedAtMs, effectiveNowMs, t);
  const result = effectiveNowMs - observedAtMs >= STALE_AFTER_MS
    ? checked + ' · ' + t('admin.cliUsage.stale')
    : checked;
  return { checked: result, nowMs: effectiveNowMs };
}

function barClass(remaining: number): string {
  if (remaining <= 10) return 'bg-[var(--error)]';
  if (remaining <= 25) return 'bg-[var(--warning)]';
  return 'bg-[var(--link)]';
}

function UsageBar({
  label,
  remaining,
  compact,
}: {
  readonly label: string;
  readonly remaining: number;
  readonly compact: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role="progressbar"
      aria-label={t('admin.cliUsage.remainingAria', { label })}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={remaining}
      className={
        compact
          ? 'h-1.5 w-full overflow-hidden rounded-full bg-[var(--secondary)]'
          : 'h-2 w-full overflow-hidden rounded-full bg-[var(--secondary)]'
      }
    >
      <span
        className={
          'block h-full rounded-full transition-[width] duration-300 '
          + (remaining > 0 ? 'min-w-0.5 ' : '')
          + barClass(remaining)
        }
        style={{ width: String(remaining) + '%' }}
      />
    </div>
  );
}

function WindowRow({
  groupLabel,
  window,
}: {
  readonly groupLabel: string;
  readonly window: UsageWindow;
}): ReactElement {
  const { t } = useTranslation();
  const resetsAtSec = window.resetsAtSec;
  return (
    <div className="space-y-1.5 py-1.5" data-testid={'cli-usage-window-' + window.id}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 text-[var(--muted-foreground)]">
          <span>{window.label}</span>
          {resetsAtSec === null || resetsAtSec <= 0 ? null : (
            <time
              dateTime={new Date(resetsAtSec * 1000).toISOString()}
              className="mt-0.5 block text-[11px] tabular-nums"
            >
              {exactResetLabel(resetsAtSec, t)}
            </time>
          )}
        </div>
        <span className="shrink-0 font-medium tabular-nums">
          {window.disabled
            ? t('admin.cliUsage.notApplied')
            : window.remaining === null
              ? t('admin.cliUsage.notReported')
              : remainingLabel(window.remaining, t)}
        </span>
      </div>
      {window.remaining === null ? null : (
        <UsageBar label={groupLabel + ' ' + window.label} remaining={window.remaining} compact />
      )}
    </div>
  );
}

function UsageGroupView({
  group,
  detailed,
  nowMs,
}: {
  readonly group: UsageGroup;
  readonly detailed: boolean;
  readonly nowMs: number;
}): ReactElement {
  const { t } = useTranslation();
  const representative = mostRestrictive(group.windows);
  const remaining = representative?.remaining ?? null;
  const allDisabled = group.windows.length > 0 && group.windows.every((window) => window.disabled);
  const observationDetails = providerObservationDetails(group, nowMs, t);
  const status = representative === null
    ? allDisabled
      ? t('admin.cliUsage.notApplied')
      : group.status ?? t('admin.cliUsage.notReported')
    : null;
  const reset = representative === null
    ? null
    : summaryResetLabel(representative.resetsAtSec, nowMs, t);
  const summary = (
    <div className="space-y-2" data-testid={'cli-usage-summary-' + group.id}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <group.Icon className="size-4 shrink-0" />
          <div className="min-w-0">
            <h3 className="font-semibold">{group.label}</h3>
            {representative === null ? null : (
              <p className="text-[11px] text-[var(--muted-foreground)]">
                {representative.label}
                {reset === null ? null : ' · ' + reset}
              </p>
            )}
            {observationDetails.length === 0 ? null : (
              <p className="text-[11px] text-[var(--muted-foreground)]">{observationDetails}</p>
            )}
          </div>
        </div>
        <span className="shrink-0 font-semibold tabular-nums">
          {remaining === null ? status : remainingLabel(remaining, t)}
        </span>
      </div>
      {remaining === null ? null : (
        <UsageBar label={group.label} remaining={remaining} compact={false} />
      )}
    </div>
  );

  if (detailed) {
    return (
      <section
        aria-label={t('admin.cliUsage.groupAria', { label: group.label })}
        className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-3"
      >
        <h3 className="flex items-center gap-2 font-semibold">
          <group.Icon className="size-4 shrink-0" />
          {group.label}
        </h3>
        {group.windows.length === 0 ? (
          <p className="mt-2 text-[11px] text-[var(--muted-foreground)]">{status}</p>
        ) : (
          <div className="mt-2 divide-y divide-[var(--card-border)] border-t border-[var(--card-border)] pt-1">
            {group.windows.map((window) => (
              <WindowRow key={window.id} groupLabel={group.label} window={window} />
            ))}
          </div>
        )}
        {observationDetails.length === 0 ? null : (
          <p className="mt-2 text-[11px] text-[var(--muted-foreground)]">{observationDetails}</p>
        )}
      </section>
    );
  }

  if (group.windows.length === 0) {
    return (
      <section
        aria-label={t('admin.cliUsage.groupAria', { label: group.label })}
        className="rounded-xl px-1 py-2"
        data-testid={'cli-usage-group-' + group.id}
      >
        {summary}
      </section>
    );
  }

  return (
    <details className="group rounded-xl px-1 py-2" data-testid={'cli-usage-group-' + group.id}>
      <summary className="flex cursor-pointer list-none items-start gap-2 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">{summary}</div>
        <ChevronDownIcon className="mt-0.5 size-3.5 shrink-0 text-[var(--muted-foreground)] transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="ml-6 mt-1 divide-y divide-[var(--card-border)] border-t border-[var(--card-border)]">
        {group.windows.map((window) => (
          <WindowRow key={window.id} groupLabel={group.label} window={window} />
        ))}
      </div>
    </details>
  );
}

export function CliUsagePanel({
  data,
  busy,
  error,
  onRefresh,
  detailed = false,
}: CliUsagePanelProps): ReactElement {
  const { t } = useTranslation();
  const groups = buildUsageGroups(data, t);
  const observationClock = useQuotaObservationClock(data, t);
  const checked: string | null = observationClock.checked;
  const effectiveNowMs: number = observationClock.nowMs;

  return (
    <section
      aria-label={t('admin.cliUsage.title')}
      data-testid="cli-usage-panel"
      className={detailed ? 'space-y-3' : 'space-y-1'}
    >
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className={detailed ? 'text-sm font-semibold' : 'text-xs font-semibold'}>{t('admin.cliUsage.title')}</h2>
          <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
            {busy && data === null ? t('admin.cliUsage.checking') : checked ?? t('admin.cliUsage.notChecked')}
          </p>
        </div>
        <button
          type="button"
          aria-label={t('admin.cliUsage.refreshAria')}
          onClick={onRefresh}
          disabled={busy}
          className="flex size-7 items-center justify-center rounded-lg text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--link)] disabled:opacity-45"
        >
          <RefreshIcon className={busy ? 'size-3.5 animate-spin motion-reduce:animate-none' : 'size-3.5'} />
        </button>
      </header>

      {error === null ? null : (
        <p role="alert" className="rounded-lg bg-[var(--error-soft)] px-2.5 py-2 text-[11px] text-[var(--error)]">
          {error}
        </p>
      )}

      {data === null && (busy || error !== null) ? null : (
        <div
          role="status"
          aria-label={t('admin.cliUsage.statusAria')}
          className={
            detailed
              ? 'grid gap-3 md:grid-cols-3'
              : 'divide-y divide-[var(--card-border)]'
          }
        >
          {groups.map((group) => (
            <UsageGroupView
              key={group.id}
              group={group}
              detailed={detailed}
              nowMs={effectiveNowMs}
            />
          ))}
        </div>
      )}
    </section>
  );
}
