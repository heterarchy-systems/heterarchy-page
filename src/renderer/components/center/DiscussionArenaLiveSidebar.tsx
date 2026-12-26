import { useId, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionAdrReceipt,
  DiscussionCompactionItem,
  DiscussionContextPreset,
  DiscussionHarnessContextBudgets,
  DiscussionIssue,
  DiscussionMultipartySessionFields,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import { DiscussionCompactionTabContent } from '../workspace/DiscussionCompactionTabContent';
import { DiscussionSourcesAndRecordsTabContent } from '../workspace/DiscussionSourcesAndRecordsTabContent';
import {
  SummaryIssueRow,
  SummaryPendingQuestionsSection,
  SummaryRoundTurnsSection,
  SummaryTriadStepsSection,
} from './DiscussionArenaLiveSidebarSections';
import {
  formatClockHHMM,
  type DiscussionTurnEditorialMeta,
} from './discussionArenaPresentation';
import type { DiscussionPendingQuestionCard } from './discussionPendingQuestions';
import type { DiscussionModelsMap } from './discussionRoundtableSeats';
import type {
  DiscussionCitationPreviewParams,
  DiscussionSessionSnapshot,
} from './discussionSessionTypes';
import type {
  DiscussionActiveStep,
  DiscussionStepSpec,
  DiscussionTurn,
} from './runDiscussion';

export type DiscussionLiveSidebarTab = 'summary' | 'compaction' | 'sources';

export interface DiscussionArenaLiveSidebarProps {
  readonly activeTab: DiscussionLiveSidebarTab;
  readonly onSelectTab: (tab: DiscussionLiveSidebarTab) => void;
  readonly sessionId: string | null;
  readonly isRunning: boolean;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly steps?: readonly DiscussionStepSpec[] | undefined;
  readonly activeStep?: DiscussionActiveStep | null | undefined;
  readonly turns: readonly DiscussionTurn[];
  readonly currentRoundTurns: readonly DiscussionTurnEditorialMeta[];
  readonly activeSpeakerName: string | null;
  readonly readingTurnSeq: number | null;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly pendingQuestions: readonly DiscussionPendingQuestionCard[];
  readonly models: DiscussionModelsMap;
  readonly allSessions: readonly DiscussionSessionSnapshot[];
  readonly activeWorkspacePath?: string | null | undefined;
  readonly resolvedCompactions: readonly DiscussionCompactionItem[];
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
  readonly compactionBusy: boolean;
  readonly onOpenFullTurn: (turnSeq: number) => void;
  readonly onSelectSession?: ((sessionId: string) => void) | undefined;
  readonly onCreateCompaction?:
    | ((sessionId: string, focusNote?: string | null) => Promise<void>)
    | undefined;
  readonly onRequestAdrDraft?: (() => void) | undefined;
  readonly onVerifyCitations?:
    | ((
        request: VerifyDiscussionCitationsRequest,
        signal?: AbortSignal,
      ) => Promise<VerifyDiscussionCitationsResponse>)
    | undefined;
  readonly onOpenCitationPreview?: ((params: DiscussionCitationPreviewParams) => void) | undefined;
}

const LIVE_SIDEBAR_TABS: readonly DiscussionLiveSidebarTab[] = ['summary', 'compaction', 'sources'];

const LIVE_TAB_LABEL_KEYS = {
  summary: 'discussionArena.sidebar.tabSummary',
  compaction: 'discussionArena.sidebar.tabCompaction',
  sources: 'discussionArena.sidebar.tabSources',
} as const satisfies Record<DiscussionLiveSidebarTab, string>;

function nextTabIndex(key: string, current: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
      return (current + 1) % count;
    case 'ArrowLeft':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** WAI-ARIA tabs: one tab stop (roving tabIndex), arrows/Home/End move focus and select. */
function LiveSidebarTabList({
  idPrefix,
  activeTab,
  compactionCount,
  onSelectTab,
}: {
  readonly idPrefix: string;
  readonly activeTab: DiscussionLiveSidebarTab;
  readonly compactionCount: number;
  readonly onSelectTab: (tab: DiscussionLiveSidebarTab) => void;
}): ReactElement {
  const { t } = useTranslation();
  const tabRefs = useRef(new Map<DiscussionLiveSidebarTab, HTMLButtonElement>());

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const target = nextTabIndex(
      event.key,
      LIVE_SIDEBAR_TABS.indexOf(activeTab),
      LIVE_SIDEBAR_TABS.length,
    );
    const tab = target === null ? undefined : LIVE_SIDEBAR_TABS[target];
    if (tab === undefined) return;
    event.preventDefault();
    onSelectTab(tab);
    tabRefs.current.get(tab)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={t('discussionArena.sidebar.tabsAria')}
      onKeyDown={handleKeyDown}
      className="flex shrink-0 items-center gap-1 border-b border-[var(--card-border)] px-3.5"
    >
      {LIVE_SIDEBAR_TABS.map((tab) => {
        const selected = tab === activeTab;
        return (
          <button
            key={tab}
            ref={(node) => {
              if (node === null) tabRefs.current.delete(tab);
              else tabRefs.current.set(tab, node);
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab}`}
            aria-controls={`${idPrefix}-panel`}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            data-testid={`discussion-live-tab-${tab}`}
            onClick={() => {
              onSelectTab(tab);
            }}
            className={
              selected
                ? 'cursor-pointer whitespace-nowrap border-b-2 border-[var(--foreground)] px-2.5 py-2 text-xs font-semibold text-[var(--foreground)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--link)]'
                : 'cursor-pointer whitespace-nowrap border-b-2 border-transparent px-2.5 py-2 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--link)]'
            }
          >
            <span>{t(LIVE_TAB_LABEL_KEYS[tab])}</span>
            {tab === 'compaction' && compactionCount > 0 ? (
              <span
                data-testid="discussion-live-compaction-count"
                className="ml-1 rounded-full bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums"
              >
                {String(compactionCount)}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function resolveLatestModeratorClock(turns: readonly DiscussionTurn[]): string | null {
  const moderatorTurn = [...turns].reverse().find((turn) => turn.role === 'moderator');
  const formatted = formatClockHHMM(moderatorTurn?.createdAtMs ?? turns.at(-1)?.createdAtMs);
  return formatted.length > 0 ? formatted : null;
}

function SummaryTabContent({
  props,
  sortedIssues,
  latestModeratorClock,
  expandedIssueIds,
  onToggleIssue,
}: {
  readonly props: DiscussionArenaLiveSidebarProps;
  readonly sortedIssues: readonly DiscussionIssue[];
  readonly latestModeratorClock: string | null;
  readonly expandedIssueIds: ReadonlySet<string>;
  readonly onToggleIssue: (issueId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const hasIssuesOrQuestions = sortedIssues.length > 0 || props.pendingQuestions.length > 0;
  return (
    <div className="space-y-7">
      <SummaryRoundTurnsSection
        currentRoundTurns={props.currentRoundTurns}
        readingTurnSeq={props.readingTurnSeq}
        activeSpeakerName={props.activeSpeakerName}
        onOpenFullTurn={props.onOpenFullTurn}
      />

      {!hasIssuesOrQuestions ? (
        <SummaryTriadStepsSection
          steps={props.steps ?? []}
          activeStep={props.activeStep ?? null}
          isRunning={props.isRunning}
        />
      ) : (
        <>
          {sortedIssues.length > 0 ? (
            <section
              data-testid="discussion-live-issues-section"
              className="space-y-1 border-t border-[var(--card-border)] pt-6"
            >
              <div className="flex items-center justify-between gap-2 pb-1">
                <h3 className="text-sm font-semibold text-[var(--foreground)]">
                  {t('discussionArena.sidebar.issuesHeading')}
                </h3>
                {latestModeratorClock !== null ? (
                  <span className="text-xs text-[var(--muted-foreground)] tabular-nums">
                    {t('discussionArena.sidebar.moderatorUpdated', { clock: latestModeratorClock })}
                  </span>
                ) : null}
              </div>

              <div>
                {sortedIssues.map((issue, idx) => (
                  <SummaryIssueRow
                    key={issue.issueId}
                    issue={issue}
                    indexLabel={String(idx + 1).padStart(2, '0')}
                    multiparty={props.multiparty}
                    expanded={expandedIssueIds.has(issue.issueId)}
                    onToggle={() => {
                      onToggleIssue(issue.issueId);
                    }}
                    onOpenFullTurn={props.onOpenFullTurn}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {props.pendingQuestions.length > 0 ? (
            <div className="border-t border-[var(--card-border)] pt-6">
              <SummaryPendingQuestionsSection
                questions={props.pendingQuestions}
                onOpenFullTurn={props.onOpenFullTurn}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/** Integrated live right column inside `DiscussionArenaView` absorbing `Compaction` and `출처·기록`. */
export function DiscussionArenaLiveSidebar(props: DiscussionArenaLiveSidebarProps): ReactElement {
  const { t } = useTranslation();
  const [expandedIssueIds, setExpandedIssueIds] = useState<ReadonlySet<string>>(() => new Set());
  const idPrefix = useId();
  const sortedIssues = [...(props.multiparty?.issues ?? [])].sort(
    (a, b) => a.priority - b.priority,
  );
  const latestModeratorClock = resolveLatestModeratorClock(props.turns);

  const toggleIssue = (issueId: string): void => {
    setExpandedIssueIds((prev) => {
      const next = new Set(prev);
      if (next.has(issueId)) {
        next.delete(issueId);
      } else {
        next.add(issueId);
      }
      return next;
    });
  };

  return (
    <aside
      aria-label={t('discussionArena.sidebar.asideAria')}
      data-testid="discussion-live-sidebar"
      className="flex min-h-0 w-full flex-1 shrink-0 flex-col border-l border-[var(--card-border)] bg-[var(--sidebar)] lg:w-80 xl:w-96"
    >
      <LiveSidebarTabList
        idPrefix={idPrefix}
        activeTab={props.activeTab}
        compactionCount={props.resolvedCompactions.length}
        onSelectTab={props.onSelectTab}
      />

      <div
        role="tabpanel"
        id={`${idPrefix}-panel`}
        aria-labelledby={`${idPrefix}-tab-${props.activeTab}`}
        className="codex-scroll flex-1 overflow-y-auto px-5 py-5"
      >
        {props.activeTab === 'summary' ? (
          <SummaryTabContent
            props={props}
            sortedIssues={sortedIssues}
            latestModeratorClock={latestModeratorClock}
            expandedIssueIds={expandedIssueIds}
            onToggleIssue={toggleIssue}
          />
        ) : props.activeTab === 'compaction' ? (
          <DiscussionCompactionTabContent
            sessionId={props.sessionId}
            isRunning={props.isRunning}
            turnCount={props.turns.length}
            resolvedCompactions={props.resolvedCompactions}
            contextPreset={props.contextPreset}
            contextBudgets={props.contextBudgets}
            compactionBusy={props.compactionBusy}
            onJumpToTurnSeq={props.onOpenFullTurn}
            onCreateCompaction={props.onCreateCompaction}
          />
        ) : (
          <DiscussionSourcesAndRecordsTabContent
            sessionId={props.sessionId}
            isRunning={props.isRunning}
            parentSessionId={props.parentSessionId}
            forkedFromTurnSeq={props.forkedFromTurnSeq}
            adrReceipt={props.adrReceipt}
            turns={props.turns}
            models={props.models}
            allSessions={props.allSessions}
            workspacePath={props.activeWorkspacePath}
            onSelectSession={props.onSelectSession}
            onJumpToTurnSeq={props.onOpenFullTurn}
            onRequestAdrDraft={props.onRequestAdrDraft}
            onVerifyCitations={props.onVerifyCitations}
            onOpenCitationPreview={props.onOpenCitationPreview}
          />
        )}
      </div>
    </aside>
  );
}
