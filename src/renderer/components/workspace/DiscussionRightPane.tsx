import {
  memo,
  useEffect,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type SyntheticEvent,
} from 'react';
import type {
  DiscussionCitationCheckItem,
  DiscussionCompactionItem,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_INPUT,
  TW_SUB_CARD,
} from '../../styles/twTokens';
import type { DiscussionSessionSnapshot } from '../center/DiscussionRoom';
import {
  chunkVerificationTargets,
  collectUniqueVerificationTargets,
  extractDiscussionSourcesByParticipant,
} from '../center/discussionSources';
import {
  DISCUSSION_PROMPT_BUDGET_BYTES,
  DISCUSSION_PROMPT_BUDGET_CHARS,
  deriveClientFallbackCompactions,
  type DiscussionParticipantRole,
} from '../center/runDiscussion';
import { MarkdownContent } from '../common/MarkdownContent';
import {
  ArchiveBookIcon,
  ArrowRightIcon,
  BanSlashCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  DiscussionIcon,
  ExternalLinkIcon,
  GitBranchForkIcon,
  RefreshIcon,
} from '../icons/MonolineIcons';

import {
  CompactionCopyButton,
  DiscussionIssuesTab,
  DiscussionRightPaneTabBar,
} from './DiscussionIssuesTab';

export type DiscussionRightTabId = 'issues' | 'compaction' | 'artifacts';

export interface DiscussionRightPaneProps {
  readonly open: boolean;
  readonly session: DiscussionSessionSnapshot | null;
  readonly allSessions: readonly DiscussionSessionSnapshot[];
  readonly activeWorkspacePath?: string | null | undefined;
  readonly compactionBusy?: boolean | undefined;
  readonly externalTabRequest?:
    | { readonly tab: DiscussionRightTabId; readonly nonce: number }
    | null
    | undefined;
  readonly onClose: () => void;
  readonly onSelectSession: (sessionId: string) => void;
  readonly onScrollToTurnSeq: (turnSeq: number) => void;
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
  readonly onOpenCitationPreview?:
    | ((params: {
        readonly targetLabel: string;
        readonly relativePath: string;
        readonly startLine: number | null;
        readonly endLine: number | null;
      }) => void)
    | undefined;
}

const MIN_PANE_WIDTH = 360;
const DEFAULT_PANE_WIDTH = 420;
const EXPANDED_PANE_WIDTH = 540;
const MAX_PANE_WIDTH = 720;

function formatKiB(bytes: number): string {
  const kib = bytes / 1024;
  if (kib >= 100 || Number.isInteger(kib)) {
    return `${String(Math.round(kib))} KiB`;
  }
  return `${kib.toFixed(1)} KiB`;
}

function budgetBarColorClass(percent: number): string {
  if (percent >= 95) {
    return 'bg-[var(--error)]';
  }
  if (percent >= 80) {
    return 'bg-[var(--warning)]';
  }
  return 'bg-[var(--link)]';
}

function sessionStatusLabel(status: DiscussionSessionSnapshot['status']): string {
  switch (status) {
    case 'running':
      return '진행 중';
    case 'completed':
      return '완료';
    case 'partial':
      return '일시 중지';
    case 'unavailable':
      return '오류';
  }
}

function roleDotColorClass(role: DiscussionParticipantRole): string {
  switch (role) {
    case 'a':
      return 'bg-[var(--warning)]';
    case 'b':
      return 'bg-[var(--success)]';
    case 'moderator':
      return 'bg-[var(--link)]';
  }
}

interface DiscussionRightPaneBodyProps {
  readonly activeTab: DiscussionRightTabId;
  readonly session: DiscussionSessionSnapshot;
  readonly allSessions: readonly DiscussionSessionSnapshot[];
  readonly activeWorkspacePath?: string | null | undefined;
  readonly resolvedCompactions: readonly DiscussionCompactionItem[];
  readonly usingClientFallback: boolean;
  readonly compactionBusy: boolean;
  readonly onSelectSession: (sessionId: string) => void;
  readonly onScrollToTurnSeq: (turnSeq: number) => void;
  readonly onCreateCompaction?:
    | ((sessionId: string, focusNote?: string | null) => Promise<void>)
    | undefined;
  readonly onRequestAdrDraft?: (() => void) | undefined;
  readonly onVerifyCitations?: DiscussionRightPaneProps['onVerifyCitations'];
  readonly onOpenCitationPreview?: DiscussionRightPaneProps['onOpenCitationPreview'];
}

function formatRangeBadgeLabel(startLine: number | null, endLine: number | null): string | null {
  if (startLine === null) {
    return null;
  }
  if (endLine !== null && endLine > startLine) {
    return `L${String(startLine)}-${String(endLine)}`;
  }
  return `L${String(startLine)}`;
}

function DiscussionRightPaneBody({
  activeTab,
  session,
  allSessions,
  activeWorkspacePath,
  resolvedCompactions,
  usingClientFallback,
  compactionBusy,
  onSelectSession,
  onScrollToTurnSeq,
  onCreateCompaction,
  onRequestAdrDraft,
  onVerifyCitations,
  onOpenCitationPreview,
}: DiscussionRightPaneBodyProps): ReactElement {
  const [focusNote, setFocusNote] = useState('');
  const [compactionError, setCompactionError] = useState<string | null>(null);
  const [collapsedCompactionIds, setCollapsedCompactionIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [collapsedSourceRoles, setCollapsedSourceRoles] = useState<
    ReadonlySet<DiscussionParticipantRole>
  >(() => new Set());
  const [citationCheckRecord, setCitationCheckRecord] = useState<{
    readonly cacheKey: string;
    readonly items: ReadonlyMap<string, DiscussionCitationCheckItem>;
  } | null>(null);
  const [citationSettledKey, setCitationSettledKey] = useState<string | null>(null);

  const citationSummary = useMemo(
    () => extractDiscussionSourcesByParticipant(session.turns, session.models),
    [session.turns, session.models],
  );

  const resolvedWorkspacePath = (session.workspacePath ?? activeWorkspacePath ?? '').trim();
  const verificationTargets = useMemo(
    () =>
      session.status === 'running'
        ? ([] as readonly string[])
        : collectUniqueVerificationTargets(citationSummary.groups),
    [session.status, citationSummary.groups],
  );
  const citationCacheKey =
    session.status !== 'running' &&
    resolvedWorkspacePath.length > 0 &&
    onVerifyCitations !== undefined &&
    verificationTargets.length > 0
      ? `${session.sessionId}:${String(session.turns.length)}:${resolvedWorkspacePath}`
      : null;

  useEffect(() => {
    if (
      citationCacheKey === null ||
      onVerifyCitations === undefined ||
      citationCheckRecord?.cacheKey === citationCacheKey
    ) {
      return undefined;
    }
    const controller = new AbortController();
    const batches = chunkVerificationTargets(verificationTargets);
    void Promise.all(
      batches.map((batch) =>
        onVerifyCitations(
          { workspacePath: resolvedWorkspacePath, targets: batch },
          controller.signal,
        ),
      ),
    )
      .then((responses) => {
        if (controller.signal.aborted) {
          return;
        }
        const merged = new Map<string, DiscussionCitationCheckItem>();
        for (const response of responses) {
          for (const item of response.items) {
            merged.set(item.rawTarget, item);
          }
        }
        setCitationCheckRecord({ cacheKey: citationCacheKey, items: merged });
        setCitationSettledKey(citationCacheKey);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCitationSettledKey(citationCacheKey);
        }
      });
    return () => {
      controller.abort();
    };
  }, [
    citationCacheKey,
    citationCheckRecord?.cacheKey,
    onVerifyCitations,
    resolvedWorkspacePath,
    verificationTargets,
  ]);

  const citationChecks =
    citationCacheKey !== null && citationCheckRecord?.cacheKey === citationCacheKey
      ? citationCheckRecord.items
      : undefined;
  const verifyingCitations = citationCacheKey !== null && citationSettledKey !== citationCacheKey;

  const childBranches = useMemo(
    () => allSessions.filter((item) => item.parentSessionId === session.sessionId),
    [allSessions, session.sessionId],
  );

  const parentSessionId =
    session.parentSessionId !== undefined &&
    session.parentSessionId !== null &&
    session.parentSessionId.length > 0
      ? session.parentSessionId
      : null;

  const parentSession = useMemo(
    () =>
      parentSessionId !== null
        ? (allSessions.find((item) => item.sessionId === parentSessionId) ?? null)
        : null,
    [allSessions, parentSessionId],
  );

  const latestMetrics = resolvedCompactions.at(-1) ?? null;
  const promptChars = latestMetrics?.promptChars ?? 0;
  const budgetChars = latestMetrics?.budgetChars ?? DISCUSSION_PROMPT_BUDGET_CHARS;
  const promptBytes = latestMetrics?.promptBytes ?? 0;
  const budgetBytes = latestMetrics?.budgetBytes ?? DISCUSSION_PROMPT_BUDGET_BYTES;
  const charPercent = Math.min(100, Math.round((promptChars / Math.max(1, budgetChars)) * 100));
  const bytePercent = Math.min(100, Math.round((promptBytes / Math.max(1, budgetBytes)) * 100));
  const anchoredTurnSeqs = latestMetrics?.anchoredTurnSeqs ?? [];
  const omittedTurnSeqs = latestMetrics?.omittedTurnSeqs ?? [];

  const toggleCompactionCollapsed = (compactionId: string): void => {
    setCollapsedCompactionIds((prev) => {
      const next = new Set(prev);
      if (next.has(compactionId)) {
        next.delete(compactionId);
      } else {
        next.add(compactionId);
      }
      return next;
    });
  };

  const toggleSourceRoleCollapsed = (role: DiscussionParticipantRole): void => {
    setCollapsedSourceRoles((prev) => {
      const next = new Set(prev);
      if (next.has(role)) {
        next.delete(role);
      } else {
        next.add(role);
      }
      return next;
    });
  };

  const canCreateCompaction =
    session.status !== 'running' &&
    session.turns.length > 0 &&
    !compactionBusy &&
    onCreateCompaction !== undefined;

  const handleSubmitCompaction = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!canCreateCompaction) {
      return;
    }
    setCompactionError(null);
    const trimmed = focusNote.trim();
    try {
      await onCreateCompaction(session.sessionId, trimmed.length > 0 ? trimmed : null);
      setFocusNote('');
    } catch (error: unknown) {
      setCompactionError(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : '중재자 Compaction 생성에 실패했어요.',
      );
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Active Discussion Room Context Strip */}
      <div
        data-testid="discussion-pane-session-strip"
        className="px-4 py-2.5 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex items-center justify-between gap-2 shrink-0"
      >
        <div className="min-w-0 flex items-center gap-2">
          <DiscussionIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          <span className="truncate text-xs font-semibold text-[var(--foreground)]">
            {session.title}
          </span>
          {session.branchLabel !== undefined &&
          session.branchLabel !== null &&
          session.branchLabel.trim().length > 0 ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
              <GitBranchForkIcon className="size-3 shrink-0 text-[var(--link)]" />
              <span>Branch {session.branchLabel}</span>
            </span>
          ) : null}
        </div>
        <span className="shrink-0 rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {sessionStatusLabel(session.status)} · {String(session.turns.length)}턴
        </span>
      </div>

      <div className="codex-scroll flex-1 overflow-y-auto p-4 space-y-4">
        {activeTab === 'compaction' ? (
          <>
            {/* Context Budget & Anchor Preservation Card */}
            <section
              aria-label="컨텍스트 예산 및 앵커 보존"
              data-testid="discussion-compaction-budget-card"
              className={`${TW_SUB_CARD} p-3.5 space-y-3`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--foreground)]">
                  컨텍스트 예산 · 앵커 보존
                </h3>
                {usingClientFallback ? (
                  <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                    실시간 추정
                  </span>
                ) : null}
              </div>

              <div className="space-y-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--muted-foreground)]">프롬프트 문자 예산</span>
                    <span className="font-mono text-[var(--foreground)] tabular-nums">
                      {promptChars.toLocaleString()} / {budgetChars.toLocaleString()}자 ({String(charPercent)}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--secondary)]">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${budgetBarColorClass(charPercent)}`}
                      style={{ width: `${String(charPercent)}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--muted-foreground)]">UTF-8 바이트 예산</span>
                    <span className="font-mono text-[var(--foreground)] tabular-nums">
                      {formatKiB(promptBytes)} / {formatKiB(budgetBytes)} ({String(bytePercent)}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--secondary)]">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${budgetBarColorClass(bytePercent)}`}
                      style={{ width: `${String(bytePercent)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-[var(--card-border)] pt-2.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-[var(--muted-foreground)]">
                    앵커 보존 턴:
                  </span>
                  {anchoredTurnSeqs.length === 0 ? (
                    <span className="text-[var(--muted-foreground)]">없음</span>
                  ) : (
                    anchoredTurnSeqs.map((seq) => (
                      <button
                        key={seq}
                        type="button"
                        onClick={() => {
                          onScrollToTurnSeq(seq);
                        }}
                        title={`턴 #${String(seq)} 위치로 이동`}
                        className="cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--foreground)] tabular-nums transition-colors duration-150 hover:bg-[var(--secondary)]"
                      >
                        #{String(seq)}
                      </button>
                    ))
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-[var(--muted-foreground)]">
                    생략 현황:
                  </span>
                  {omittedTurnSeqs.length === 0 ? (
                    <span className="text-[var(--success)] font-medium">
                      생략된 일반 턴 없음
                    </span>
                  ) : (
                    omittedTurnSeqs.map((seq) => (
                      <span
                        key={seq}
                        className="rounded-lg border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--warning)] tabular-nums"
                      >
                        #{String(seq)} 생략됨
                      </span>
                    ))
                  )}
                </div>
              </div>
            </section>

            {/* Moderator Deep Compaction Action Bar */}
            <form
              data-testid="discussion-compaction-create-bar"
              onSubmit={(event) => {
                void handleSubmitCompaction(event);
              }}
              className={`${TW_CARD} p-3 space-y-2`}
            >
              <label
                htmlFor="discussion-compaction-focus-input"
                className="block text-xs font-semibold text-[var(--foreground)]"
              >
                중재자 심층 Compaction 생성
              </label>
              <input
                id="discussion-compaction-focus-input"
                data-testid="discussion-compaction-focus-input"
                type="text"
                value={focusNote}
                onChange={(event) => {
                  setFocusNote(event.target.value);
                }}
                disabled={session.status === 'running' || compactionBusy}
                placeholder="초점 메모 (선택: 예) 핵심 결정 및 미결 쟁점 위주"
                className={TW_INPUT}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--muted-foreground)]">
                  {session.status === 'running'
                    ? '토론 진행 중에는 중재자 압축을 생성할 수 없습니다.'
                    : '합의 결정·기각 대안·검증 전제를 정밀 압축합니다.'}
                </span>
                <button
                  type="submit"
                  data-testid="discussion-compaction-create-button"
                  disabled={!canCreateCompaction}
                  className={`${TW_BTN_PRIMARY} shrink-0 cursor-pointer`}
                >
                  <RefreshIcon
                    className={`size-3.5 shrink-0 ${compactionBusy ? 'animate-spin' : ''}`}
                  />
                  <span>{compactionBusy ? '압축 생성 중...' : '중재자 Compaction 갱신'}</span>
                </button>
              </div>
              {compactionError !== null ? (
                <p
                  role="alert"
                  data-testid="discussion-compaction-error"
                  className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-2.5 py-1.5 text-xs text-[var(--error)]"
                >
                  {compactionError}
                </p>
              ) : null}
            </form>

            {/* Round-by-Round Compaction Card List */}
            <section aria-label="라운드별 Compaction 내역" className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--foreground)]">
                  라운드별 Compaction
                </h3>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  총 {String(resolvedCompactions.length)}개
                </span>
              </div>

              {resolvedCompactions.length === 0 ? (
                <div className={`${TW_SUB_CARD} p-3.5 text-xs text-[var(--muted-foreground)]`}>
                  아직 기록된 발언이 없습니다. 첫 발언이 완료되면 라운드별 Compaction 요약이 표시됩니다.
                </div>
              ) : (
                <div data-testid="discussion-compaction-list" className="space-y-2.5">
                  {resolvedCompactions.map((item) => {
                    const isCollapsed = collapsedCompactionIds.has(item.compactionId);
                    return (
                      <article
                        key={item.compactionId}
                        data-testid={`discussion-compaction-card-${item.compactionId}`}
                        className={`${TW_CARD} p-3.5 space-y-2.5`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold tracking-tight text-[var(--foreground)]">
                                Round {String(item.roundIndex)} Compact
                              </span>
                              <span
                                className={
                                  item.source === 'moderator'
                                    ? 'rounded-full border border-[var(--debate-lavender-border)] bg-[var(--debate-lavender-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--debate-lavender-ink)]'
                                    : 'rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]'
                                }
                              >
                                {item.source === 'moderator' ? '중재자 정밀 압축' : '자동 요약'}
                              </span>
                            </div>
                            <p className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                              라운드 {String(item.roundIndex)} · 턴 #1~#{String(item.upToTurnSeq)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              data-testid={`discussion-compaction-toggle-${item.compactionId}`}
                              aria-expanded={!isCollapsed}
                              aria-label={`Round ${String(item.roundIndex)} Compact ${isCollapsed ? '펼치기' : '접기'}`}
                              onClick={() => {
                                toggleCompactionCollapsed(item.compactionId);
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                            >
                              <ChevronDownIcon
                                className={`size-3 shrink-0 transition-transform duration-150 ${
                                  isCollapsed ? '-rotate-90' : ''
                                }`}
                              />
                              <span>{isCollapsed ? '펼치기' : '접기'}</span>
                            </button>

                            <CompactionCopyButton
                              text={item.summaryMarkdown}
                              testId={`discussion-compaction-copy-${item.compactionId}`}
                            />

                            <button
                              type="button"
                              data-testid={`discussion-compaction-jump-${item.compactionId}`}
                              aria-label={`턴 #${String(item.upToTurnSeq)} 위치로 이동`}
                              onClick={() => {
                                onScrollToTurnSeq(item.upToTurnSeq);
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
                            >
                              <span>해당 턴으로 이동</span>
                              <ArrowRightIcon className="size-3 shrink-0" />
                            </button>
                          </div>
                        </div>

                        {!isCollapsed ? (
                          <div className="space-y-2 border-t border-[var(--card-border)] pt-2">
                            {item.headline.trim().length > 0 ? (
                              <p className="text-xs font-medium text-[var(--foreground)]">
                                {item.headline}
                              </p>
                            ) : null}
                            <div className="text-xs leading-relaxed">
                              <MarkdownContent text={item.summaryMarkdown} />
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                              <span>
                                {item.promptChars.toLocaleString()}자 · {formatKiB(item.promptBytes)}
                              </span>
                              <span>· 앵커 {String(item.anchoredTurnSeqs.length)}개</span>
                              {item.omittedTurnSeqs.length > 0 ? (
                                <span className="text-[var(--warning)]">
                                  · 생략 {String(item.omittedTurnSeqs.length)}개
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            {/* Branch Lineage & Child Branches */}
            <section
              aria-label="파생 분기 목록"
              data-testid="discussion-pane-branches-section"
              className={`${TW_SUB_CARD} p-3.5 space-y-2.5`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <GitBranchForkIcon className="size-3.5 shrink-0 text-[var(--link)]" />
                  <h3 className="text-xs font-semibold text-[var(--foreground)]">
                    파생 분기 (Branch)
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {String(childBranches.length)}건
                </span>
              </div>

              {parentSessionId !== null ? (
                <button
                  type="button"
                  data-testid="discussion-pane-parent-link"
                  onClick={() => {
                    onSelectSession(parentSessionId);
                  }}
                  className="w-full cursor-pointer rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-left transition-colors duration-150 hover:bg-[var(--secondary)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--link)]">
                      본 토론방으로 이동
                    </span>
                    {session.forkedFromTurnSeq !== undefined &&
                    session.forkedFromTurnSeq !== null ? (
                      <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                        턴 #{String(session.forkedFromTurnSeq)} 분기
                      </span>
                    ) : null}
                  </div>
                  {parentSession !== null ? (
                    <p className="mt-0.5 truncate text-[11px] text-[var(--muted-foreground)]">
                      {parentSession.title}
                    </p>
                  ) : null}
                </button>
              ) : null}

              {childBranches.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  아직 이 토론방에서 파생된 분기(Branch)가 없습니다.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {childBranches.map((child) => {
                    const displayBranch =
                      child.branchLabel !== undefined &&
                      child.branchLabel !== null &&
                      child.branchLabel.trim().length > 0
                        ? `Branch ${child.branchLabel.trim()}`
                        : child.title;
                    return (
                      <li key={child.sessionId}>
                        <button
                          type="button"
                          data-testid={`discussion-pane-branch-item-${child.sessionId}`}
                          onClick={() => {
                            onSelectSession(child.sessionId);
                          }}
                          className="w-full cursor-pointer rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-left transition-colors duration-150 hover:bg-[var(--secondary)]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                              <GitBranchForkIcon className="size-3 shrink-0 text-[var(--link)]" />
                              <span className="truncate">{displayBranch}</span>
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                              {child.forkedFromTurnSeq !== undefined &&
                              child.forkedFromTurnSeq !== null
                                ? `#${String(child.forkedFromTurnSeq)} · `
                                : ''}
                              {sessionStatusLabel(child.status)}
                            </span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Alexandria ADR Receipt Status */}
            <section
              aria-label="Alexandria ADR 상태"
              data-testid="discussion-pane-adr-section"
              className={`${TW_SUB_CARD} p-3.5 space-y-2.5`}
            >
              <div className="flex items-center gap-1.5">
                <ArchiveBookIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
                <h3 className="text-xs font-semibold text-[var(--foreground)]">
                  Alexandria ADR 상태
                </h3>
              </div>

              {session.adrReceipt !== undefined && session.adrReceipt !== null ? (
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success)]/35 bg-[var(--success-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--success)]">
                    <CheckIcon className="size-3.5 shrink-0" />
                    <span>Alexandria 보관됨</span>
                  </div>
                  <div className="space-y-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-2.5 text-[11px]">
                    <p className="font-mono text-[var(--foreground)] break-all">
                      {session.adrReceipt.path}
                    </p>
                    <p className="font-mono text-[var(--muted-foreground)]">
                      {session.adrReceipt.wikilink}
                    </p>
                  </div>
                  {onRequestAdrDraft !== undefined ? (
                    <button
                      type="button"
                      disabled={session.status === 'running' || session.turns.length === 0}
                      onClick={onRequestAdrDraft}
                      className={`${TW_BTN_SECONDARY} cursor-pointer`}
                    >
                      <ArchiveBookIcon className="size-3.5 shrink-0" />
                      <span>Alexandria ADR 다시 작성</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-[var(--muted-foreground)]">
                    아직 Alexandria Vault에 보관된 ADR이 없습니다.
                  </p>
                  {onRequestAdrDraft !== undefined ? (
                    <button
                      type="button"
                      data-testid="discussion-pane-adr-draft-button"
                      disabled={session.status === 'running' || session.turns.length === 0}
                      onClick={onRequestAdrDraft}
                      className={`${TW_BTN_SECONDARY} cursor-pointer`}
                    >
                      <ArchiveBookIcon className="size-3.5 shrink-0" />
                      <span>Alexandria ADR 초안 작성</span>
                    </button>
                  ) : null}
                </div>
              )}
            </section>

            {/* Per-Participant Cited Sources Summary */}
            <section
              aria-label="참가자별 인용 출처 요약"
              data-testid="discussion-pane-sources-section"
              className={`${TW_CARD} p-3.5 space-y-3`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--foreground)]">
                  참가자별 인용 출처
                </h3>
                <div className="flex items-center gap-1.5">
                  {verifyingCitations ? (
                    <span className="text-[11px] text-[var(--muted-foreground)]">확인 중...</span>
                  ) : null}
                  <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    총 {String(citationSummary.totalSourceCount)}건
                  </span>
                </div>
              </div>

              {citationSummary.totalSourceCount === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  아직 추출된 파일 또는 웹 인용 출처가 없습니다.
                </p>
              ) : (
                <div className="space-y-3">
                  {citationSummary.groups
                    .filter((group) => group.sources.length > 0)
                    .map((group) => {
                      const isGroupCollapsed = collapsedSourceRoles.has(group.role);
                      return (
                        <div
                          key={group.role}
                          data-testid={`discussion-pane-source-group-${group.role}`}
                          className="space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`size-2 shrink-0 rounded-full ${roleDotColorClass(group.role)}`}
                              />
                              <span className="font-semibold text-[var(--foreground)]">
                                {group.roleLabel}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                                · {String(group.sources.length)}건
                              </span>
                            </div>

                            <button
                              type="button"
                              data-testid={`discussion-pane-source-group-toggle-${group.role}`}
                              aria-expanded={!isGroupCollapsed}
                              aria-label={`${group.roleLabel} 인용 출처 ${isGroupCollapsed ? '펼치기' : '접기'}`}
                              onClick={() => {
                                toggleSourceRoleCollapsed(group.role);
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                            >
                              <ChevronDownIcon
                                className={`size-3 shrink-0 transition-transform duration-150 ${
                                  isGroupCollapsed ? '-rotate-90' : ''
                                }`}
                              />
                              <span>{isGroupCollapsed ? '펼치기' : '접기'}</span>
                            </button>
                          </div>

                          {!isGroupCollapsed ? (
                            <ul className="space-y-1 pl-3">
                              {group.sources.map((source) => {
                                const check = citationChecks?.get(source.rawTarget);
                                const rangeLabel = formatRangeBadgeLabel(
                                  check?.startLine ?? source.startLine,
                                  check?.endLine ?? source.endLine,
                                );
                                const verifiedRelativePath =
                                  source.kind === 'file' && check?.verified === true
                                    ? check.relativePath
                                    : null;
                                const canPreviewFile =
                                  verifiedRelativePath !== null &&
                                  onOpenCitationPreview !== undefined;
                                const openPreview = (): void => {
                                  if (
                                    verifiedRelativePath === null ||
                                    onOpenCitationPreview === undefined
                                  ) {
                                    return;
                                  }
                                  onOpenCitationPreview({
                                    targetLabel: source.label,
                                    relativePath: verifiedRelativePath,
                                    startLine: check?.startLine ?? source.startLine,
                                    endLine: check?.endLine ?? source.endLine,
                                  });
                                };

                                return (
                                  <li
                                    key={source.key}
                                    className="flex flex-wrap items-center gap-1.5 text-xs"
                                  >
                                    {source.turnNumbers.map((num) => (
                                      <button
                                        key={num}
                                        type="button"
                                        onClick={() => {
                                          onScrollToTurnSeq(num);
                                        }}
                                        title={`턴 #${String(num)} 위치로 이동`}
                                        className="cursor-pointer rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums hover:text-[var(--foreground)]"
                                      >
                                        #{String(num)}
                                      </button>
                                    ))}
                                    {source.kind === 'web' && source.externalHref !== null ? (
                                      <a
                                        href={source.externalHref}
                                        target="_blank"
                                        rel="noreferrer noopener"
                                        title={source.externalHref}
                                        className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-[var(--link)] underline decoration-[var(--link)]/40 underline-offset-2"
                                      >
                                        <span className="truncate">{source.label}</span>
                                        <ExternalLinkIcon className="size-3 shrink-0 opacity-75" />
                                      </a>
                                    ) : verifiedRelativePath !== null && canPreviewFile ? (
                                      <button
                                        type="button"
                                        data-testid="discussion-pane-citation-preview-button"
                                        title={verifiedRelativePath}
                                        onClick={openPreview}
                                        className="min-w-0 cursor-pointer truncate font-mono font-medium text-[var(--link)] underline decoration-[var(--link)]/40 underline-offset-2 hover:decoration-[var(--link)]"
                                      >
                                        {source.label}
                                      </button>
                                    ) : (
                                      <span
                                        title={source.rawTarget}
                                        className="min-w-0 truncate font-mono text-[var(--foreground)]"
                                      >
                                        {source.label}
                                      </span>
                                    )}
                                    {rangeLabel !== null ? (
                                      <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                                        {rangeLabel}
                                      </span>
                                    ) : null}
                                    {source.kind === 'file' && check !== undefined ? (
                                      check.verified ? (
                                        verifiedRelativePath !== null && canPreviewFile ? (
                                          <button
                                            type="button"
                                            data-testid="discussion-pane-citation-verified-badge"
                                            aria-label="실재 확인됨 · 코드 미리보기"
                                            title={`${verifiedRelativePath} 코드 미리보기`}
                                            onClick={openPreview}
                                            className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg bg-transparent p-0.5 text-[var(--success)] transition-opacity duration-150 hover:opacity-75"
                                          >
                                            <CheckIcon className="size-3.5 shrink-0" />
                                          </button>
                                        ) : (
                                          <span
                                            role="img"
                                            data-testid="discussion-pane-citation-verified-badge"
                                            aria-label="실재 확인됨"
                                            className="inline-flex shrink-0 items-center justify-center bg-transparent p-0.5 text-[var(--success)]"
                                          >
                                            <CheckIcon className="size-3.5 shrink-0" />
                                          </span>
                                        )
                                      ) : (
                                        <span
                                          role="img"
                                          data-testid="discussion-pane-citation-unverified-badge"
                                          aria-label="경로 미확인"
                                          title={check.reason ?? '경로 미확인'}
                                          className="inline-flex shrink-0 items-center justify-center bg-transparent p-0.5 text-[var(--error)]"
                                        >
                                          <BanSlashCircleIcon className="size-3.5 shrink-0" />
                                        </span>
                                      )
                                    ) : null}
                                  </li>
                                );
                              })}
                            </ul>
                          ) : null}
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function resolvePaneCompactionState(session: DiscussionSessionSnapshot | null): {
  readonly compactions: readonly DiscussionCompactionItem[];
  readonly usingClientFallback: boolean;
} {
  if (session === null) {
    return { compactions: [], usingClientFallback: false };
  }
  if (session.compactions !== undefined && session.compactions.length > 0) {
    return { compactions: session.compactions, usingClientFallback: false };
  }
  const fallback = deriveClientFallbackCompactions(session.goal, session.turns);
  return { compactions: fallback, usingClientFallback: fallback.length > 0 };
}

/** Resizable discussion-dedicated right sidebar for round compactions, branches, ADR receipt, and sources. */
function DiscussionRightPaneImpl({
  open,
  session,
  allSessions,
  activeWorkspacePath,
  compactionBusy = false,
  externalTabRequest = null,
  onClose,
  onSelectSession,
  onScrollToTurnSeq,
  onCreateCompaction,
  onRequestAdrDraft,
  onVerifyCitations,
  onOpenCitationPreview,
}: DiscussionRightPaneProps): ReactElement | null {
  const [paneWidth, setPaneWidth] = useState<number>(DEFAULT_PANE_WIDTH);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<DiscussionRightTabId>('compaction');
  const [handledTabNonce, setHandledTabNonce] = useState<number | null>(null);

  if (externalTabRequest !== null && externalTabRequest.nonce !== handledTabNonce) {
    setHandledTabNonce(externalTabRequest.nonce);
    if (activeTab !== externalTabRequest.tab) {
      setActiveTab(externalTabRequest.tab);
    }
  }

  useEffect(() => {
    if (!isDragging) {
      return;
    }
    const handleMouseMove = (event: MouseEvent): void => {
      const nextWidth = Math.min(
        MAX_PANE_WIDTH,
        Math.max(MIN_PANE_WIDTH, window.innerWidth - event.clientX),
      );
      setPaneWidth(nextWidth);
    };
    const handleMouseUp = (): void => {
      setIsDragging(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  const { compactions: resolvedCompactions, usingClientFallback } = useMemo(
    () => resolvePaneCompactionState(session),
    [session],
  );

  if (!open) {
    return null;
  }

  const isWide = paneWidth >= EXPANDED_PANE_WIDTH - 20;

  const handleResizeMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setIsDragging(true);
  };

  return (
    <aside
      aria-label="Discussion compaction inspector"
      data-testid="discussion-right-pane"
      style={{ width: `${String(paneWidth)}px` }}
      className="relative shrink-0 bg-[var(--background)] border-l border-[var(--card-border)] flex flex-col justify-between min-h-0 max-w-[46vw]"
    >
      {/* Left-edge interactive drag handle for horizontal resize */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize discussion compaction pane"
        title="좌우로 드래그하여 패널 폭 조절"
        onMouseDown={handleResizeMouseDown}
        className="absolute left-0 top-0 bottom-0 w-1.5 -translate-x-1/2 z-20 cursor-col-resize hover:bg-[var(--link)]/35 active:bg-[var(--link)]/60 transition-colors duration-150"
      />

      <div className="flex-1 flex flex-col min-h-0">
        <div className="h-11 px-3 border-b border-[var(--card-border)] flex items-center justify-between gap-2 shrink-0">
          <DiscussionRightPaneTabBar
            activeTab={activeTab}
            issuesCount={session?.issues?.length ?? 0}
            compactionsCount={resolvedCompactions.length}
            onSelectTab={setActiveTab}
          />

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPaneWidth(isWide ? DEFAULT_PANE_WIDTH : EXPANDED_PANE_WIDTH);
              }}
              aria-label={isWide ? 'Restore compaction pane width' : 'Expand compaction pane width'}
              title={isWide ? '기본 폭으로 줄이기' : '좌우로 넓게 확장'}
              className="px-2 py-1 rounded-lg border border-[var(--card-border)] hover:bg-[var(--secondary)] font-mono text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150"
            >
              {isWide ? '기본 폭' : '넓게 확장'}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Collapse discussion compaction pane"
              className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] shrink-0"
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {session === null ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className={`${TW_SUB_CARD} w-full p-4 space-y-2 text-center`}>
              <p className="text-xs font-semibold text-[var(--foreground)]">
                선택된 토론방이 없습니다
              </p>
              <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                토론을 시작하거나 좌측 목록에서 토론방을 선택하면 라운드별 Compaction, 분기 브런치, ADR 상태 및 인용 출처를 확인할 수 있습니다.
              </p>
            </div>
          </div>
        ) : activeTab === 'issues' ? (
          <DiscussionIssuesTab
            issues={session.issues ?? []}
            phasePlans={session.phasePlans ?? []}
            resolutionDrafts={session.resolutionDrafts ?? []}
            onScrollToTurnSeq={onScrollToTurnSeq}
          />
        ) : (
          <DiscussionRightPaneBody
            key={session.sessionId}
            activeTab={activeTab}
            session={session}
            allSessions={allSessions}
            activeWorkspacePath={activeWorkspacePath}
            resolvedCompactions={resolvedCompactions}
            usingClientFallback={usingClientFallback}
            compactionBusy={compactionBusy}
            onSelectSession={onSelectSession}
            onScrollToTurnSeq={onScrollToTurnSeq}
            onCreateCompaction={onCreateCompaction}
            onRequestAdrDraft={onRequestAdrDraft}
            onVerifyCitations={onVerifyCitations}
            onOpenCitationPreview={onOpenCitationPreview}
          />
        )}
      </div>

      <footer className="px-4 py-2 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)] font-mono shrink-0">
        <span className="truncate">Budget 160,000 chars · 200 KiB</span>
        <span className="tabular-nums truncate">
          {session !== null ? session.sessionId : 'No active room'}
        </span>
      </footer>
    </aside>
  );
}

export const DiscussionRightPane = memo(DiscussionRightPaneImpl);
