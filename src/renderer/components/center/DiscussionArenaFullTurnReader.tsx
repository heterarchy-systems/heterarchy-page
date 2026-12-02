import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNativeEffectTitle } from '../../config/modelCatalog';
import { MarkdownContent } from '../common/MarkdownContent';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  GitBranchForkIcon,
} from '../icons/MonolineIcons';
import { DiscussionTurnCopyButton } from './DiscussionArenaTurnCard';
import { DiscussionSeatEffectEmblem } from './ModelEffectVisuals';
import {
  formatAssistantReasonCodeLabel,
  formatAssistantRunStatusLabel,
  formatEvidenceRelationLabel,
  formatMechanicalEvidenceStatusLabel,
} from './discussionMultipartyConfig';
import {
  formatTurnLatencyLabel,
  resolveModelDisplayName,
  type DiscussionTurnEditorialMeta,
} from './discussionArenaPresentation';
import type { DiscussionTurn } from './runDiscussion';

export interface DiscussionArenaFullTurnReaderProps {
  readonly turn: DiscussionTurn;
  readonly meta: DiscussionTurnEditorialMeta;
  readonly prevTurnSeq: number | null;
  readonly nextTurnSeq: number | null;
  readonly running: boolean;
  readonly onBackToFeed: () => void;
  readonly onNavigateTurn: (turnSeq: number) => void;
  readonly onOpenForkModal?: ((upToTurnSeq: number) => void) | undefined;
}

/** Inline editorial full-turn reader replacing ONLY the left feed column while keeping header + right sidebar live. */
export function DiscussionArenaFullTurnReader({
  turn,
  meta,
  prevTurnSeq,
  nextTurnSeq,
  running,
  onBackToFeed,
  onNavigateTurn,
  onOpenForkModal,
}: DiscussionArenaFullTurnReaderProps): ReactElement {
  const { t } = useTranslation();
  const latencyLabel = formatTurnLatencyLabel(turn.latencyMs);
  const hasReasoning =
    turn.reasoningSummary !== undefined && turn.reasoningSummary.trim().length > 0;
  const hasSupplementary =
    hasReasoning || meta.linkedEvidence.length > 0 || meta.linkedAssistants.length > 0;

  return (
    <article
      aria-label={t('discussionArena.reader.articleAria')}
      data-testid="discussion-full-turn-reader"
      data-turn-seq={String(meta.turnSeq)}
      className="w-full space-y-5 pb-10"
    >
      {/* Reader Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] pb-3">
        <button
          type="button"
          data-testid="discussion-back-to-feed"
          onClick={onBackToFeed}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[var(--link)] transition-colors hover:bg-[var(--link-soft)]"
        >
          <ArrowLeftIcon className="size-3.5 shrink-0" />
          <span>{t('discussionArena.reader.backToFeed')}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--muted-foreground)] tabular-nums">
            {t('discussionArena.reader.roundOriginal', { round: meta.roundIndex })}
          </span>
          <DiscussionTurnCopyButton text={meta.cleanFullText} />
          {!running && onOpenForkModal !== undefined ? (
            <button
              type="button"
              data-testid="discussion-turn-fork-button"
              onClick={() => {
                onOpenForkModal(meta.turnSeq);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              <GitBranchForkIcon className="size-3 shrink-0" />
              <span>{t('discussionArena.reader.forkHere')}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Article Header */}
      <header className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--foreground)]">{meta.speakerName}</span>
            <span className="text-[var(--muted-foreground)]">{meta.roleTag}</span>
            {turn.effect !== undefined ? (
              <DiscussionSeatEffectEmblem
                effect={turn.effect}
                modelId={turn.model}
                className="size-3.5 shrink-0"
              />
            ) : null}
          </div>
          {meta.clockLabel.length > 0 ? (
            <time className="text-xs text-[var(--muted-foreground)] tabular-nums">
              {meta.clockLabel}
            </time>
          ) : null}
        </div>

        <h2
          data-testid="discussion-reader-title"
          className="text-lg font-bold tracking-tight text-[var(--foreground)] sm:text-xl"
        >
          {meta.headline}
        </h2>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)] tabular-nums">
          <span>{t('discussionArena.reader.charCount', { chars: meta.charCount.toLocaleString() })}</span>
          {turn.role !== 'human' ? (
            <span>
              · {resolveModelDisplayName(turn.model)}
              {turn.effect !== undefined ? ` (${formatNativeEffectTitle(turn.effect)})` : ''}
            </span>
          ) : null}
          {latencyLabel !== null ? <span>· {latencyLabel}</span> : null}
        </div>

        {meta.quotedContext !== null ? (
          <blockquote className="border-l-2 border-[var(--border)] pl-3 text-sm leading-relaxed text-[var(--muted-foreground)]">
            {meta.quotedContext}
          </blockquote>
        ) : null}
      </header>

      {/* Rich Full GFM Markdown Body */}
      <div
        data-testid="discussion-reader-body"
        className="max-w-5xl"
      >
        <MarkdownContent text={meta.cleanFullText} size="reading" />
      </div>

      {/* Supplementary Reasoning, Evidence & Assistant Details */}
      {hasSupplementary ? (
        <section className="space-y-3 border-t border-[var(--card-border)] pt-4">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            {t('discussionArena.reader.supplementaryHeading')}
          </h3>

          {hasReasoning ? (
            <div className="rounded-xl bg-[var(--sidebar)] p-4 text-xs leading-relaxed text-[var(--foreground)]">
              <p className="whitespace-pre-wrap">{turn.reasoningSummary}</p>
            </div>
          ) : null}

          {meta.linkedEvidence.length > 0 ? (
            <ul className="space-y-1.5 rounded-xl bg-[var(--sidebar)] p-4 text-xs">
              {meta.linkedEvidence.map((receipt) => (
                <li key={receipt.sourceId} className="flex flex-wrap justify-between gap-2">
                  <span className="font-mono text-[var(--foreground)]">{receipt.locator}</span>
                  <span className="text-[11px] text-[var(--muted-foreground)]">
                    {formatMechanicalEvidenceStatusLabel(receipt.mechanicalStatus)} ·{' '}
                    {formatEvidenceRelationLabel(receipt.modelRelation)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          {meta.linkedAssistants.length > 0 ? (
            <ul className="space-y-1 rounded-xl bg-[var(--sidebar)] p-4 text-xs">
              {meta.linkedAssistants.map((receipt) => {
                const reason = formatAssistantReasonCodeLabel(receipt.reasonCode);
                return (
                  <li key={receipt.receiptId} className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium text-[var(--foreground)]">
                      {t('discussionArena.reader.assistantReceipt', {
                        index: receipt.assistantIndex,
                        model: resolveModelDisplayName(receipt.modelId),
                      })}
                    </span>
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {formatAssistantRunStatusLabel(receipt.status)}
                      {reason !== null ? ` · ${reason}` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}

      {/* Previous / Next Turn Navigation */}
      <footer className="flex items-center justify-between gap-2 border-t border-[var(--card-border)] pt-4">
        {prevTurnSeq !== null ? (
          <button
            type="button"
            data-testid="discussion-reader-prev-turn"
            onClick={() => {
              onNavigateTurn(prevTurnSeq);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
          >
            <ArrowLeftIcon className="size-3.5 shrink-0" />
            <span>{t('discussionArena.reader.prevTurn', { seq: prevTurnSeq })}</span>
          </button>
        ) : (
          <span />
        )}

        {nextTurnSeq !== null ? (
          <button
            type="button"
            data-testid="discussion-reader-next-turn"
            onClick={() => {
              onNavigateTurn(nextTurnSeq);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
          >
            <span>{t('discussionArena.reader.nextTurn', { seq: nextTurnSeq })}</span>
            <ArrowRightIcon className="size-3.5 shrink-0" />
          </button>
        ) : (
          <span />
        )}
      </footer>
    </article>
  );
}
