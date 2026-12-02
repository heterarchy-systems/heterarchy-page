import { useEffect, useId, useState, type KeyboardEvent, type ReactElement } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { DiscussionAdrDraftResponse, DiscussionAdrReceipt } from '../../api/types';
import { formatNativeEffectTitle } from '../../config/modelCatalog';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import { MarkdownContent } from '../common/MarkdownContent';
import {
  AlertIcon,
  ArchiveBookIcon,
  AutoSparkIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  EditPencilIcon,
  RefreshIcon,
  ScheduledIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import { unwrapAdrDraftFields } from './synthesisMarkdownUtils';

export interface AdrDraftEditsSnapshot {
  readonly approvalToken: string;
  readonly title: string;
  readonly path: string;
  readonly tags: readonly string[];
  readonly markdownBody: string;
  readonly viewMode: 'edit' | 'preview';
}

export interface DiscussionLongTermMemoryFlowProps {
  readonly moderatorModelName: string;
  readonly moderatorEffect: string;
  readonly adrDraftBusy: boolean;
  readonly adrCommitBusy: boolean;
  readonly adrDraft: DiscussionAdrDraftResponse | null;
  readonly adrReceipt: DiscussionAdrReceipt | null;
  readonly adrError: string | null;
  readonly canRun: boolean;
  readonly persistedEdits?: AdrDraftEditsSnapshot | null | undefined;
  readonly onPersistedEditsChange?: ((edits: AdrDraftEditsSnapshot) => void) | undefined;
  readonly onRequestDraft: () => void;
  readonly onCancelDraft: () => void;
  readonly onApproveCommit: (input: {
    readonly title: string;
    readonly path: string;
    readonly tags: readonly string[];
    readonly markdownBody: string;
  }) => Promise<void>;
}

const SYNTHESIS_PHASES = [
  { titleKey: 'discussionOutcome.memory.phaseExtractTitle', subtitleKey: 'discussionOutcome.memory.phaseExtractSubtitle' },
  { titleKey: 'discussionOutcome.memory.phaseRefineTitle', subtitleKey: 'discussionOutcome.memory.phaseRefineSubtitle' },
  { titleKey: 'discussionOutcome.memory.phaseWeaveTitle', subtitleKey: 'discussionOutcome.memory.phaseWeaveSubtitle' },
] as const;

function formatClockMmSs(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function parseTagTokens(raw: string): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/^#+/, '');
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

function mergeUniqueTags(
  baseTags: readonly string[],
  extraTags: readonly string[],
): readonly string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const tag of [...baseTags, ...extraTags]) {
    const trimmed = tag.trim().replace(/^#+/, '');
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      merged.push(trimmed);
    }
  }
  return merged;
}

function AdrDraftingStage({
  moderatorModelName,
  moderatorEffect,
  onCancelDraft,
}: {
  readonly moderatorModelName: string;
  readonly moderatorEffect: string;
  readonly onCancelDraft: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;
  const [startedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const elapsedMs = Math.max(0, nowMs - startedAtMs);
  const elapsedClock = formatClockMmSs(elapsedMs);
  const activePhaseIndex = Math.min(
    SYNTHESIS_PHASES.length - 1,
    Math.floor(elapsedMs / 3000),
  );
  const activePhase = SYNTHESIS_PHASES[activePhaseIndex] ?? SYNTHESIS_PHASES[0];
  const effectTitle = formatNativeEffectTitle(moderatorEffect);

  return (
    <div data-testid="discussion-adr-drafting-stage" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="relative inline-flex size-2.5 shrink-0 items-center justify-center">
            {!reduceMotion ? (
              <motion.span
                aria-hidden="true"
                animate={{ scale: [1, 1.85, 1], opacity: [0.55, 0, 0.55] }}
                transition={{ duration: 1.8, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
                className="absolute inset-0 rounded-full bg-[var(--debate-lavender-accent)]"
              />
            ) : null}
            <span className="relative size-2 rounded-full bg-[var(--debate-lavender-accent)]" />
          </span>

          <span className="inline-flex items-center gap-1.5 text-sm font-semibold tracking-tight text-[var(--foreground)]">
            <ArchiveBookIcon className="size-4 shrink-0 text-[var(--foreground)]" />
            <span>{t('discussionOutcome.memory.draftingTitle')}</span>
          </span>

          <span className="font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
            {moderatorModelName} · {effectTitle}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span
            data-testid="discussion-adr-drafting-timer"
            className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--foreground)] tabular-nums"
          >
            <ScheduledIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
            <span>{elapsedClock}</span>
          </span>

          <button
            type="button"
            data-testid="discussion-cancel-adr-draft-btn"
            aria-label={t('discussionOutcome.memory.cancelDraftAria')}
            onClick={onCancelDraft}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <CloseIcon className="size-3.5 shrink-0" />
            <span>{t('common.cancel')}</span>
          </button>
        </div>
      </div>

      {/* 3-Phase Memory Synthesis Rail */}
      <div
        role="list"
        aria-label={t('discussionOutcome.memory.phasesAria')}
        className="flex flex-wrap items-center gap-y-2.5 border-y border-[var(--border)]/60 py-3"
      >
        {SYNTHESIS_PHASES.map((phase, idx) => {
          const isDone = idx < activePhaseIndex;
          const isActive = idx === activePhaseIndex;
          return (
            <div
              key={phase.titleKey}
              className={`flex min-w-0 items-center ${
                idx < SYNTHESIS_PHASES.length - 1 ? 'flex-1' : ''
              }`}
            >
              <div
                role="listitem"
                data-testid={`adr-synthesis-phase-${String(idx + 1)}`}
                data-state={isActive ? 'active' : isDone ? 'done' : 'pending'}
                className="flex shrink-0 items-center gap-2 text-xs"
              >
                <span className="relative flex size-5 shrink-0 items-center justify-center">
                  {isActive && !reduceMotion ? (
                    <motion.span
                      aria-hidden="true"
                      animate={{ scale: [1, 1.55, 1], opacity: [0.55, 0, 0.55] }}
                      transition={{
                        duration: 1.7,
                        repeat: Number.POSITIVE_INFINITY,
                        ease: 'easeInOut',
                      }}
                      className="absolute inset-0 rounded-full border border-[var(--debate-lavender-accent)]"
                    />
                  ) : null}
                  {isDone ? (
                    <CheckIcon className="size-3.5 text-[var(--debate-sage-accent)]" />
                  ) : (
                    <span
                      className={`size-2 rounded-full ${
                        isActive
                          ? 'bg-[var(--debate-lavender-accent)]'
                          : 'bg-[var(--muted-foreground)]/40'
                      }`}
                    />
                  )}
                </span>
                <span
                  className={
                    isActive
                      ? 'font-semibold text-[var(--foreground)]'
                      : isDone
                        ? 'font-medium text-[var(--debate-sage-accent)]'
                        : 'text-[var(--muted-foreground)]'
                  }
                >
                  {t(phase.titleKey)}
                </span>
              </div>

              {idx < SYNTHESIS_PHASES.length - 1 ? (
                <div
                  aria-hidden="true"
                  className="relative mx-3 hidden h-px min-w-6 flex-1 overflow-hidden bg-[var(--border)]/60 @md:block"
                >
                  {!reduceMotion && idx === activePhaseIndex ? (
                    <motion.div
                      animate={{ x: ['-40%', '140%'], opacity: [0, 1, 0] }}
                      transition={{
                        duration: 1.6,
                        repeat: Number.POSITIVE_INFINITY,
                        ease: 'easeInOut',
                      }}
                      className="h-full w-1/2 bg-[var(--debate-lavender-accent)]"
                    />
                  ) : isDone ? (
                    <div className="h-full w-full bg-[var(--debate-sage-accent)]/55" />
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
        <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />
        <span>{t(activePhase.subtitleKey)}</span>
      </div>
    </div>
  );
}

function AdrSealingStage(): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;

  return (
    <div
      data-testid="discussion-adr-sealing-stage"
      className="flex flex-col items-center gap-3.5 py-6 text-center"
    >
      <div className="relative flex size-12 items-center justify-center">
        {!reduceMotion ? (
          <motion.svg
            viewBox="0 0 48 48"
            aria-hidden="true"
            animate={{ rotate: 360 }}
            transition={{ duration: 2.2, repeat: Number.POSITIVE_INFINITY, ease: 'linear' }}
            className="absolute inset-0 size-full text-[var(--link)]"
            fill="none"
          >
            <circle
              cx="24"
              cy="24"
              r="20"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="18 10"
              strokeLinecap="round"
            />
          </motion.svg>
        ) : (
          <svg
            viewBox="0 0 48 48"
            aria-hidden="true"
            className="absolute inset-0 size-full text-[var(--link)]"
            fill="none"
          >
            <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        )}
        <ArchiveBookIcon className="size-5 text-[var(--foreground)]" />
      </div>

      <div className="space-y-1">
        <p className="text-sm font-semibold tracking-tight text-[var(--foreground)]">{t('discussionOutcome.memory.sealingTitle')}</p>
        <p className="text-xs text-[var(--muted-foreground)]">{t('discussionOutcome.memory.sealingSubtitle')}</p>
      </div>

      <div
        aria-hidden="true"
        className="relative h-0.5 w-full max-w-sm overflow-hidden rounded-full bg-[var(--border)]/60"
      >
        {!reduceMotion ? (
          <motion.div
            animate={{ x: ['-45%', '145%'], opacity: [0.2, 1, 0.2] }}
            transition={{ duration: 1.35, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
            className="h-full w-2/5 rounded-full bg-[var(--link)]"
          />
        ) : (
          <div className="h-full w-full bg-[var(--link)]/70" />
        )}
      </div>
    </div>
  );
}

function AdrSealedReceiptStage({
  receipt,
  canRun,
  onRequestDraft,
}: {
  readonly receipt: DiscussionAdrReceipt;
  readonly canRun: boolean;
  readonly onRequestDraft: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;
  const [copiedWikilink, setCopiedWikilink] = useState(false);

  const handleCopyWikilink = (): void => {
    try {
      void navigator.clipboard
        .writeText(receipt.wikilink)
        .then(() => {
          setCopiedWikilink(true);
          window.setTimeout(() => {
            setCopiedWikilink(false);
          }, 1800);
        })
        .catch(() => {
          // Ignore clipboard denial in restricted environments.
        });
    } catch {
      // Ignore missing clipboard API in restricted test runtimes.
    }
  };

  return (
    <div data-testid="discussion-adr-sealed-receipt" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" aria-hidden="true">
              <motion.path
                d="M5.5 12.5L10 17L18.5 7.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reduceMotion ? false : { pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: reduceMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
              />
            </svg>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold tracking-tight text-[var(--foreground)]">{t('discussionOutcome.memory.sealedTitle')}</h4>
              <span className="font-mono text-[11px] font-medium text-[var(--success)]">{t('discussionOutcome.memory.sealedBadge')}</span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">{t('discussionOutcome.memory.sealedBody')}</p>
          </div>
        </div>

        <button
          type="button"
          data-testid="discussion-adr-redraft-button"
          disabled={!canRun}
          onClick={onRequestDraft}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          <RefreshIcon className="size-3.5 shrink-0" />
          <span>{t('discussionOutcome.memory.redraft')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 border-y border-[var(--border)]/60 py-3 sm:grid-cols-3">
        <div className="min-w-0 space-y-1">
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">{t('discussionOutcome.memory.vaultPath')}</span>
          <p className="truncate font-mono text-xs text-[var(--foreground)]" title={receipt.path}>
            {receipt.path}
          </p>
        </div>

        <div className="min-w-0 space-y-1">
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">{t('discussionOutcome.memory.wikilink')}</span>
          <button
            type="button"
            data-testid="discussion-adr-copy-wikilink-btn"
            onClick={handleCopyWikilink}
            className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--secondary)]/80 px-2 py-0.5 font-mono text-xs text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
          >
            {copiedWikilink ? (
              <CheckIcon className="size-3 shrink-0 text-[var(--success)]" />
            ) : (
              <CopyIcon className="size-3 shrink-0 text-[var(--muted-foreground)]" />
            )}
            <span className="truncate">{copiedWikilink ? t('discussionOutcome.issues.copied') : receipt.wikilink}</span>
          </button>
        </div>

        <div className="min-w-0 space-y-1">
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">{t('discussionOutcome.memory.integrityHash')}</span>
          <span className="inline-block font-mono text-xs text-[var(--muted-foreground)] tabular-nums">
            {receipt.contentHash.slice(0, 12)}
          </span>
        </div>
      </div>
    </div>
  );
}

function AdrInlineApprovalForm({
  draft,
  initialEdits,
  errorMessage,
  canRun,
  onEditsChange,
  onRequestDraft,
  onApprove,
}: {
  readonly draft: DiscussionAdrDraftResponse;
  readonly initialEdits: AdrDraftEditsSnapshot | null;
  readonly errorMessage: string | null;
  readonly canRun: boolean;
  readonly onEditsChange?: ((edits: AdrDraftEditsSnapshot) => void) | undefined;
  readonly onRequestDraft: () => void;
  readonly onApprove: DiscussionLongTermMemoryFlowProps['onApproveCommit'];
}): ReactElement {
  const { t } = useTranslation();
  const titleInputId = useId();
  const pathInputId = useId();
  const tagsInputId = useId();
  const bodyInputId = useId();

  const matchingEdits =
    initialEdits !== null && initialEdits.approvalToken === draft.approvalToken
      ? initialEdits
      : null;

  const unwrappedDraft = unwrapAdrDraftFields(draft);
  const unwrappedEdits =
    matchingEdits !== null
      ? unwrapAdrDraftFields({
          title: matchingEdits.title,
          suggestedPath: matchingEdits.path,
          tags: matchingEdits.tags,
          markdownBody: matchingEdits.markdownBody,
        })
      : null;

  const [title, setTitle] = useState(() => unwrappedEdits?.title ?? unwrappedDraft.title);
  const [path, setPath] = useState(
    () => unwrappedEdits?.suggestedPath ?? unwrappedDraft.suggestedPath,
  );
  const [tags, setTags] = useState<readonly string[]>(
    () => unwrappedEdits?.tags ?? unwrappedDraft.tags,
  );
  const [tagDraftInput, setTagDraftInput] = useState('');
  const [markdownBody, setMarkdownBody] = useState(
    () => unwrappedEdits?.markdownBody ?? unwrappedDraft.markdownBody,
  );
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>(
    () => matchingEdits?.viewMode ?? 'preview',
  );

  const emitSnapshot = (
    next: Partial<Omit<AdrDraftEditsSnapshot, 'approvalToken'>>,
  ): void => {
    onEditsChange?.({
      approvalToken: draft.approvalToken,
      title: next.title ?? title,
      path: next.path ?? path,
      tags: next.tags ?? tags,
      markdownBody: next.markdownBody ?? markdownBody,
      viewMode: next.viewMode ?? viewMode,
    });
  };

  const commitPendingTags = (rawInput: string): readonly string[] => {
    const parsed = parseTagTokens(rawInput);
    if (parsed.length === 0) {
      return tags;
    }
    const nextTags = mergeUniqueTags(tags, parsed);
    setTags(nextTags);
    setTagDraftInput('');
    emitSnapshot({ tags: nextTags });
    return nextTags;
  };

  const handleTagInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commitPendingTags(tagDraftInput);
    } else if (event.key === 'Backspace' && tagDraftInput.length === 0 && tags.length > 0) {
      const nextTags = tags.slice(0, -1);
      setTags(nextTags);
      emitSnapshot({ tags: nextTags });
    }
  };

  const effectiveTags = mergeUniqueTags(tags, parseTagTokens(tagDraftInput));
  const canSubmit =
    title.trim().length > 0 && path.trim().length > 0 && markdownBody.trim().length > 0;

  return (
    <form
      data-testid="discussion-adr-approval-modal"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSubmit) {
          return;
        }
        const finalTags = commitPendingTags(tagDraftInput);
        void onApprove({
          title: title.trim(),
          path: path.trim(),
          tags: finalTags,
          markdownBody: markdownBody.trim(),
        });
      }}
      className="space-y-4 text-left"
    >
      {/* Frameless Editorial Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ArchiveBookIcon className="size-4 shrink-0 text-[var(--foreground)]" />
          <h4 className="text-sm font-bold tracking-tight text-[var(--foreground)]">{t('discussionOutcome.memory.reviewTitle')}</h4>
          <span className="text-[11px] text-[var(--muted-foreground)]">
            {t('discussionOutcome.modals.adrAuthor')} · <span className="font-mono">{draft.moderatorModel}</span>
          </span>
        </div>

        <span
          role="note"
          data-testid="discussion-adr-human-permission-banner"
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)]"
        >
          <ShieldIcon className="size-3.5 shrink-0 text-[var(--debate-butter-accent)]" />
          <span>{t('discussionOutcome.memory.humanApprovalNote')}</span>
        </span>
      </div>

      {/* Editorial Hairline Fields */}
      <div className="grid grid-cols-1 gap-5 border-t border-[var(--border)]/50 pt-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label
            htmlFor={titleInputId}
            className="block text-[11px] font-semibold text-[var(--muted-foreground)]"
          >
            {t('discussionOutcome.modals.adrTitleLabel')}
          </label>
          <input
            id={titleInputId}
            aria-label={t('discussionOutcome.modals.adrTitleLabel')}
            type="text"
            required
            value={title}
            onChange={(event) => {
              const next = event.target.value;
              setTitle(next);
              emitSnapshot({ title: next });
            }}
            className="w-full border-0 border-b border-[var(--border)] bg-transparent px-0 py-1.5 text-sm font-medium text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor={pathInputId}
            className="block text-[11px] font-semibold text-[var(--muted-foreground)]"
          >
            {t('discussionOutcome.memory.pathLabel')}
          </label>
          <input
            id={pathInputId}
            aria-label={t('discussionOutcome.memory.pathLabel')}
            type="text"
            required
            value={path}
            onChange={(event) => {
              const next = event.target.value;
              setPath(next);
              emitSnapshot({ path: next });
            }}
            className="w-full border-0 border-b border-[var(--border)] bg-transparent px-0 py-1.5 font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
          />
        </div>
      </div>

      {/* Inline Tag Pills Input */}
      <div className="space-y-1.5">
        <label
          htmlFor={tagsInputId}
          className="block text-[11px] font-semibold text-[var(--muted-foreground)]"
        >
          {t('discussionOutcome.memory.tagsLabel')}
        </label>
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)]/70 pb-1.5">
          {effectiveTags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
            >
              <span>#{tag}</span>
              {tags.includes(tag) ? (
                <button
                  type="button"
                  aria-label={t('discussionOutcome.memory.removeTagAria', { tag })}
                  onClick={() => {
                    const nextTags = tags.filter((item) => item !== tag);
                    setTags(nextTags);
                    emitSnapshot({ tags: nextTags });
                  }}
                  className="cursor-pointer rounded-full p-0.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                >
                  <CloseIcon className="size-2.5" />
                </button>
              ) : null}
            </span>
          ))}
          <input
            id={tagsInputId}
            type="text"
            value={tagDraftInput}
            onChange={(event) => {
              setTagDraftInput(event.target.value);
            }}
            onKeyDown={handleTagInputKeyDown}
            onBlur={() => {
              if (tagDraftInput.trim().length > 0) {
                commitPendingTags(tagDraftInput);
              }
            }}
            placeholder={t('discussionOutcome.memory.tagPlaceholder')}
            className="min-w-36 flex-1 bg-transparent py-0.5 font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
          />
        </div>
      </div>

      {/* Frameless Markdown Editor / Preview Toggle */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={bodyInputId}
            className="text-[11px] font-semibold text-[var(--muted-foreground)]"
          >
            {t('discussionOutcome.modals.adrBodyLabel')}
          </label>

          <div
            role="group"
            aria-label={t('discussionOutcome.modals.adrViewToggleAria')}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)]/80 p-0.5"
          >
            <button
              type="button"
              data-testid="discussion-adr-mode-preview"
              aria-pressed={viewMode === 'preview'}
              onClick={() => {
                setViewMode('preview');
                emitSnapshot({ viewMode: 'preview' });
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                viewMode === 'preview'
                  ? 'bg-[var(--background)] text-[var(--foreground)]'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <span>{t('discussionOutcome.modals.adrPreview')}</span>
            </button>
            <button
              type="button"
              data-testid="discussion-adr-mode-edit"
              aria-pressed={viewMode === 'edit'}
              onClick={() => {
                setViewMode('edit');
                emitSnapshot({ viewMode: 'edit' });
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                viewMode === 'edit'
                  ? 'bg-[var(--background)] text-[var(--foreground)]'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <EditPencilIcon className="size-3 shrink-0" />
              <span>{t('discussionOutcome.modals.adrEdit')}</span>
            </button>
          </div>
        </div>

        {viewMode === 'edit' ? (
          <textarea
            id={bodyInputId}
            rows={10}
            required
            value={markdownBody}
            onChange={(event) => {
              const next = event.target.value;
              setMarkdownBody(next);
              emitSnapshot({ markdownBody: next });
            }}
            className="codex-scroll w-full resize-y border-0 border-b border-[var(--border)]/70 bg-transparent px-0 py-2 font-mono text-xs leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
          />
        ) : (
          <div
            data-testid="discussion-adr-markdown-preview"
            className="codex-scroll max-h-80 overflow-y-auto border-b border-[var(--border)]/60 py-2"
          >
            <MarkdownContent text={markdownBody} />
          </div>
        )}
      </div>

      {errorMessage !== null ? (
        <div
          role="alert"
          className="flex items-start gap-2 border-l border-[var(--error)] pl-3 text-xs text-[var(--error)]"
        >
          <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          data-testid="discussion-adr-redraft-inline-btn"
          disabled={!canRun}
          onClick={onRequestDraft}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          <RefreshIcon className="size-3.5 shrink-0" />
          <span>{t('discussionOutcome.memory.redraft')}</span>
        </button>

        <button
          type="submit"
          data-testid="discussion-adr-approve-submit"
          disabled={!canSubmit}
          className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-2`}
        >
          <CheckIcon className="size-3.5 shrink-0" />
          <span>{t('discussionOutcome.memory.approve')}</span>
        </button>
      </div>
    </form>
  );
}

export function DiscussionLongTermMemoryFlow({
  moderatorModelName,
  moderatorEffect,
  adrDraftBusy,
  adrCommitBusy,
  adrDraft,
  adrReceipt,
  adrError,
  canRun,
  persistedEdits = null,
  onPersistedEditsChange,
  onRequestDraft,
  onCancelDraft,
  onApproveCommit,
}: DiscussionLongTermMemoryFlowProps): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;

  const activeStageKey = adrCommitBusy
    ? 'sealing'
    : adrDraftBusy
      ? 'drafting'
      : adrDraft !== null
        ? `review-${adrDraft.approvalToken}`
        : adrReceipt !== null
          ? `sealed-${adrReceipt.noteId}-${adrReceipt.contentHash}`
          : adrError !== null
            ? 'error'
            : 'idle';

  return (
    <section
      aria-label={t('discussionOutcome.memory.sectionAria')}
      data-testid="discussion-long-term-memory-flow"
      className="w-full border-t border-[var(--border)]/60 pt-5"
    >
      <div className="mx-auto w-full px-1 @xl:w-[92%]">
        <AnimatePresence mode="wait" initial={false}>
          {adrCommitBusy ? (
            <motion.div
              key={activeStageKey}
              initial={reduceMotion ? false : { opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
              transition={{ duration: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <AdrSealingStage />
            </motion.div>
          ) : adrDraftBusy ? (
            <motion.div
              key={activeStageKey}
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <AdrDraftingStage
                moderatorModelName={moderatorModelName}
                moderatorEffect={moderatorEffect}
                onCancelDraft={onCancelDraft}
              />
            </motion.div>
          ) : adrDraft !== null ? (
            <motion.div
              key={activeStageKey}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              <AdrInlineApprovalForm
                key={adrDraft.approvalToken}
                draft={adrDraft}
                initialEdits={persistedEdits}
                errorMessage={adrError}
                canRun={canRun}
                onEditsChange={onPersistedEditsChange}
                onRequestDraft={onRequestDraft}
                onApprove={onApproveCommit}
              />
            </motion.div>
          ) : adrReceipt !== null ? (
            <motion.div
              key={activeStageKey}
              initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{
                duration: reduceMotion ? 0 : 0.22,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <AdrSealedReceiptStage
                receipt={adrReceipt}
                canRun={canRun}
                onRequestDraft={onRequestDraft}
              />
            </motion.div>
          ) : adrError !== null ? (
            <motion.div
              key={activeStageKey}
              role="alert"
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.15 }}
              className="flex flex-wrap items-center justify-between gap-3 border-l border-[var(--error)] pl-3 text-xs text-[var(--error)]"
            >
              <span className="inline-flex items-center gap-2">
                <AlertIcon className="size-4 shrink-0" />
                <span>{adrError}</span>
              </span>
              <button
                type="button"
                disabled={!canRun}
                onClick={onRequestDraft}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--secondary)] px-3 py-1 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary-hover)] disabled:opacity-45"
              >
                <RefreshIcon className="size-3.5 shrink-0" />
                <span>{t('discussionOutcome.memory.retry')}</span>
              </button>
            </motion.div>
          ) : (
            <motion.div
              key={activeStageKey}
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.15 }}
              className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs text-[var(--muted-foreground)]"
            >
              <span>{t('discussionOutcome.memory.idleHint')}</span>
              <button
                type="button"
                disabled={!canRun}
                onClick={onRequestDraft}
                className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-1.5`}
              >
                <ArchiveBookIcon className="size-3.5 shrink-0" />
                <span>{t('discussionOutcome.memory.draftButton')}</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
