import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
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
      aria-label={t(copied ? 'discussionOutcome.issues.copiedSummaryAria' : 'discussionOutcome.issues.copySummaryAria')}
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
      <span>{t(copied ? 'discussionOutcome.issues.copied' : 'discussionOutcome.issues.copy')}</span>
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
  const { t } = useTranslation();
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
          <span className="text-[var(--muted-foreground)]">{t('discussionOutcome.issues.linkedTurns')}</span>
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
          <span>{t('discussionOutcome.issues.assignedResponders')}</span>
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
            <span className="font-semibold text-[var(--foreground)]">{t('discussionOutcome.issues.draftTitle')}</span>
            <span className="font-mono text-[var(--link)]">rev {String(draft.revision)}</span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--foreground)]">{draft.statement}</p>
          {draft.conditions.length > 0 ? (
            <div className="text-[11px] text-[var(--muted-foreground)]">
              {t('discussionOutcome.issues.conditions', { items: draft.conditions.join(' · ') })}
            </div>
          ) : null}
          {draft.unresolvedPoints.length > 0 ? (
            <div className="text-[11px] text-[var(--warning)]">
              {t('discussionOutcome.issues.unresolved', { items: draft.unresolvedPoints.join(' · ') })}
            </div>
          ) : null}
        </div>
      ) : null}

      {issue.deferredReason !== null ? (
        <div className="text-[11px] text-[var(--muted-foreground)]">
          {t('discussionOutcome.issues.deferredReason', { reason: issue.deferredReason })}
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
  const { t } = useTranslation();
  const tabClass = (active: boolean): string =>
    active
      ? 'px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--foreground)] text-xs font-medium transition-colors duration-150 cursor-pointer'
      : 'px-2.5 py-1 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-xs font-medium transition-colors duration-150 cursor-pointer';
  return (
    <div
      className="flex items-center gap-1 min-w-0 flex-wrap"
      role="tablist"
      aria-label={t('discussionOutcome.issues.tabsAria')}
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
        <span>{t('discussionOutcome.issues.tabIssues')}</span>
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
        <span>{t('discussionOutcome.issues.tabCompaction')}</span>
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
        <span>{t('discussionOutcome.issues.tabArtifacts')}</span>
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
  const { t } = useTranslation();
  if (issues.length === 0 && resolutionDrafts.length === 0) {
    return (
      <div
        data-testid="discussion-issues-tab-panel"
        className="flex-1 p-5 text-center text-xs text-[var(--muted-foreground)]"
      >
        {t('discussionOutcome.issues.empty')}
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
          <span>{t('discussionOutcome.issues.activeHeading', { max: MAX_FRONT_ACTIVE_ISSUES })}</span>
          <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {t('discussionOutcome.issues.itemCount', { count: activeFront.length })}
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
            <span>{t('discussionOutcome.issues.backlogHeading')}</span>
            <span className="text-[11px] tabular-nums">
              {t('discussionOutcome.issues.itemCount', { count: overflowAndBacklog.length })}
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
