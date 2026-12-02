import { memo, useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionCompactionItem,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import { TW_SUB_CARD } from '../../styles/twTokens';
import type { DiscussionSessionSnapshot } from '../center/DiscussionRoom';
import { CloseIcon, DiscussionIcon, GitBranchForkIcon } from '../icons/MonolineIcons';
import { DiscussionCompactionTabContent } from './DiscussionCompactionTabContent';
import { DiscussionIssuesTab, DiscussionRightPaneTabBar } from './DiscussionIssuesTab';
import {
  DiscussionSourcesAndRecordsTabContent,
  type DiscussionCitationPreviewParams,
} from './DiscussionSourcesAndRecordsTabContent';
import {
  discussionSessionStatusLabelKey,
  resolveDiscussionCompactionState,
} from './discussionPaneHelpers';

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
  readonly onOpenCitationPreview?: ((params: DiscussionCitationPreviewParams) => void) | undefined;
}

const MIN_PANE_WIDTH = 360;
const DEFAULT_PANE_WIDTH = 420;
const EXPANDED_PANE_WIDTH = 540;
const MAX_PANE_WIDTH = 720;

function DiscussionRightPaneSessionStrip({
  session,
}: {
  readonly session: DiscussionSessionSnapshot;
}): ReactElement {
  const { t } = useTranslation();
  const hasBranchLabel =
    session.branchLabel !== undefined &&
    session.branchLabel !== null &&
    session.branchLabel.trim().length > 0;
  return (
    <div
      data-testid="discussion-pane-session-strip"
      className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-2.5"
    >
      <div className="flex min-w-0 items-center gap-2">
        <DiscussionIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
        <span className="truncate text-xs font-semibold text-[var(--foreground)]">
          {session.title}
        </span>
        {hasBranchLabel ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
            <GitBranchForkIcon className="size-3 shrink-0 text-[var(--link)]" />
            <span>{t('discussionOutcome.branchLabel', { label: session.branchLabel })}</span>
          </span>
        ) : null}
      </div>
      <span className="shrink-0 rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)] tabular-nums">
        {t(discussionSessionStatusLabelKey(session.status))} · {t('discussionOutcome.rightPane.turnCount', { count: session.turns.length })}
      </span>
    </div>
  );
}

function DiscussionRightPaneActiveBody({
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
}: {
  readonly activeTab: DiscussionRightTabId;
  readonly session: DiscussionSessionSnapshot | null;
  readonly allSessions: readonly DiscussionSessionSnapshot[];
  readonly activeWorkspacePath?: string | null | undefined;
  readonly resolvedCompactions: readonly DiscussionCompactionItem[];
  readonly usingClientFallback: boolean;
  readonly compactionBusy: boolean;
  readonly onSelectSession: (sessionId: string) => void;
  readonly onScrollToTurnSeq: (turnSeq: number) => void;
  readonly onCreateCompaction?: DiscussionRightPaneProps['onCreateCompaction'];
  readonly onRequestAdrDraft?: (() => void) | undefined;
  readonly onVerifyCitations?: DiscussionRightPaneProps['onVerifyCitations'];
  readonly onOpenCitationPreview?: DiscussionRightPaneProps['onOpenCitationPreview'];
}): ReactElement {
  const { t } = useTranslation();
  if (session === null) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className={`${TW_SUB_CARD} w-full space-y-2 p-4 text-center`}>
          <p className="text-xs font-semibold text-[var(--foreground)]">{t('discussionOutcome.rightPane.emptyTitle')}</p>
          <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{t('discussionOutcome.rightPane.emptyBody')}</p>
        </div>
      </div>
    );
  }
  if (activeTab === 'issues') {
    return (
      <DiscussionIssuesTab
        issues={session.issues ?? []}
        phasePlans={session.phasePlans ?? []}
        resolutionDrafts={session.resolutionDrafts ?? []}
        onScrollToTurnSeq={onScrollToTurnSeq}
      />
    );
  }
  return (
    <div key={session.sessionId} className="flex min-h-0 flex-1 flex-col">
      <DiscussionRightPaneSessionStrip session={session} />
      <div className="codex-scroll flex-1 overflow-y-auto p-4">
        {activeTab === 'compaction' ? (
          <DiscussionCompactionTabContent
            sessionId={session.sessionId}
            isRunning={session.status === 'running'}
            turnCount={session.turns.length}
            resolvedCompactions={resolvedCompactions}
            usingClientFallback={usingClientFallback}
            compactionBusy={compactionBusy}
            onJumpToTurnSeq={onScrollToTurnSeq}
            onCreateCompaction={onCreateCompaction}
          />
        ) : (
          <DiscussionSourcesAndRecordsTabContent
            sessionId={session.sessionId}
            isRunning={session.status === 'running'}
            parentSessionId={session.parentSessionId}
            forkedFromTurnSeq={session.forkedFromTurnSeq}
            adrReceipt={session.adrReceipt}
            turns={session.turns}
            models={session.models}
            allSessions={allSessions}
            workspacePath={session.workspacePath ?? activeWorkspacePath}
            onSelectSession={onSelectSession}
            onJumpToTurnSeq={onScrollToTurnSeq}
            onRequestAdrDraft={onRequestAdrDraft}
            onVerifyCitations={onVerifyCitations}
            onOpenCitationPreview={onOpenCitationPreview}
          />
        )}
      </div>
    </div>
  );
}

/** Standalone resizable right sidebar kept for legacy/unit compatibility; delegates to shared tab views. */
function DiscussionRightPaneImpl(props: DiscussionRightPaneProps): ReactElement | null {
  const { t } = useTranslation();
  const [paneWidth, setPaneWidth] = useState<number>(DEFAULT_PANE_WIDTH);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<DiscussionRightTabId>('compaction');
  const [handledTabNonce, setHandledTabNonce] = useState<number | null>(null);

  if (
    props.externalTabRequest !== undefined &&
    props.externalTabRequest !== null &&
    props.externalTabRequest.nonce !== handledTabNonce
  ) {
    setHandledTabNonce(props.externalTabRequest.nonce);
    if (activeTab !== props.externalTabRequest.tab) {
      setActiveTab(props.externalTabRequest.tab);
    }
  }

  useEffect(() => {
    if (!isDragging) {
      return undefined;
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
    () =>
      props.session !== null
        ? resolveDiscussionCompactionState(
            props.session.goal,
            props.session.turns,
            props.session.compactions,
          )
        : { compactions: [], usingClientFallback: false },
    [props.session],
  );

  if (!props.open) {
    return null;
  }

  const isWide = paneWidth >= EXPANDED_PANE_WIDTH - 20;
  const handleResizeMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setIsDragging(true);
  };

  return (
    <aside
      aria-label={t('discussionOutcome.rightPane.aria')}
      data-testid="discussion-right-pane"
      style={{ width: `${String(paneWidth)}px` }}
      className="relative flex min-h-0 max-w-[46vw] shrink-0 flex-col justify-between border-l border-[var(--card-border)] bg-[var(--background)]"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('discussionOutcome.rightPane.resizeAria')}
        title={t('discussionOutcome.rightPane.resizeTitle')}
        onMouseDown={handleResizeMouseDown}
        className="absolute top-0 bottom-0 left-0 z-20 w-1.5 -translate-x-1/2 cursor-col-resize transition-colors duration-150 hover:bg-[var(--link)]/35 active:bg-[var(--link)]/60"
      />

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--card-border)] px-3">
          <DiscussionRightPaneTabBar
            activeTab={activeTab}
            issuesCount={props.session?.issues?.length ?? 0}
            compactionsCount={resolvedCompactions.length}
            onSelectTab={setActiveTab}
          />

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setPaneWidth(isWide ? DEFAULT_PANE_WIDTH : EXPANDED_PANE_WIDTH);
              }}
              aria-label={t(isWide ? 'discussionOutcome.rightPane.restoreAria' : 'discussionOutcome.rightPane.expandAria')}
              title={t(isWide ? 'discussionOutcome.rightPane.restoreTitle' : 'discussionOutcome.rightPane.expandTitle')}
              className="rounded-lg border border-[var(--card-border)] px-2 py-1 text-[11px] text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              {t(isWide ? 'discussionOutcome.rightPane.restore' : 'discussionOutcome.rightPane.expand')}
            </button>

            <button
              type="button"
              onClick={props.onClose}
              aria-label={t('discussionOutcome.rightPane.collapseAria')}
              className="shrink-0 rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <DiscussionRightPaneActiveBody
          activeTab={activeTab}
          session={props.session}
          allSessions={props.allSessions}
          activeWorkspacePath={props.activeWorkspacePath}
          resolvedCompactions={resolvedCompactions}
          usingClientFallback={usingClientFallback}
          compactionBusy={props.compactionBusy ?? false}
          onSelectSession={props.onSelectSession}
          onScrollToTurnSeq={props.onScrollToTurnSeq}
          onCreateCompaction={props.onCreateCompaction}
          onRequestAdrDraft={props.onRequestAdrDraft}
          onVerifyCitations={props.onVerifyCitations}
          onOpenCitationPreview={props.onOpenCitationPreview}
        />
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--card-border)] px-4 py-2 font-mono text-[11px] text-[var(--muted-foreground)]">
        <span className="truncate">{t('discussionOutcome.rightPane.budgetFooter')}</span>
        <span className="truncate tabular-nums">
          {props.session !== null ? props.session.sessionId : t('discussionOutcome.rightPane.noActiveRoom')}
        </span>
      </footer>
    </aside>
  );
}

export const DiscussionRightPane = memo(DiscussionRightPaneImpl);
