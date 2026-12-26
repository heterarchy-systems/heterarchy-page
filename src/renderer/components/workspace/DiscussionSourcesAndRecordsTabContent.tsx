import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionAdrReceipt,
  DiscussionCitationCheckItem,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import { TW_BTN_SECONDARY, TW_CARD, TW_SUB_CARD } from '../../styles/twTokens';
import type {
  DiscussionCitationPreviewParams,
  DiscussionSessionSnapshot,
} from '../center/discussionSessionTypes';
import type { DiscussionModelsMap } from '../center/discussionRoundtableSeats';
import {
  chunkVerificationTargets,
  collectUniqueVerificationTargets,
  extractDiscussionSourcesByParticipant,
  type DiscussionCitedSource,
} from '../center/discussionSources';
import type { DiscussionParticipantRole, DiscussionTurn } from '../center/runDiscussion';
import {
  ArchiveBookIcon,
  BanSlashCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  GitBranchForkIcon,
} from '../icons/MonolineIcons';
import {
  discussionRoleDotColorClass,
  formatCitationRangeBadgeLabel,
  discussionSessionStatusLabelKey,
} from './discussionPaneHelpers';

export type { DiscussionCitationPreviewParams };

export interface DiscussionSourcesAndRecordsTabContentProps {
  readonly sessionId: string | null;
  readonly isRunning: boolean;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly turns: readonly DiscussionTurn[];
  readonly models: DiscussionModelsMap;
  readonly allSessions: readonly DiscussionSessionSnapshot[];
  readonly workspacePath?: string | null | undefined;
  readonly onSelectSession?: ((sessionId: string) => void) | undefined;
  readonly onJumpToTurnSeq: (turnSeq: number) => void;
  readonly onRequestAdrDraft?: (() => void) | undefined;
  readonly onVerifyCitations?:
    | ((
        request: VerifyDiscussionCitationsRequest,
        signal?: AbortSignal,
      ) => Promise<VerifyDiscussionCitationsResponse>)
    | undefined;
  readonly onOpenCitationPreview?: ((params: DiscussionCitationPreviewParams) => void) | undefined;
}

function CitationVerificationBadge({
  verified,
  verifiedRelativePath,
  reason,
  canPreviewFile,
  onOpenPreview,
}: {
  readonly verified: boolean;
  readonly verifiedRelativePath: string | null;
  readonly reason: string | null;
  readonly canPreviewFile: boolean;
  readonly onOpenPreview: () => void;
}): ReactElement {
  const { t } = useTranslation();
  if (verified) {
    if (canPreviewFile && verifiedRelativePath !== null) {
      return (
        <button
          type="button"
          data-testid="discussion-pane-citation-verified-badge"
          aria-label={t('discussionOutcome.sources.verifiedPreviewAria')}
          title={t('discussionOutcome.sources.previewTitle', { path: verifiedRelativePath })}
          onClick={onOpenPreview}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg bg-transparent p-0.5 text-[var(--success)] transition-opacity duration-150 hover:opacity-75"
        >
          <CheckIcon className="size-3.5 shrink-0" />
        </button>
      );
    }
    return (
      <span
        role="img"
        data-testid="discussion-pane-citation-verified-badge"
        aria-label={t('discussionOutcome.sources.verified')}
        className="inline-flex shrink-0 items-center justify-center bg-transparent p-0.5 text-[var(--success)]"
      >
        <CheckIcon className="size-3.5 shrink-0" />
      </span>
    );
  }
  return (
    <span
      role="img"
      data-testid="discussion-pane-citation-unverified-badge"
      aria-label={t('discussionOutcome.sources.unverified')}
      title={reason ?? t('discussionOutcome.sources.unverified')}
      className="inline-flex shrink-0 items-center justify-center bg-transparent p-0.5 text-[var(--error)]"
    >
      <BanSlashCircleIcon className="size-3.5 shrink-0" />
    </span>
  );
}

function CitationSourceRow({
  source,
  check,
  onJumpToTurnSeq,
  onOpenCitationPreview,
}: {
  readonly source: DiscussionCitedSource;
  readonly check: DiscussionCitationCheckItem | undefined;
  readonly onJumpToTurnSeq: (turnSeq: number) => void;
  readonly onOpenCitationPreview?: ((params: DiscussionCitationPreviewParams) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const rangeLabel = formatCitationRangeBadgeLabel(
    check?.startLine ?? source.startLine,
    check?.endLine ?? source.endLine,
  );
  const verifiedRelativePath =
    source.kind === 'file' && check?.verified === true ? check.relativePath : null;
  const canPreviewFile = verifiedRelativePath !== null && onOpenCitationPreview !== undefined;

  const openPreview = (): void => {
    if (verifiedRelativePath === null || onOpenCitationPreview === undefined) {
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
    <li className="flex flex-wrap items-center gap-1.5 text-xs">
      {source.turnNumbers.map((num) => (
        <button
          key={num}
          type="button"
          onClick={() => {
            onJumpToTurnSeq(num);
          }}
          title={t('discussionOutcome.compaction.jumpToTurn', { seq: num })}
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
      ) : canPreviewFile ? (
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
        <span title={source.rawTarget} className="min-w-0 truncate font-mono text-[var(--foreground)]">
          {source.label}
        </span>
      )}
      {rangeLabel !== null ? (
        <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {rangeLabel}
        </span>
      ) : null}
      {source.kind === 'file' && check !== undefined ? (
        <CitationVerificationBadge
          verified={check.verified}
          verifiedRelativePath={verifiedRelativePath}
          reason={check.reason}
          canPreviewFile={canPreviewFile}
          onOpenPreview={openPreview}
        />
      ) : null}
    </li>
  );
}

function BranchesSection({
  parentSessionId,
  parentSession,
  forkedFromTurnSeq,
  childBranches,
  onSelectSession,
}: {
  readonly parentSessionId: string | null;
  readonly parentSession: DiscussionSessionSnapshot | null;
  readonly forkedFromTurnSeq: number | null;
  readonly childBranches: readonly DiscussionSessionSnapshot[];
  readonly onSelectSession?: ((sessionId: string) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('discussionOutcome.sources.branchesAria')}
      data-testid="discussion-pane-branches-section"
      className={`${TW_SUB_CARD} space-y-2.5 p-3.5`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <GitBranchForkIcon className="size-3.5 shrink-0 text-[var(--link)]" />
          <h3 className="text-xs font-semibold text-[var(--foreground)]">{t('discussionOutcome.sources.branchesTitle')}</h3>
        </div>
        <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {t('discussionOutcome.issues.itemCount', { count: childBranches.length })}
        </span>
      </div>

      {parentSessionId !== null ? (
        <button
          type="button"
          data-testid="discussion-pane-parent-link"
          onClick={() => {
            onSelectSession?.(parentSessionId);
          }}
          className="w-full cursor-pointer rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-left transition-colors duration-150 hover:bg-[var(--secondary)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--link)]">{t('discussionOutcome.sources.goToParent')}</span>
            {forkedFromTurnSeq !== null ? (
              <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {t('discussionOutcome.sources.forkedFromTurn', { seq: forkedFromTurnSeq })}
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
        <p className="text-xs text-[var(--muted-foreground)]">{t('discussionOutcome.sources.noBranches')}</p>
      ) : (
        <ul className="space-y-1.5">
          {childBranches.map((child) => {
            const displayBranch =
              child.branchLabel !== undefined &&
              child.branchLabel !== null &&
              child.branchLabel.trim().length > 0
                ? t('discussionOutcome.branchLabel', { label: child.branchLabel.trim() })
                : child.title;
            return (
              <li key={child.sessionId}>
                <button
                  type="button"
                  data-testid={`discussion-pane-branch-item-${child.sessionId}`}
                  onClick={() => {
                    onSelectSession?.(child.sessionId);
                  }}
                  className="w-full cursor-pointer rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-left transition-colors duration-150 hover:bg-[var(--secondary)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                      <GitBranchForkIcon className="size-3 shrink-0 text-[var(--link)]" />
                      <span className="truncate">{displayBranch}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                      {child.forkedFromTurnSeq !== undefined && child.forkedFromTurnSeq !== null
                        ? `#${String(child.forkedFromTurnSeq)} · `
                        : ''}
                      {t(discussionSessionStatusLabelKey(child.status))}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function AdrReceiptSection({
  adrReceipt,
  isRunning,
  turnCount,
  onRequestAdrDraft,
}: {
  readonly adrReceipt: DiscussionAdrReceipt | null;
  readonly isRunning: boolean;
  readonly turnCount: number;
  readonly onRequestAdrDraft?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('discussionOutcome.sources.adrTitle')}
      data-testid="discussion-pane-adr-section"
      className={`${TW_SUB_CARD} space-y-2.5 p-3.5`}
    >
      <div className="flex items-center gap-1.5">
        <ArchiveBookIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
        <h3 className="text-xs font-semibold text-[var(--foreground)]">{t('discussionOutcome.sources.adrTitle')}</h3>
      </div>

      {adrReceipt !== null ? (
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success)]/35 bg-[var(--success-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--success)]">
            <CheckIcon className="size-3.5 shrink-0" />
            <span>{t('discussionOutcome.sources.adrArchived')}</span>
          </div>
          <div className="space-y-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-2.5 text-[11px]">
            <p className="break-all font-mono text-[var(--foreground)]">{adrReceipt.path}</p>
            <p className="font-mono text-[var(--muted-foreground)]">{adrReceipt.wikilink}</p>
          </div>
          {onRequestAdrDraft !== undefined ? (
            <button
              type="button"
              disabled={isRunning || turnCount === 0}
              onClick={onRequestAdrDraft}
              className={`${TW_BTN_SECONDARY} cursor-pointer`}
            >
              <ArchiveBookIcon className="size-3.5 shrink-0" />
              <span>{t('discussionOutcome.sources.adrRewrite')}</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-[var(--muted-foreground)]">{t('discussionOutcome.sources.adrEmpty')}</p>
          {onRequestAdrDraft !== undefined ? (
            <button
              type="button"
              data-testid="discussion-pane-adr-draft-button"
              disabled={isRunning || turnCount === 0}
              onClick={onRequestAdrDraft}
              className={`${TW_BTN_SECONDARY} cursor-pointer`}
            >
              <ArchiveBookIcon className="size-3.5 shrink-0" />
              <span>{t('discussionOutcome.sources.adrDraft')}</span>
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}

/** Sources, Branches & ADR inspector rendered inside the live Arena sidebar. */
export function DiscussionSourcesAndRecordsTabContent({
  sessionId,
  isRunning,
  parentSessionId = null,
  forkedFromTurnSeq = null,
  adrReceipt = null,
  turns,
  models,
  allSessions,
  workspacePath,
  onSelectSession,
  onJumpToTurnSeq,
  onRequestAdrDraft,
  onVerifyCitations,
  onOpenCitationPreview,
}: DiscussionSourcesAndRecordsTabContentProps): ReactElement {
  const { t } = useTranslation();
  const [collapsedSourceRoles, setCollapsedSourceRoles] = useState<
    ReadonlySet<DiscussionParticipantRole>
  >(() => new Set());
  const [citationCheckRecord, setCitationCheckRecord] = useState<{
    readonly cacheKey: string;
    readonly items: ReadonlyMap<string, DiscussionCitationCheckItem>;
  } | null>(null);
  const [citationSettledKey, setCitationSettledKey] = useState<string | null>(null);

  const citationSummary = useMemo(
    () => extractDiscussionSourcesByParticipant(turns, models),
    [turns, models],
  );
  const resolvedWorkspacePath = (workspacePath ?? '').trim();
  const verificationTargets = useMemo<readonly string[]>(
    () =>
      isRunning
        ? []
        : collectUniqueVerificationTargets(citationSummary.groups),
    [isRunning, citationSummary.groups],
  );
  const citationCacheKey =
    !isRunning &&
    sessionId !== null &&
    resolvedWorkspacePath.length > 0 &&
    onVerifyCitations !== undefined &&
    verificationTargets.length > 0
      ? `${sessionId}:${String(turns.length)}:${resolvedWorkspacePath}`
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

  const normalizedParentId =
    parentSessionId !== null && parentSessionId.length > 0 ? parentSessionId : null;
  const parentSession = useMemo(
    () =>
      normalizedParentId !== null
        ? (allSessions.find((item) => item.sessionId === normalizedParentId) ?? null)
        : null,
    [allSessions, normalizedParentId],
  );
  const childBranches = useMemo(
    () =>
      sessionId !== null ? allSessions.filter((item) => item.parentSessionId === sessionId) : [],
    [allSessions, sessionId],
  );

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

  return (
    <div className="space-y-4">
      <BranchesSection
        parentSessionId={normalizedParentId}
        parentSession={parentSession}
        forkedFromTurnSeq={forkedFromTurnSeq}
        childBranches={childBranches}
        onSelectSession={onSelectSession}
      />

      <AdrReceiptSection
        adrReceipt={adrReceipt}
        isRunning={isRunning}
        turnCount={turns.length}
        onRequestAdrDraft={onRequestAdrDraft}
      />

      <section
        aria-label={t('discussionOutcome.sources.summaryAria')}
        data-testid="discussion-pane-sources-section"
        className={`${TW_CARD} space-y-3 p-3.5`}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[var(--foreground)]">{t('discussionOutcome.sources.title')}</h3>
          <div className="flex items-center gap-1.5">
            {verifyingCitations ? (
              <span className="text-[11px] text-[var(--muted-foreground)]">{t('discussionOutcome.sources.verifying')}</span>
            ) : null}
            <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {t('discussionOutcome.sources.totalCount', { count: citationSummary.totalSourceCount })}
            </span>
          </div>
        </div>

        {citationSummary.totalSourceCount === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{t('discussionOutcome.sources.empty')}</p>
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
                          className={`size-2 shrink-0 rounded-full ${discussionRoleDotColorClass(group.role)}`}
                        />
                        <span className="font-semibold text-[var(--foreground)]">
                          {t(group.roleLabelKey)}
                        </span>
                        <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                          {t('discussionOutcome.sources.groupCount', { count: group.sources.length })}
                        </span>
                      </div>

                      <button
                        type="button"
                        data-testid={`discussion-pane-source-group-toggle-${group.role}`}
                        aria-expanded={!isGroupCollapsed}
                        aria-label={t(isGroupCollapsed ? 'discussionOutcome.sources.expandGroupAria' : 'discussionOutcome.sources.collapseGroupAria', { role: t(group.roleLabelKey) })}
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
                        <span>{t(isGroupCollapsed ? 'discussionOutcome.compaction.expand' : 'discussionOutcome.compaction.collapse')}</span>
                      </button>
                    </div>

                    {!isGroupCollapsed ? (
                      <ul className="space-y-1 pl-3">
                        {group.sources.map((source) => (
                          <CitationSourceRow
                            key={source.key}
                            source={source}
                            check={citationChecks?.get(source.rawTarget)}
                            onJumpToTurnSeq={onJumpToTurnSeq}
                            onOpenCitationPreview={onOpenCitationPreview}
                          />
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
          </div>
        )}
      </section>
    </div>
  );
}
