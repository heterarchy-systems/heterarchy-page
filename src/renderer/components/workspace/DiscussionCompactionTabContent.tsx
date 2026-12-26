import { useEffect, useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionCompactionItem,
  DiscussionContextPreset,
  DiscussionHarnessContextBudgets,
} from '../../api/types';
import {
  TW_BTN_PRIMARY,
  TW_CARD,
  TW_INPUT,
  TW_SUB_CARD,
} from '../../styles/twTokens';
import { resolveDiscussionBudgetSpec } from '../center/discussionBudgetEstimator';
import { MarkdownContent } from '../common/MarkdownContent';
import { ArrowRightIcon, CheckIcon, ChevronDownIcon, CopyIcon, RefreshIcon } from '../icons/MonolineIcons';
import { budgetBarColorClass, formatKiB } from './discussionPaneHelpers';

function CompactionCopyButton({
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

export interface DiscussionCompactionTabContentProps {
  readonly sessionId: string | null;
  readonly isRunning: boolean;
  readonly turnCount: number;
  readonly resolvedCompactions: readonly DiscussionCompactionItem[];
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
  readonly compactionBusy: boolean;
  readonly onJumpToTurnSeq: (turnSeq: number) => void;
  readonly onCreateCompaction?:
    | ((sessionId: string, focusNote?: string | null) => Promise<void>)
    | undefined;
}

function CompactionBudgetCard({
  latestMetrics,
  contextPreset,
  contextBudgets,
  onJumpToTurnSeq,
}: {
  readonly latestMetrics: DiscussionCompactionItem | null;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
  readonly onJumpToTurnSeq: (turnSeq: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const promptBytes = latestMetrics?.promptBytes ?? 0;
  const fallbackBudgetBytes = resolveDiscussionBudgetSpec(
    contextPreset ?? 'standard',
    contextBudgets ?? null,
  ).promptBytes;
  const effectiveBudgetBytes =
    latestMetrics !== null && latestMetrics.budgetBytes > 0
      ? latestMetrics.budgetBytes
      : fallbackBudgetBytes;
  const bytePercent = Math.min(
    100,
    Math.round((promptBytes / Math.max(1, effectiveBudgetBytes)) * 100),
  );
  const anchoredTurnSeqs = latestMetrics?.anchoredTurnSeqs ?? [];
  const omittedTurnSeqs = latestMetrics?.omittedTurnSeqs ?? [];

  return (
    <section
      aria-label={t('discussionOutcome.compaction.budgetAria')}
      data-testid="discussion-compaction-budget-card"
      className={`${TW_SUB_CARD} space-y-3 p-3.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-[var(--foreground)]">{t('discussionOutcome.compaction.budgetTitle')}</h3>
      </div>

      <div className="space-y-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--muted-foreground)]">{t('discussionOutcome.compaction.byteBudget')}</span>
            <span className="font-mono text-[var(--foreground)] tabular-nums">
              {formatKiB(promptBytes)} / {formatKiB(effectiveBudgetBytes)} ({String(bytePercent)}%)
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
          <span className="font-medium text-[var(--muted-foreground)]">{t('discussionOutcome.compaction.anchoredTurns')}</span>
          {anchoredTurnSeqs.length === 0 ? (
            <span className="text-[var(--muted-foreground)]">{t('discussionOutcome.compaction.none')}</span>
          ) : (
            anchoredTurnSeqs.map((seq) => (
              <button
                key={seq}
                type="button"
                onClick={() => {
                  onJumpToTurnSeq(seq);
                }}
                title={t('discussionOutcome.compaction.jumpToTurn', { seq })}
                className="cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--foreground)] tabular-nums transition-colors duration-150 hover:bg-[var(--secondary)]"
              >
                #{String(seq)}
              </button>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-[var(--muted-foreground)]">{t('discussionOutcome.compaction.omittedStatus')}</span>
          {omittedTurnSeqs.length === 0 ? (
            <span className="font-medium text-[var(--success)]">{t('discussionOutcome.compaction.noOmittedTurns')}</span>
          ) : (
            omittedTurnSeqs.map((seq) => (
              <span
                key={seq}
                className="rounded-lg border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--warning)] tabular-nums"
              >
                {t('discussionOutcome.compaction.omittedTurn', { seq })}
              </span>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

function CompactionItemCard({
  item,
  isCollapsed,
  onToggleCollapsed,
  onJumpToTurnSeq,
}: {
  readonly item: DiscussionCompactionItem;
  readonly isCollapsed: boolean;
  readonly onToggleCollapsed: () => void;
  readonly onJumpToTurnSeq: (turnSeq: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <article
      data-testid={`discussion-compaction-card-${item.compactionId}`}
      className={`${TW_CARD} space-y-2.5 p-3.5`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold tracking-tight text-[var(--foreground)]">
              {t('discussionOutcome.compaction.roundTitle', { round: item.roundIndex })}
            </span>
            <span
              className={
                item.source === 'moderator'
                  ? 'rounded-full border border-[var(--debate-lavender-border)] bg-[var(--debate-lavender-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--debate-lavender-ink)]'
                  : 'rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]'
              }
            >
              {t(item.source === 'moderator' ? 'discussionOutcome.compaction.sourceModerator' : 'discussionOutcome.compaction.sourceAuto')}
            </span>
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {t('discussionOutcome.compaction.roundRange', { round: item.roundIndex, upTo: item.upToTurnSeq })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            data-testid={`discussion-compaction-toggle-${item.compactionId}`}
            aria-expanded={!isCollapsed}
            aria-label={t(isCollapsed ? 'discussionOutcome.compaction.expandRoundAria' : 'discussionOutcome.compaction.collapseRoundAria', { round: item.roundIndex })}
            onClick={onToggleCollapsed}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <ChevronDownIcon
              className={`size-3 shrink-0 transition-transform duration-150 ${
                isCollapsed ? '-rotate-90' : ''
              }`}
            />
            <span>{t(isCollapsed ? 'discussionOutcome.compaction.expand' : 'discussionOutcome.compaction.collapse')}</span>
          </button>

          <CompactionCopyButton
            text={item.summaryMarkdown}
            testId={`discussion-compaction-copy-${item.compactionId}`}
          />

          <button
            type="button"
            data-testid={`discussion-compaction-jump-${item.compactionId}`}
            aria-label={t('discussionOutcome.compaction.jumpToTurn', { seq: item.upToTurnSeq })}
            onClick={() => {
              onJumpToTurnSeq(item.upToTurnSeq);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
          >
            <span>{t('discussionOutcome.compaction.jumpButton')}</span>
            <ArrowRightIcon className="size-3 shrink-0" />
          </button>
        </div>
      </div>

      {!isCollapsed ? (
        <div className="space-y-2 border-t border-[var(--card-border)] pt-2">
          {item.headline.trim().length > 0 ? (
            <p className="text-xs font-medium text-[var(--foreground)]">{item.headline}</p>
          ) : null}
          <div className="text-xs leading-relaxed">
            <MarkdownContent text={item.summaryMarkdown} />
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[var(--muted-foreground)] tabular-nums">
            <span>{t('discussionOutcome.compaction.itemSize', { chars: item.promptChars.toLocaleString(), size: formatKiB(item.promptBytes) })}</span>
            <span>{t('discussionOutcome.compaction.itemAnchors', { count: item.anchoredTurnSeqs.length })}</span>
            {item.omittedTurnSeqs.length > 0 ? (
              <span className="text-[var(--warning)]">
                {t('discussionOutcome.compaction.itemOmitted', { count: item.omittedTurnSeqs.length })}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

/** Round Compaction inspector rendered inside the live Arena sidebar. */
export function DiscussionCompactionTabContent({
  sessionId,
  isRunning,
  turnCount,
  resolvedCompactions,
  contextPreset,
  contextBudgets,
  compactionBusy,
  onJumpToTurnSeq,
  onCreateCompaction,
}: DiscussionCompactionTabContentProps): ReactElement {
  const { t } = useTranslation();
  const [focusNote, setFocusNote] = useState('');
  const [compactionError, setCompactionError] = useState<string | null>(null);
  const [collapsedCompactionIds, setCollapsedCompactionIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const canCreateCompaction =
    sessionId !== null &&
    !isRunning &&
    turnCount > 0 &&
    !compactionBusy &&
    onCreateCompaction !== undefined;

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

  const handleSubmitCompaction = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (
      sessionId === null ||
      onCreateCompaction === undefined ||
      isRunning ||
      turnCount === 0 ||
      compactionBusy
    ) {
      return;
    }
    setCompactionError(null);
    const trimmed = focusNote.trim();
    try {
      await onCreateCompaction(sessionId, trimmed.length > 0 ? trimmed : null);
      setFocusNote('');
    } catch (error: unknown) {
      setCompactionError(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionOutcome.compaction.createFailed'),
      );
    }
  };

  return (
    <div className="space-y-4">
      <CompactionBudgetCard
        latestMetrics={resolvedCompactions.at(-1) ?? null}
        contextPreset={contextPreset}
        contextBudgets={contextBudgets}
        onJumpToTurnSeq={onJumpToTurnSeq}
      />

      <form
        data-testid="discussion-compaction-create-bar"
        onSubmit={(event) => {
          void handleSubmitCompaction(event);
        }}
        className={`${TW_CARD} space-y-2 p-3`}
      >
        <label
          htmlFor="discussion-compaction-focus-input"
          className="block text-xs font-semibold text-[var(--foreground)]"
        >
          {t('discussionOutcome.compaction.createLabel')}
        </label>
        <input
          id="discussion-compaction-focus-input"
          data-testid="discussion-compaction-focus-input"
          type="text"
          value={focusNote}
          onChange={(event) => {
            setFocusNote(event.target.value);
          }}
          disabled={isRunning || compactionBusy}
          placeholder={t('discussionOutcome.compaction.focusPlaceholder')}
          className={TW_INPUT}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--muted-foreground)]">
            {t(isRunning ? 'discussionOutcome.compaction.runningHint' : 'discussionOutcome.compaction.idleHint')}
          </span>
          <button
            type="submit"
            data-testid="discussion-compaction-create-button"
            disabled={!canCreateCompaction}
            className={`${TW_BTN_PRIMARY} shrink-0 cursor-pointer`}
          >
            <RefreshIcon className={`size-3.5 shrink-0 ${compactionBusy ? 'animate-spin' : ''}`} />
            <span>{t(compactionBusy ? 'discussionOutcome.compaction.creating' : 'discussionOutcome.compaction.refreshButton')}</span>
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

      <section aria-label={t('discussionOutcome.compaction.historyAria')} className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[var(--foreground)]">{t('discussionOutcome.compaction.historyTitle')}</h3>
          <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {t('discussionOutcome.compaction.totalCount', { count: resolvedCompactions.length })}
          </span>
        </div>

        {resolvedCompactions.length === 0 ? (
          <div className={`${TW_SUB_CARD} p-3.5 text-xs text-[var(--muted-foreground)]`}>
            {t('discussionOutcome.compaction.empty')}
          </div>
        ) : (
          <div data-testid="discussion-compaction-list" className="space-y-2.5">
            {resolvedCompactions.map((item) => (
              <CompactionItemCard
                key={item.compactionId}
                item={item}
                isCollapsed={collapsedCompactionIds.has(item.compactionId)}
                onToggleCollapsed={() => {
                  toggleCompactionCollapsed(item.compactionId);
                }}
                onJumpToTurnSeq={onJumpToTurnSeq}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
