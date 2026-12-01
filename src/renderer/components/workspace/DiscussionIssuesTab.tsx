import { useEffect, useRef, useState, type ReactElement } from 'react';
import type {
  DiscussionIssue,
  DiscussionPhasePlan,
  DiscussionResolutionDraft,
} from '../../api/types';
import {
  formatIssueCategoryLabel,
  formatIssueStatusLabel,
} from '../center/discussionMultipartyConfig';
import { CheckIcon, CopyIcon } from '../icons/MonolineIcons';
import { TW_SUB_CARD } from '../../styles/twTokens';

export function CompactionCopyButton({
  text,
  testId,
}: {
  readonly text: string;
  readonly testId: string;
}): ReactElement {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    [],
  );

  const handleCopy = (): void => {
    try {
      void navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopied(true);
          if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
          }
          timerRef.current = window.setTimeout(() => {
            setCopied(false);
            timerRef.current = null;
          }, 1800);
        })
        .catch(() => undefined);
    } catch {
      // Ignore missing clipboard API in restricted test runtimes.
    }
  };

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={copied ? '압축 요약 복사됨' : '압축 요약 복사'}
      onClick={handleCopy}
      className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
        copied
          ? 'bg-[var(--success-soft)] text-[var(--success)]'
          : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
      }`}
    >
      {copied ? (
        <CheckIcon className="size-3 shrink-0 text-[var(--success)]" />
      ) : (
        <CopyIcon className="size-3 shrink-0" />
      )}
      <span>{copied ? '복사됨' : '복사'}</span>
    </button>
  );
}

export interface DiscussionIssuesTabProps {
  readonly issues: readonly DiscussionIssue[];
  readonly phasePlans: readonly DiscussionPhasePlan[];
  readonly resolutionDrafts: readonly DiscussionResolutionDraft[];
  readonly onScrollToTurnSeq: (turnSeq: number) => void;
}

const MAX_FRONT_ACTIVE_ISSUES = 5;

function findLatestDraftForIssue(
  drafts: readonly DiscussionResolutionDraft[],
  issueId: string,
): DiscussionResolutionDraft | null {
  let latest: DiscussionResolutionDraft | null = null;
  for (const draft of drafts) {
    if (draft.issueId === issueId && (latest === null || draft.revision > latest.revision)) {
      latest = draft;
    }
  }
  return latest;
}

function collectPendingResponders(
  phasePlans: readonly DiscussionPhasePlan[],
  issueId: string,
): readonly string[] {
  const latestPlan = phasePlans.at(-1);
  if (latestPlan === undefined) {
    return [];
  }
  const seen = new Set<string>();
  for (const assignment of latestPlan.assignments) {
    if (assignment.issueId === issueId) {
      seen.add(assignment.participantId);
    }
  }
  return Array.from(seen);
}

function IssueCard({
  issue,
  draft,
  responders,
  onScrollToTurnSeq,
}: {
  readonly issue: DiscussionIssue;
  readonly draft: DiscussionResolutionDraft | null;
  readonly responders: readonly string[];
  readonly onScrollToTurnSeq: (turnSeq: number) => void;
}): ReactElement {
  return (
    <div
      data-testid={`discussion-issue-card-${issue.issueId}`}
      className={`${TW_SUB_CARD} space-y-2 p-3 text-left`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] font-semibold text-[var(--link)]">
              {issue.issueId}
            </span>
            <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
              {formatIssueCategoryLabel(issue.category)}
            </span>
          </div>
          <h4 className="text-xs font-semibold text-[var(--foreground)]">{issue.title}</h4>
        </div>

        <span className="shrink-0 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
          {formatIssueStatusLabel(issue.status)}
        </span>
      </div>

      {issue.description.trim().length > 0 ? (
        <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
          {issue.description}
        </p>
      ) : null}

      {issue.sourceTurnSeqs.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1 text-[11px]">
          <span className="text-[var(--muted-foreground)]">연결 발언:</span>
          {issue.sourceTurnSeqs.map((seq) => (
            <button
              key={seq}
              type="button"
              onClick={() => {
                onScrollToTurnSeq(seq);
              }}
              className="cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--link)] tabular-nums hover:bg-[var(--secondary)]"
            >
              #{String(seq)}
            </button>
          ))}
        </div>
      ) : null}

      {responders.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
          <span>배정 응답자:</span>
          {responders.map((pid) => (
            <span
              key={pid}
              className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
            >
              {pid}
            </span>
          ))}
        </div>
      ) : null}

      {draft !== null ? (
        <div
          data-testid={`discussion-resolution-draft-${issue.issueId}-rev-${String(draft.revision)}`}
          className="space-y-1 rounded-xl border border-[var(--link)]/30 bg-[var(--link-soft)]/30 p-2.5"
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[var(--foreground)]">잠정 결론안 (3.5단계)</span>
            <span className="font-mono text-[var(--link)]">rev {String(draft.revision)}</span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--foreground)]">{draft.statement}</p>
          {draft.conditions.length > 0 ? (
            <div className="text-[11px] text-[var(--muted-foreground)]">
              조건: {draft.conditions.join(' · ')}
            </div>
          ) : null}
          {draft.unresolvedPoints.length > 0 ? (
            <div className="text-[11px] text-[var(--warning)]">
              미해소: {draft.unresolvedPoints.join(' · ')}
            </div>
          ) : null}
        </div>
      ) : null}

      {issue.deferredReason !== null ? (
        <div className="text-[11px] text-[var(--muted-foreground)]">
          보류 사유: {issue.deferredReason}
        </div>
      ) : null}
    </div>
  );
}

export function DiscussionRightPaneTabBar({
  activeTab,
  issuesCount,
  compactionsCount,
  onSelectTab,
}: {
  readonly activeTab: 'issues' | 'compaction' | 'artifacts';
  readonly issuesCount: number;
  readonly compactionsCount: number;
  readonly onSelectTab: (tab: 'issues' | 'compaction' | 'artifacts') => void;
}): ReactElement {
  const tabClass = (active: boolean): string =>
    active
      ? 'px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--foreground)] text-xs font-medium transition-colors duration-150 cursor-pointer'
      : 'px-2.5 py-1 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-xs font-medium transition-colors duration-150 cursor-pointer';
  return (
    <div
      className="flex items-center gap-1 min-w-0 flex-wrap"
      role="tablist"
      aria-label="Discussion workspace tabs"
    >
      <button
        type="button"
        role="tab"
        data-testid="discussion-pane-tab-issues"
        aria-selected={activeTab === 'issues'}
        onClick={() => {
          onSelectTab('issues');
        }}
        className={tabClass(activeTab === 'issues')}
      >
        <span>쟁점 · 결론안</span>
        {issuesCount > 0 ? (
          <span className="font-mono text-[11px] text-[var(--muted-foreground)] ml-1 tabular-nums">
            {String(issuesCount)}
          </span>
        ) : null}
      </button>

      <button
        type="button"
        role="tab"
        data-testid="discussion-pane-tab-compaction"
        aria-selected={activeTab === 'compaction'}
        onClick={() => {
          onSelectTab('compaction');
        }}
        className={tabClass(activeTab === 'compaction')}
      >
        <span>Compaction</span>
        {compactionsCount > 0 ? (
          <span className="font-mono text-[11px] text-[var(--muted-foreground)] ml-1 tabular-nums">
            {String(compactionsCount)}
          </span>
        ) : null}
      </button>

      <button
        type="button"
        role="tab"
        data-testid="discussion-pane-tab-artifacts"
        aria-selected={activeTab === 'artifacts'}
        onClick={() => {
          onSelectTab('artifacts');
        }}
        className={tabClass(activeTab === 'artifacts')}
      >
        <span>산출물 · 출처</span>
      </button>
    </div>
  );
}

export function DiscussionIssuesTab({
  issues,
  phasePlans,
  resolutionDrafts,
  onScrollToTurnSeq,
}: DiscussionIssuesTabProps): ReactElement {
  if (issues.length === 0 && resolutionDrafts.length === 0) {
    return (
      <div
        data-testid="discussion-issues-tab-panel"
        className="flex-1 p-5 text-center text-xs text-[var(--muted-foreground)]"
      >
        아직 정리된 다자 쟁점이나 잠정 결론안(3.5단계)이 없습니다. 2단계 쟁점 정리 이후 표시됩니다.
      </div>
    );
  }

  const sorted = [...issues].sort((a, b) => a.priority - b.priority);
  const nonBacklog = sorted.filter((item) => item.status !== 'backlog');
  const activeFront = nonBacklog.slice(0, MAX_FRONT_ACTIVE_ISSUES);
  const overflowAndBacklog = [
    ...nonBacklog.slice(MAX_FRONT_ACTIVE_ISSUES),
    ...sorted.filter((item) => item.status === 'backlog'),
  ];

  return (
    <div
      data-testid="discussion-issues-tab-panel"
      className="codex-scroll flex-1 space-y-4 overflow-y-auto p-4"
    >
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs font-semibold text-[var(--foreground)]">
          <span>활성 쟁점 (기본 최대 {String(MAX_FRONT_ACTIVE_ISSUES)}개)</span>
          <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {String(activeFront.length)}건
          </span>
        </div>
        {activeFront.map((issue) => (
          <IssueCard
            key={issue.issueId}
            issue={issue}
            draft={findLatestDraftForIssue(resolutionDrafts, issue.issueId)}
            responders={collectPendingResponders(phasePlans, issue.issueId)}
            onScrollToTurnSeq={onScrollToTurnSeq}
          />
        ))}
      </div>

      {overflowAndBacklog.length > 0 ? (
        <div data-testid="discussion-backlog-issues-section" className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted-foreground)]">
            <span>대기 쟁점 (Backlog)</span>
            <span className="font-mono text-[11px] tabular-nums">
              {String(overflowAndBacklog.length)}건
            </span>
          </div>
          {overflowAndBacklog.map((issue) => (
            <IssueCard
              key={issue.issueId}
              issue={issue}
              draft={findLatestDraftForIssue(resolutionDrafts, issue.issueId)}
              responders={collectPendingResponders(phasePlans, issue.issueId)}
              onScrollToTurnSeq={onScrollToTurnSeq}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
