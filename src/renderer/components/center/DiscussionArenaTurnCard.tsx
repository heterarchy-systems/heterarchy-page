import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNativeEffectTitle } from '../../config/modelCatalog';
import { MarkdownContent } from '../common/MarkdownContent';
import { UiMockupPreviewCard } from '../common/UiMockupPreviewCard';
import {
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  ExternalLinkIcon,
  GitBranchForkIcon,
  SearchIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import { DiscussionSeatEffectEmblem } from './ModelEffectVisuals';
import {
  formatAssistantReasonCodeLabel,
  formatAssistantRunStatusLabel,
  formatEvidenceRelationLabel,
  formatMechanicalEvidenceStatusLabel,
  formatQuestionStatusLabel,
} from './discussionMultipartyConfig';
import {
  resolveModelDisplayName,
  type DiscussionTurnEditorialMeta,
} from './discussionArenaPresentation';
import { getSeatAccentClasses } from './discussionRoundtableSeats';
import type { DiscussionTurn } from './runDiscussion';

export interface DiscussionArenaTurnCardProps {
  readonly turn: DiscussionTurn;
  readonly meta: DiscussionTurnEditorialMeta;
  readonly isFocused: boolean;
  readonly running: boolean;
  readonly onOpenFullTurn: (turnSeq: number) => void;
  readonly onOpenForkModal?: ((upToTurnSeq: number) => void) | undefined;
}

export function DiscussionTurnCopyButton({
  text,
  idleLabel,
  testId = 'discussion-turn-copy-button',
}: {
  readonly text: string;
  readonly idleLabel?: string | undefined;
  readonly testId?: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const resolvedIdleLabel = idleLabel ?? t('discussionArena.turn.copy');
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
      // Ignore unavailable clipboard in restricted test runtimes.
    }
  };

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={copied ? t('discussionArena.turn.copied') : resolvedIdleLabel}
      onClick={handleCopy}
      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors ${
        copied
          ? 'bg-[var(--success-soft)] text-[var(--success)]'
          : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
      }`}
    >
      {copied ? <CheckIcon className="size-3 shrink-0" /> : <CopyIcon className="size-3 shrink-0" />}
      <span>{copied ? t('discussionArena.turn.copied') : resolvedIdleLabel}</span>
    </button>
  );
}

function TurnEvidenceDetailsPanel({
  meta,
}: {
  readonly meta: DiscussionTurnEditorialMeta;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5 rounded-xl bg-[var(--sidebar)] px-3.5 py-3 text-xs">
      {meta.linkedEvidence.map((receipt) => (
        <div
          key={receipt.sourceId}
          className="flex flex-wrap items-center justify-between gap-2 text-[var(--foreground)]"
        >
          <span className="truncate font-mono">{receipt.locator}</span>
          <span className="text-[var(--muted-foreground)]">
            {formatMechanicalEvidenceStatusLabel(receipt.mechanicalStatus)} ·{' '}
            {formatEvidenceRelationLabel(receipt.modelRelation)}
          </span>
        </div>
      ))}
      {meta.linkedAssistants.map((receipt) => {
        const reason = formatAssistantReasonCodeLabel(receipt.reasonCode);
        return (
          <div
            key={receipt.receiptId}
            className="flex flex-wrap items-center justify-between gap-2 text-[var(--muted-foreground)]"
          >
            <span className="font-medium text-[var(--foreground)]">
              {t('discussionArena.turn.assistantReceipt', {
                index: receipt.assistantIndex,
                model: resolveModelDisplayName(receipt.modelId),
              })}
            </span>
            <span>
              {formatAssistantRunStatusLabel(receipt.status)}
              {reason !== null ? ` · ${reason}` : ''}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function TurnReasoningDetailsPanel({
  turn,
}: {
  readonly turn: DiscussionTurn;
}): ReactElement {
  return (
    <div
      data-testid="discussion-turn-reasoning-panel"
      className="space-y-2 rounded-xl bg-[var(--sidebar)] px-3.5 py-3 text-xs text-[var(--muted-foreground)]"
    >
      {turn.reasoningSummary !== undefined && turn.reasoningSummary.trim().length > 0 ? (
        <p className="whitespace-pre-wrap leading-relaxed text-[var(--foreground)]">
          {turn.reasoningSummary}
        </p>
      ) : null}
      {turn.activityLog !== undefined && turn.activityLog.length > 0 ? (
        <ul className="space-y-1">
          {turn.activityLog.map((entry, idx) => (
            <li key={`${entry.label}-${String(idx)}`}>
              <span className="font-medium text-[var(--foreground)]">{entry.label}</span>
              {entry.detail !== null ? <span> · {entry.detail}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function TurnEvidenceAndReasoningStrip({
  turn,
  meta,
}: {
  readonly turn: DiscussionTurn;
  readonly meta: DiscussionTurnEditorialMeta;
}): ReactElement | null {
  const { t } = useTranslation();
  const [reasoningOpen, setReasoningOpen] = useState(false);
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  const hasReasoning =
    (turn.reasoningSummary !== undefined && turn.reasoningSummary.trim().length > 0) ||
    (turn.activityLog !== undefined && turn.activityLog.length > 0);
  const hasEvidenceOrAssistants =
    meta.linkedEvidence.length > 0 || meta.linkedAssistants.length > 0;
  const hasLinkedQuestions = meta.linkedQuestions.length > 0;

  if (!hasReasoning && !hasEvidenceOrAssistants && !hasLinkedQuestions) {
    return null;
  }

  return (
    <div className="space-y-2 pt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {hasEvidenceOrAssistants ? (
          <button
            type="button"
            aria-expanded={evidenceOpen}
            onClick={() => {
              setEvidenceOpen((prev) => !prev);
            }}
            className="-ml-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs text-[var(--link)] transition-colors hover:bg-[var(--link-soft)]"
          >
            <SearchIcon className="size-3 shrink-0" />
            <span>
              {meta.linkedEvidence.length > 0
                ? t('discussionArena.turn.evidenceCount', { count: meta.linkedEvidence.length })
                : t('discussionArena.turn.assistantResearchCount', { count: meta.linkedAssistants.length })}
            </span>
            <ChevronDownIcon
              className={`size-3 shrink-0 transition-transform ${evidenceOpen ? 'rotate-180' : ''}`}
            />
          </button>
        ) : null}

        {hasReasoning ? (
          <button
            type="button"
            data-testid="discussion-turn-reasoning-toggle"
            aria-expanded={reasoningOpen}
            onClick={() => {
              setReasoningOpen((prev) => !prev);
            }}
            className="-ml-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs text-[var(--link)] transition-colors hover:bg-[var(--link-soft)]"
          >
            <span>{t('discussionArena.turn.reasoningToggle')}</span>
            <ChevronDownIcon
              className={`size-3 shrink-0 transition-transform ${reasoningOpen ? 'rotate-180' : ''}`}
            />
          </button>
        ) : null}

        {meta.linkedQuestions.slice(0, 2).map((q, idx) => (
          <span
            key={q.questionId}
            className="inline-flex items-center rounded-lg bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--warning)]"
          >
            <span>
              {t('discussionArena.turn.questionBadge', { index: idx + 1, status: formatQuestionStatusLabel(q.status) })}
            </span>
          </span>
        ))}
      </div>

      {evidenceOpen && hasEvidenceOrAssistants ? <TurnEvidenceDetailsPanel meta={meta} /> : null}
      {reasoningOpen && hasReasoning ? <TurnReasoningDetailsPanel turn={turn} /> : null}
    </div>
  );
}

function resolveTurnTestId(turn: DiscussionTurn): string {
  if (turn.role === 'human') {
    return 'discussion-human-turn';
  }
  if (turn.role === 'moderator') {
    return 'discussion-moderator-drop-card';
  }
  return `discussion-turn-${turn.role}`;
}

/** Calm neutral editorial turn card in the left feed column with concise excerpt + `원문 읽기`. */
export function DiscussionArenaTurnCard({
  turn,
  meta,
  isFocused,
  running,
  onOpenFullTurn,
  onOpenForkModal,
}: DiscussionArenaTurnCardProps): ReactElement {
  const { t } = useTranslation();
  return (
    <li
      data-testid={resolveTurnTestId(turn)}
      data-turn-seq={String(meta.turnSeq)}
      data-focused={isFocused ? 'true' : 'false'}
      className={`py-6 transition-colors first:pt-3 ${
        isFocused ? '-mx-4 rounded-2xl bg-[var(--link-soft)]/40 px-4' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span
            className={`flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
              turn.role !== 'human' && turn.role !== 'moderator'
                ? getSeatAccentClasses(turn.role).avatar
                : 'border-transparent bg-[var(--secondary)] text-[var(--muted-foreground)]'
            }`}
          >
            {turn.role === 'moderator' ? (
              <ShieldIcon className="size-3.5" />
            ) : (
              <span>{meta.monogram}</span>
            )}
          </span>
          <span className="text-sm font-semibold text-[var(--foreground)]">{meta.speakerName}</span>
          <span className="text-xs text-[var(--muted-foreground)]">{meta.roleTag}</span>
          {turn.effect !== undefined ? (
            <DiscussionSeatEffectEmblem
              effect={turn.effect}
              modelId={turn.model}
              className="size-3.5 shrink-0"
            />
          ) : null}
          {turn.role !== 'human' ? (
            <span className="hidden text-[11px] text-[var(--muted-foreground)]/70 sm:inline">
              {resolveModelDisplayName(turn.model)}
              {turn.effect !== undefined ? ` · ${formatNativeEffectTitle(turn.effect)}` : ''}
            </span>
          ) : null}
        </div>

        {meta.clockLabel.length > 0 ? (
          <time className="shrink-0 text-xs text-[var(--muted-foreground)] tabular-nums">
            {meta.clockLabel}
          </time>
        ) : null}
      </div>

      {meta.quotedContext !== null ? (
        <p className="mt-3 border-l-2 border-[var(--border)] pl-3 text-sm text-[var(--muted-foreground)]">
          &ldquo;{meta.quotedContext}&rdquo;
        </p>
      ) : null}

      <div className="mt-3 text-sm leading-7 text-[var(--foreground)]">
        {meta.isTruncated ? (
          <>
            <p className="whitespace-pre-wrap break-words">{meta.excerptText}</p>
            {meta.mockups.length > 0 ? (
              <div className="mt-2.5 space-y-2.5" data-testid="discussion-turn-inline-mockups">
                {meta.mockups.map((mockup) => (
                  <UiMockupPreviewCard
                    key={mockup.id}
                    code={mockup.code}
                    language={mockup.language}
                    title={mockup.title}
                    compactHeight
                  />
                ))}
              </div>
            ) : null}
          </>
        ) : (
          <MarkdownContent text={meta.cleanFullText} size="feed" />
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-[var(--muted-foreground)] tabular-nums">
          {t(meta.isTruncated ? 'discussionArena.turn.excerptCharCount' : 'discussionArena.turn.fullCharCount', {
            chars: meta.charCount.toLocaleString(),
          })}
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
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
              <span>{t('discussionArena.turn.forkHere')}</span>
            </button>
          ) : null}

          <button
            type="button"
            data-testid={`discussion-read-full-turn-${String(meta.turnSeq)}`}
            onClick={() => {
              onOpenFullTurn(meta.turnSeq);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium text-[var(--link)] transition-colors hover:bg-[var(--link-soft)]"
          >
            <span>{t('discussionArena.turn.readFullTurn')}</span>
            <ExternalLinkIcon className="size-3 shrink-0" />
          </button>
        </div>
      </div>

      <TurnEvidenceAndReasoningStrip turn={turn} meta={meta} />
    </li>
  );
}
