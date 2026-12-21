import { useMemo, useState, type ReactElement } from 'react';
import type { NativeOrganizationTeam } from '../../../../api/nativeOrganizationTypes';
import { TW_CARD, TW_FOCUS_RING } from '../../../../styles/twTokens';
import { MarkdownContent } from '../../../common/MarkdownContent';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DiscussionIcon,
  ExternalLinkIcon,
  HorizontalExpandIcon,
  InboxIcon,
  RefreshIcon,
} from '../../../icons/MonolineIcons';
import type { CeoExecutiveReportItem } from './ceoRoomClient';

export interface CeoReportFeedPanelProps {
  readonly reports: readonly CeoExecutiveReportItem[];
  readonly teams: readonly NativeOrganizationTeam[];
  readonly loading: boolean;
  readonly refreshing: boolean;
  readonly loadError: string | null;
  readonly lastSyncedAtMs: number | null;
  readonly readOnly: boolean;
  readonly focused: boolean;
  readonly onToggleFocus: () => void;
  readonly onRefresh: () => void;
  readonly onAskCeoAboutReport: (report: CeoExecutiveReportItem) => void;
  readonly onOpenExecutionRun?: ((dagRunId: string) => void) | undefined;
}

interface TeamFilterOption {
  readonly key: string;
  readonly label: string;
  readonly count: number;
}

const KIND_STYLE_MAP: Readonly<
  Record<string, { readonly label: string; readonly className: string }>
> = {
  EXECUTIVE_REPORT: {
    label: '경영 보고',
    className: 'bg-[var(--success-soft)] text-[var(--success)]',
  },
  CEO_ARBITRATION: {
    label: 'CEO 중재',
    className: 'bg-[var(--full-access-purple-soft)] text-[var(--full-access-purple)]',
  },
  DAG_SUMMARY: {
    label: 'DAG 요약',
    className: 'bg-[var(--link-soft)] text-[var(--link)]',
  },
};

const STATUS_STYLE_MAP: Readonly<
  Record<string, { readonly label: string; readonly className: string }>
> = {
  SETTLED: { label: '정착 완료', className: 'bg-[var(--success-soft)] text-[var(--success)]' },
  COMPLETED: { label: '완료', className: 'bg-[var(--success-soft)] text-[var(--success)]' },
  DELIVERED: { label: '수신됨', className: 'bg-[var(--success-soft)] text-[var(--success)]' },
  ACCEPTED: { label: '승인됨', className: 'bg-[var(--success-soft)] text-[var(--success)]' },
  HUMAN_REVIEW: { label: '검토 필요', className: 'bg-[var(--warning-soft)] text-[var(--warning)]' },
  NEEDS_DECISION: { label: '결정 필요', className: 'bg-[var(--warning-soft)] text-[var(--warning)]' },
  PENDING: { label: '대기 중', className: 'bg-[var(--warning-soft)] text-[var(--warning)]' },
  OPEN: { label: '진행 중', className: 'bg-[var(--link-soft)] text-[var(--link)]' },
  FAILED: { label: '실패', className: 'bg-[var(--error-soft)] text-[var(--error)]' },
  REJECTED: { label: '반려됨', className: 'bg-[var(--error-soft)] text-[var(--error)]' },
};

function reportTeamKey(report: CeoExecutiveReportItem): string {
  const teamId = report.team_id?.trim() ?? '';
  if (teamId.length > 0) return teamId;
  const teamName = report.team_name.trim();
  return teamName.length > 0 ? `name:${teamName}` : 'org:shared';
}

function formatReportTimestamp(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '--:--';
  const date = new Date(timestampMs);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildTeamFilterOptions(
  teams: readonly NativeOrganizationTeam[],
  reports: readonly CeoExecutiveReportItem[],
): readonly TeamFilterOption[] {
  const countsByKey = new Map<string, number>();
  const extraLabelByKey = new Map<string, string>();
  for (const report of reports) {
    const key = reportTeamKey(report);
    countsByKey.set(key, (countsByKey.get(key) ?? 0) + 1);
    if (!extraLabelByKey.has(key)) {
      extraLabelByKey.set(key, report.team_name.trim() || '조직 공통');
    }
  }

  const seenKeys = new Set<string>();
  const teamOptions: TeamFilterOption[] = [];
  for (const entry of teams) {
    seenKeys.add(entry.team.teamId);
    teamOptions.push({
      key: entry.team.teamId,
      label: entry.team.name,
      count: countsByKey.get(entry.team.teamId) ?? 0,
    });
  }
  for (const [key, count] of countsByKey.entries()) {
    if (seenKeys.has(key)) continue;
    teamOptions.push({ key, label: extraLabelByKey.get(key) ?? '조직 공통', count });
  }

  return [{ key: 'all', label: '전체 팀', count: reports.length }, ...teamOptions];
}

function ReportKindBadge({ kind }: { readonly kind: string }): ReactElement {
  const normalized = kind.trim().toUpperCase();
  const meta = KIND_STYLE_MAP[normalized] ?? {
    label: normalized.length > 0 ? normalized : '보고서',
    className: 'bg-[var(--secondary)] text-[var(--foreground)]',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold shrink-0 ${meta.className}`}>
      {meta.label}
    </span>
  );
}

function ReportStatusPill({ status }: { readonly status: string }): ReactElement {
  const normalized = status.trim().toUpperCase();
  const meta = STATUS_STYLE_MAP[normalized] ?? {
    label: normalized.length > 0 ? normalized : '수신됨',
    className: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${meta.className}`}>
      {meta.label}
    </span>
  );
}

function ReportCard({
  report,
  readOnly,
  onAskCeoAboutReport,
  onOpenExecutionRun,
}: {
  readonly report: CeoExecutiveReportItem;
  readonly readOnly: boolean;
  readonly onAskCeoAboutReport: (report: CeoExecutiveReportItem) => void;
  readonly onOpenExecutionRun?: ((dagRunId: string) => void) | undefined;
}): ReactElement {
  const [expanded, setExpanded] = useState(false);
  const hasMarkdownBody = report.body_markdown.trim().length > 0;
  const dagRunId = report.dag_run_id?.trim() ?? '';
  const canOpenDag = dagRunId.length > 0 && onOpenExecutionRun !== undefined;

  return (
    <li data-testid={`ceo-report-card-${report.report_id}`}>
      <article className={`${TW_CARD} p-3.5 space-y-2.5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <ReportKindBadge kind={report.kind} />
            <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] truncate max-w-44">
              {report.team_name.trim() || '조직 공통'}
            </span>
            <ReportStatusPill status={report.status} />
          </div>
          <time className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)] shrink-0">
            {formatReportTimestamp(report.created_at_ms)}
          </time>
        </div>

        <div className="space-y-1">
          <h4 className="text-sm font-semibold text-[var(--foreground)] leading-snug break-words">
            {report.title.trim() || '제목 없는 팀 보고'}
          </h4>
          {report.summary.trim().length > 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed break-words select-text">
              {report.summary}
            </p>
          ) : null}
        </div>

        {expanded && hasMarkdownBody ? (
          <div
            data-testid={`ceo-report-body-${report.report_id}`}
            className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 max-h-80 overflow-y-auto codex-scroll"
          >
            <MarkdownContent text={report.body_markdown} size="compact" />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {hasMarkdownBody ? (
              <button
                type="button"
                aria-expanded={expanded}
                data-testid={`ceo-report-expand-${report.report_id}`}
                onClick={() => {
                  setExpanded((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
              >
                {expanded ? (
                  <ChevronDownIcon className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRightIcon className="w-3.5 h-3.5" />
                )}
                <span>{expanded ? '전문 접기' : '전문 보기'}</span>
              </button>
            ) : null}
            {canOpenDag ? (
              <button
                type="button"
                data-testid={`ceo-report-open-dag-${report.report_id}`}
                onClick={() => {
                  onOpenExecutionRun(dagRunId);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
              >
                <ExternalLinkIcon className="w-3 h-3" />
                <span>원본 DAG 열기</span>
              </button>
            ) : null}
          </div>

          <button
            type="button"
            disabled={readOnly}
            data-testid={`ceo-report-ask-${report.report_id}`}
            onClick={() => {
              onAskCeoAboutReport(report);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--card-border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <DiscussionIcon className="w-3 h-3 text-[var(--link)]" />
            <span>이 보고서에 대해 CEO에게 질문</span>
          </button>
        </div>
      </article>
    </li>
  );
}

function ReportEmptyState({
  loading,
  filtered,
}: {
  readonly loading: boolean;
  readonly filtered: boolean;
}): ReactElement {
  return (
    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] px-5 py-10 text-center space-y-2.5">
      <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--background)] border border-[var(--card-border)] flex items-center justify-center text-[var(--muted-foreground)]">
        <InboxIcon className="w-4 h-4" />
      </div>
      <p className="text-xs font-semibold text-[var(--foreground)]">
        {loading
          ? 'CEO 보고함을 불러오는 중입니다…'
          : filtered
            ? '선택한 팀에서 수신된 보고서가 없습니다'
            : '아직 수신된 팀 보고가 없습니다'}
      </p>
      <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed max-w-xs mx-auto">
        {loading
          ? '조직 원장과 팀 보고 기록을 조회하고 있습니다.'
          : '팀 DAG가 정착되거나 CEO 중재·경영 보고가 생성되면 4초 간격으로 자동 반영됩니다.'}
      </p>
    </div>
  );
}

/** Left/side inbox showing settled executive reports, CEO arbitrations, and DAG summaries by team. */
export function CeoReportFeedPanel({
  reports,
  teams,
  loading,
  refreshing,
  loadError,
  lastSyncedAtMs,
  readOnly,
  focused,
  onToggleFocus,
  onRefresh,
  onAskCeoAboutReport,
  onOpenExecutionRun,
}: CeoReportFeedPanelProps): ReactElement {
  const [selectedTeamFilter, setSelectedTeamFilter] = useState<string>('all');

  const filterOptions = useMemo(() => buildTeamFilterOptions(teams, reports), [teams, reports]);
  const effectiveFilter = filterOptions.some((opt) => opt.key === selectedTeamFilter)
    ? selectedTeamFilter
    : 'all';

  const visibleReports = useMemo(() => {
    const filtered =
      effectiveFilter === 'all'
        ? reports
        : reports.filter((item) => reportTeamKey(item) === effectiveFilter);
    return [...filtered].sort((a, b) => {
      if (a.created_at_ms !== b.created_at_ms) return b.created_at_ms - a.created_at_ms;
      return b.report_id.localeCompare(a.report_id);
    });
  }, [reports, effectiveFilter]);

  return (
    <section
      aria-label="CEO 개별 보고 수신 창"
      data-testid="ceo-report-feed-panel"
      className={`${TW_CARD} flex flex-col min-h-0 h-full overflow-hidden`}
    >
      <header className="px-4 py-3 border-b border-[var(--card-border)] space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <InboxIcon className="w-4 h-4 text-[var(--foreground)]" />
            <h3 className="text-sm font-semibold text-[var(--foreground)]">CEO 보고함</h3>
            <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] font-medium tabular-nums text-[var(--foreground)]">
              {visibleReports.length}건
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              title={
                lastSyncedAtMs !== null
                  ? `마지막 동기화: ${formatReportTimestamp(lastSyncedAtMs)}`
                  : '4초마다 자동 새로고침'
              }
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)] font-mono tabular-nums"
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${refreshing ? 'bg-[var(--link)] animate-pulse' : 'bg-[var(--success)]'}`}
              />
              <span>4초 자동</span>
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="보고함 새로고침"
              className={`p-1.5 rounded-full border border-[var(--card-border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <RefreshIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-pressed={focused}
              onClick={onToggleFocus}
              aria-label={focused ? '분할 보기로 돌아가기' : '보고함 전체 너비로 보기'}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--card-border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <HorizontalExpandIcon className="w-3.5 h-3.5" />
              <span>{focused ? '분할 보기' : '보고함 확대'}</span>
            </button>
          </div>
        </div>

        <div
          role="group"
          aria-label="팀별 보고 필터"
          className="flex flex-wrap items-center gap-1.5"
        >
          {filterOptions.map((option) => {
            const active = option.key === effectiveFilter;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={active}
                data-testid={`ceo-report-filter-${option.key}`}
                onClick={() => {
                  setSelectedTeamFilter(option.key);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'bg-[var(--foreground)] text-[var(--background)]'
                    : 'bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                } ${TW_FOCUS_RING}`}
              >
                <span className="truncate max-w-32">{option.label}</span>
                <span className="font-mono tabular-nums opacity-80">{option.count}</span>
              </button>
            );
          })}
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto codex-scroll p-3.5 space-y-2.5">
        {loadError !== null ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3 py-2.5 text-xs text-[var(--error)]"
          >
            <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
        ) : null}

        {visibleReports.length === 0 ? (
          <ReportEmptyState loading={loading} filtered={effectiveFilter !== 'all'} />
        ) : (
          <ul className="space-y-2.5">
            {visibleReports.map((report) => (
              <ReportCard
                key={report.report_id}
                report={report}
                readOnly={readOnly}
                onAskCeoAboutReport={onAskCeoAboutReport}
                onOpenExecutionRun={onOpenExecutionRun}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
