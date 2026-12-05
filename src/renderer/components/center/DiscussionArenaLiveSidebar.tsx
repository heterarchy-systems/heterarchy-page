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
import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import { CheckIcon, ChevronDownIcon, ExternalLinkIcon } from '../icons/MonolineIcons';
import { DiscussionCompactionTabContent } from '../workspace/DiscussionCompactionTabContent';
import {
  DiscussionSourcesAndRecordsTabContent,
  type DiscussionCitationPreviewParams,
} from '../workspace/DiscussionSourcesAndRecordsTabContent';
import type { DiscussionSessionSnapshot } from './DiscussionRoom';
import {
  findLatestResolutionDraft,
  formatClockHHMM,
  formatIssueSubtitle,
  type DiscussionTurnEditorialMeta,
} from './discussionArenaPresentation';
import type { DiscussionPendingQuestionCard } from './discussionPendingQuestions';
import type {
  DiscussionActiveStep,
  DiscussionParticipantRole,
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
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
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

function SummaryRoundTurnsSection({
  currentRoundTurns,
  readingTurnSeq,
  activeSpeakerName,
  onOpenFullTurn,
}: {
  readonly currentRoundTurns: readonly DiscussionTurnEditorialMeta[];
  readonly readingTurnSeq: number | null;
  readonly activeSpeakerName: string | null;
  readonly onOpenFullTurn: (turnSeq: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section data-testid="discussion-live-round-turns" className="space-y-3">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('discussionArena.sidebar.roundTurnsHeading')}</h3>

      {currentRoundTurns.length === 0 && activeSpeakerName === null ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('discussionArena.sidebar.roundTurnsEmpty')}</p>
      ) : (
        <ul className="-mx-2.5 space-y-0.5">
          {currentRoundTurns.map((meta) => {
            const isReading = readingTurnSeq === meta.turnSeq;
            return (
              <li key={meta.turnSeq}>
                <button
                  type="button"
                  data-testid={`discussion-sidebar-turn-${String(meta.turnSeq)}`}
                  data-reading={isReading ? 'true' : 'false'}
                  onClick={() => {
                    onOpenFullTurn(meta.turnSeq);
                  }}
                  className={`flex w-full cursor-pointer items-start gap-3 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    isReading ? 'bg-[var(--link-soft)]' : 'hover:bg-[var(--secondary)]'
                  }`}
                >
                  <span className="mt-0.5 w-10 shrink-0 text-xs text-[var(--muted-foreground)] tabular-nums">
                    {meta.clockLabel.length > 0 ? meta.clockLabel : `#${String(meta.turnSeq)}`}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate text-sm font-medium ${
                        isReading ? 'text-[var(--link)]' : 'text-[var(--foreground)]'
                      }`}
                    >
                      {meta.speakerName}
                    </div>
                    <div className="truncate text-xs text-[var(--muted-foreground)]">
                      {meta.summaryLine === meta.cleanFullText
                        ? `${meta.roleTag} · ${meta.summaryLine}`
                        : meta.summaryLine}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {activeSpeakerName !== null ? (
        <div
          data-testid="discussion-sidebar-active-speaker"
          className="flex items-center gap-2 pt-1 text-xs text-[var(--muted-foreground)]"
        >
          <span className="debate-spark-dot size-1.5 shrink-0 rounded-full bg-[var(--link)]" />
          <span className="truncate">{t('discussionArena.sidebar.speakerWriting', { name: activeSpeakerName })}</span>
        </div>
      ) : null}
    </section>
  );
}

function SummaryIssueRow({
  issue,
  indexLabel,
  multiparty,
  expanded,
  onToggle,
  onOpenFullTurn,
}: {
  readonly issue: DiscussionIssue;
  readonly indexLabel: string;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly onOpenFullTurn: (turnSeq: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const draft = findLatestResolutionDraft(multiparty?.resolutionDrafts, issue.issueId);
  const subtitle = formatIssueSubtitle(issue, t, multiparty);

  return (
    <div
      data-testid={`discussion-live-issue-${issue.issueId}`}
      className="border-b border-[var(--card-border)] py-3 last:border-b-0"
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="flex w-full cursor-pointer items-start gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)]"
      >
        <span className="mt-0.5 shrink-0 text-xs text-[var(--muted-foreground)] tabular-nums">
          {indexLabel}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm font-medium text-[var(--foreground)]">{issue.title}</span>
            <ChevronDownIcon
              className={`mt-0.5 size-3.5 shrink-0 text-[var(--muted-foreground)] transition-transform ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </div>
          <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">{subtitle}</div>
        </div>
      </button>

      {expanded ? (
        <div className="mt-2 ml-7 space-y-2 text-xs leading-relaxed text-[var(--muted-foreground)]">
          {issue.description.trim().length > 0 ? <p>{issue.description}</p> : null}

          {draft !== null ? (
            <div
              data-testid={`discussion-resolution-draft-${issue.issueId}-rev-${String(draft.revision)}`}
              className="space-y-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-2.5"
            >
              <div className="flex items-center justify-between font-medium text-[var(--foreground)]">
                <span>{t('discussionArena.sidebar.draftHeading')}</span>
                <span className="font-mono text-[var(--link)]">
                  {t('discussionArena.sidebar.draftRevision', { revision: draft.revision })}
                </span>
              </div>
              <p className="text-[var(--foreground)]">{draft.statement}</p>
              {draft.conditions.length > 0 ? (
                <p>{t('discussionArena.sidebar.draftConditions', { conditions: draft.conditions.join(' · ') })}</p>
              ) : null}
            </div>
          ) : null}

          {issue.sourceTurnSeqs.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span>{t('discussionArena.sidebar.linkedTurns')}</span>
              {issue.sourceTurnSeqs.map((seq) => (
                <button
                  key={seq}
                  type="button"
                  onClick={() => {
                    onOpenFullTurn(seq);
                  }}
                  className="cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--link)] tabular-nums hover:bg-[var(--secondary)]"
                >
                  #{String(seq)}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SummaryPendingQuestionsSection({
  questions,
  onOpenFullTurn,
}: {
  readonly questions: readonly DiscussionPendingQuestionCard[];
  readonly onOpenFullTurn: (turnSeq: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section data-testid="discussion-live-questions-section" className="space-y-3">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('discussionArena.sidebar.questionsHeading')}</h3>

      {questions.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('discussionArena.sidebar.questionsEmpty')}</p>
      ) : (
        <div className="space-y-2.5">
          {questions.map((item) => (
            <div
              key={item.id}
              data-testid={`discussion-pending-question-${item.id}`}
              className="space-y-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-4"
            >
              <span className="inline-flex items-center rounded-lg bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--warning)]">
                {item.badgeLabel}
              </span>
              <p className="text-sm font-medium leading-snug text-[var(--foreground)]">
                {item.question}
              </p>
              <div className="space-y-0.5 text-xs text-[var(--muted-foreground)]">
                <div>
                  {`${item.askerLabel} → ${item.responderLabel}`}
                </div>
                {item.reaskCount > 0 ? (
                  <div>{t('discussionArena.sidebar.reaskCount', { count: item.reaskCount })}</div>
                ) : null}
              </div>
              {item.sourceTurnSeq !== null ? (
                <button
                  type="button"
                  data-testid={`discussion-question-open-source-${item.id}`}
                  onClick={() => {
                    if (item.sourceTurnSeq !== null) {
                      onOpenFullTurn(item.sourceTurnSeq);
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[var(--link)] hover:underline"
                >
                  <span>{t('discussionArena.sidebar.viewSource')}</span>
                  <ExternalLinkIcon className="size-3 shrink-0" />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <p className="pt-1 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
        {t('discussionArena.sidebar.questionsFootnote')}
      </p>
    </section>
  );
}

function resolveTriadStepStatus(
  step: DiscussionStepSpec,
  activeStep: DiscussionActiveStep | null,
  isRunning: boolean,
): 'completed' | 'running' | 'pending' {
  if (step.status === 'completed') {
    return 'completed';
  }
  if (
    step.status === 'running' ||
    (isRunning && activeStep !== null && activeStep.stepIndex === step.stepIndex)
  ) {
    return 'running';
  }
  return 'pending';
}

function SummaryTriadStepsSection({
  steps,
  activeStep,
  isRunning,
}: {
  readonly steps: readonly DiscussionStepSpec[];
  readonly activeStep: DiscussionActiveStep | null;
  readonly isRunning: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      data-testid="discussion-live-steps-section"
      className="space-y-3 border-t border-[var(--card-border)] pt-6"
    >
      <h3 className="text-sm font-semibold text-[var(--foreground)]">
        {t('discussionArena.sidebar.stepsHeading')}
      </h3>

      {steps.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          {t('discussionArena.sidebar.stepsEmpty')}
        </p>
      ) : (
        <ol className="space-y-1.5">
          {steps.map((step) => {
            const status = resolveTriadStepStatus(step, activeStep, isRunning);
            const statusLabel =
              status === 'running'
                ? t('discussionArena.sidebar.stepStatusRunning')
                : status === 'completed'
                  ? t('discussionArena.sidebar.stepStatusCompleted')
                  : t('discussionArena.sidebar.stepStatusPending');
            return (
              <li
                key={`triad-step-${String(step.stepIndex)}-${step.role}`}
                data-testid={`discussion-sidebar-step-${String(step.stepIndex)}`}
                data-step-status={status}
                title={step.title}
                className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs ${
                  status === 'running'
                    ? 'bg-[var(--link-soft)] text-[var(--foreground)]'
                    : 'text-[var(--muted-foreground)]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="w-7 shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {t('discussionArena.sidebar.stepRound', { round: step.round })}
                  </span>
                  <span
                    className={`truncate ${
                      status === 'running'
                        ? 'font-semibold text-[var(--link)]'
                        : status === 'completed'
                          ? 'font-medium text-[var(--foreground)]'
                          : 'text-[var(--muted-foreground)]'
                    }`}
                  >
                    {step.shortLabel}
                  </span>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums">
                  {status === 'completed' ? (
                    <CheckIcon className="size-3 text-[var(--success)]" />
                  ) : status === 'running' ? (
                    <span className="debate-spark-dot size-1.5 rounded-full bg-[var(--link)]" />
                  ) : null}
                  <span>{statusLabel}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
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
    const target = nextTabIndex(event.key, LIVE_SIDEBAR_TABS.indexOf(activeTab), LIVE_SIDEBAR_TABS.length);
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

/** Integrated live right column inside `DiscussionArenaView` absorbing `Compaction` and `출처·기록`. */
export function DiscussionArenaLiveSidebar(props: DiscussionArenaLiveSidebarProps): ReactElement {
  const { t } = useTranslation();
  const [expandedIssueIds, setExpandedIssueIds] = useState<ReadonlySet<string>>(() => new Set());
  const idPrefix = useId();
  const sortedIssues = [...(props.multiparty?.issues ?? [])].sort(
    (a, b) => a.priority - b.priority,
  );
  const latestModeratorClock =
    formatClockHHMM(
      [...props.turns].reverse().find((turn) => turn.role === 'moderator')?.createdAtMs ??
        props.turns.at(-1)?.createdAtMs,
    ) || null;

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
          <div className="space-y-7">
            <SummaryRoundTurnsSection
              currentRoundTurns={props.currentRoundTurns}
              readingTurnSeq={props.readingTurnSeq}
              activeSpeakerName={props.activeSpeakerName}
              onOpenFullTurn={props.onOpenFullTurn}
            />

            {sortedIssues.length === 0 && props.pendingQuestions.length === 0 ? (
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
                            toggleIssue(issue.issueId);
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
