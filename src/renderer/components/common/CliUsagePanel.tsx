import { useEffect, useState, type ReactElement } from 'react';
import type {
  AntigravityQuotaWindow,
  CliQuotaState,
  CliQuotasResponse,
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
  readonly id: 'codex' | 'gemini' | 'claude';
  readonly label: string;
  readonly Icon: typeof CodexBadgeIcon;
  readonly status: string | null;
  readonly windows: readonly UsageWindow[];
}

const RESET_TIME = new Intl.DateTimeFormat('ko-KR', {
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const CHECKED_TIME = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const PERCENT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

function windowLabel(minutes: number | null, fallback: string): string {
  if (minutes === null) return fallback;
  if (minutes % 1440 === 0) return String(minutes / 1440) + '일';
  if (minutes % 60 === 0) return String(minutes / 60) + '시간';
  return String(minutes) + '분';
}

function quotaStatus(state: CliQuotaState, emptyLabel: string): string | null {
  switch (state) {
    case 'available':
      return emptyLabel;
    case 'not_configured':
      return 'CLI 미연결';
    case 'unavailable':
      return '조회 불가';
  }
}

function codexWindow(window: CodexQuotaWindow, id: string, fallback: string): UsageWindow {
  return {
    id,
    label: windowLabel(window.durationMinutes, fallback),
    remaining: 100 - window.usedPercent,
    resetsAtSec: window.resetsAtSec,
    disabled: false,
  };
}

function antigravityWindow(window: AntigravityQuotaWindow): UsageWindow {
  return {
    id: window.group + ':' + String(window.durationMinutes),
    label: windowLabel(window.durationMinutes, '한도'),
    remaining: window.remainingFraction === null ? null : window.remainingFraction * 100,
    resetsAtSec: window.remainingFraction === null ? null : window.resetsAtSec,
    disabled: window.remainingFraction === null,
  };
}

function buildUsageGroups(data: CliQuotasResponse | null): readonly UsageGroup[] {
  const codexWindows = data === null
    ? []
    : [
        ...(data.primary === null ? [] : [codexWindow(data.primary, 'primary', '기본')]),
        ...(data.secondary === null ? [] : [codexWindow(data.secondary, 'secondary', '추가')]),
      ];
  const antigravity = data?.antigravity;
  const antigravityStatus = antigravity === null || antigravity === undefined
    ? '잔여율 미제공'
    : quotaStatus(antigravity.state, '잔여율 미제공');
  const antigravityWindows = antigravity?.windows ?? [];

  return [
    {
      id: 'codex',
      label: 'Codex',
      Icon: CodexBadgeIcon,
      status: data === null ? null : quotaStatus(data.codexState, '잔여율 미제공'),
      windows: codexWindows,
    },
    {
      id: 'gemini',
      label: 'Gemini',
      Icon: AntigravityBadgeIcon,
      status: data === null ? null : antigravityStatus,
      windows: antigravityWindows
        .filter((window) => window.group === 'gemini')
        .map(antigravityWindow),
    },
    {
      id: 'claude',
      label: 'Claude·GPT-OSS',
      Icon: ClaudeBadgeIcon,
      status: data === null ? null : antigravityStatus,
      windows: antigravityWindows
        .filter((window) => window.group === 'claude_gpt_oss')
        .map(antigravityWindow),
    },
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

function remainingLabel(remaining: number): string {
  if (remaining === 0) return '소진 · 0%';
  if (remaining > 0 && remaining < 0.1) return '잔여 <0.1%';
  return '잔여 ' + PERCENT.format(remaining) + '%';
}

function exactResetLabel(resetsAtSec: number | null): string | null {
  if (resetsAtSec === null) return null;
  return RESET_TIME.format(resetsAtSec * 1000) + ' 갱신';
}

function summaryResetLabel(resetsAtSec: number | null, nowMs: number): string | null {
  if (resetsAtSec === null) return null;
  const remainingMinutes = Math.ceil((resetsAtSec * 1000 - nowMs) / 60_000);
  if (remainingMinutes <= 0) return '갱신 시각 지남';
  if (remainingMinutes <= 60) {
    return String(remainingMinutes) + '분 후 갱신';
  }
  if (remainingMinutes <= 36 * 60) {
    return String(Math.ceil(remainingMinutes / 60)) + '시간 후 갱신';
  }
  return exactResetLabel(resetsAtSec);
}

function checkedLabel(observedAtMs: number, nowMs: number): string {
  const ageMinutes = Math.max(0, Math.floor((nowMs - observedAtMs) / 60_000));
  if (ageMinutes < 1) return '방금 확인';
  if (ageMinutes < 60) return String(ageMinutes) + '분 전 확인';
  if (ageMinutes < 24 * 60) return String(Math.floor(ageMinutes / 60)) + '시간 전 확인';
  return CHECKED_TIME.format(observedAtMs) + ' 확인';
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
  return (
    <div
      role="progressbar"
      aria-label={label + ' 잔여 사용량'}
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
  const resetsAtSec = window.resetsAtSec;
  return (
    <div className="space-y-1.5 py-1.5" data-testid={'cli-usage-window-' + window.id}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 text-[var(--muted-foreground)]">
          <span>{window.label}</span>
          {resetsAtSec === null ? null : (
            <time
              dateTime={new Date(resetsAtSec * 1000).toISOString()}
              className="mt-0.5 block text-[11px] tabular-nums"
            >
              {exactResetLabel(resetsAtSec)}
            </time>
          )}
        </div>
        <span className="shrink-0 font-medium tabular-nums">
          {window.disabled
            ? '적용 안 됨'
            : window.remaining === null
              ? '잔여율 미제공'
              : remainingLabel(window.remaining)}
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
  const representative = mostRestrictive(group.windows);
  const remaining = representative?.remaining ?? null;
  const allDisabled = group.windows.length > 0 && group.windows.every((window) => window.disabled);
  const status = representative === null
    ? allDisabled
      ? '적용 안 됨'
      : group.status ?? '잔여율 미제공'
    : null;
  const reset = representative === null
    ? null
    : summaryResetLabel(representative.resetsAtSec, nowMs);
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
          </div>
        </div>
        <span className="shrink-0 font-semibold tabular-nums">
          {remaining === null ? status : remainingLabel(remaining)}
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
        aria-label={group.label + ' 사용량'}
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
      </section>
    );
  }

  if (group.windows.length === 0) {
    return (
      <section
        aria-label={group.label + ' 사용량'}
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
  const observedAtMs = data?.observedAtMs ?? null;
  const [nowMs, setNowMs] = useState(Date.now);
  useEffect(() => {
    if (observedAtMs === null) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [observedAtMs]);
  const effectiveNowMs = data === null ? nowMs : Math.max(nowMs, data.observedAtMs);
  const groups = buildUsageGroups(data);
  const checked = data === null ? null : checkedLabel(data.observedAtMs, effectiveNowMs);

  return (
    <section
      aria-label="CLI 사용량"
      data-testid="cli-usage-panel"
      className={detailed ? 'space-y-3' : 'space-y-1'}
    >
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className={detailed ? 'text-sm font-semibold' : 'text-xs font-semibold'}>CLI 사용량</h2>
          <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
            {busy && data === null ? '사용량 확인 중…' : checked ?? '아직 확인하지 않음'}
          </p>
        </div>
        <button
          type="button"
          aria-label="사용량 새로고침"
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
          aria-label="CLI 할당량 상태"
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
