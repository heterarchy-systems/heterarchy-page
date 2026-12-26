import { useEffect, useState, type ReactElement } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { DiscussionAdrReceipt } from '../../api/types';
import { formatNativeEffectTitle } from '../../config/modelCatalog';
import {
  ArchiveBookIcon,
  AutoSparkIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  RefreshIcon,
  ScheduledIcon,
} from '../icons/MonolineIcons';

const SYNTHESIS_PHASES = [
  {
    titleKey: 'discussionOutcome.memory.phaseExtractTitle',
    subtitleKey: 'discussionOutcome.memory.phaseExtractSubtitle',
  },
  {
    titleKey: 'discussionOutcome.memory.phaseRefineTitle',
    subtitleKey: 'discussionOutcome.memory.phaseRefineSubtitle',
  },
  {
    titleKey: 'discussionOutcome.memory.phaseWeaveTitle',
    subtitleKey: 'discussionOutcome.memory.phaseWeaveSubtitle',
  },
] as const;

function formatClockMmSs(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function SynthesisPhaseConnector({
  isActive,
  isDone,
  reduceMotion,
}: {
  readonly isActive: boolean;
  readonly isDone: boolean;
  readonly reduceMotion: boolean;
}): ReactElement {
  return (
    <div
      aria-hidden="true"
      className="relative mx-3 hidden h-px min-w-6 flex-1 overflow-hidden bg-[var(--border)]/60 @md:block"
    >
      {!reduceMotion && isActive ? (
        <motion.div
          animate={{ x: ['-40%', '140%'], opacity: [0, 1, 0] }}
          transition={{ duration: 1.6, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
          className="h-full w-1/2 bg-[var(--debate-lavender-accent)]"
        />
      ) : isDone ? (
        <div className="h-full w-full bg-[var(--debate-sage-accent)]/55" />
      ) : null}
    </div>
  );
}

function SynthesisPhaseItem({
  titleKey,
  index,
  activePhaseIndex,
  reduceMotion,
}: {
  readonly titleKey: (typeof SYNTHESIS_PHASES)[number]['titleKey'];
  readonly index: number;
  readonly activePhaseIndex: number;
  readonly reduceMotion: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const isDone = index < activePhaseIndex;
  const isActive = index === activePhaseIndex;
  const isLast = index >= SYNTHESIS_PHASES.length - 1;
  const stateLabel = isActive ? 'active' : isDone ? 'done' : 'pending';
  const labelClass = isActive
    ? 'font-semibold text-[var(--foreground)]'
    : isDone
      ? 'font-medium text-[var(--debate-sage-accent)]'
      : 'text-[var(--muted-foreground)]';
  const dotClass = isActive
    ? 'bg-[var(--debate-lavender-accent)]'
    : 'bg-[var(--muted-foreground)]/40';

  return (
    <div className={`flex min-w-0 items-center ${isLast ? '' : 'flex-1'}`}>
      <div
        role="listitem"
        data-testid={`adr-synthesis-phase-${String(index + 1)}`}
        data-state={stateLabel}
        className="flex shrink-0 items-center gap-2 text-xs"
      >
        <span className="relative flex size-5 shrink-0 items-center justify-center">
          {isActive && !reduceMotion ? (
            <motion.span
              aria-hidden="true"
              animate={{ scale: [1, 1.55, 1], opacity: [0.55, 0, 0.55] }}
              transition={{ duration: 1.7, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
              className="absolute inset-0 rounded-full border border-[var(--debate-lavender-accent)]"
            />
          ) : null}
          {isDone ? (
            <CheckIcon className="size-3.5 text-[var(--debate-sage-accent)]" />
          ) : (
            <span className={`size-2 rounded-full ${dotClass}`} />
          )}
        </span>
        <span className={labelClass}>{t(titleKey)}</span>
      </div>

      {!isLast ? (
        <SynthesisPhaseConnector
          isActive={isActive}
          isDone={isDone}
          reduceMotion={reduceMotion}
        />
      ) : null}
    </div>
  );
}

export function AdrDraftingStage({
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
  const activePhaseIndex = Math.min(SYNTHESIS_PHASES.length - 1, Math.floor(elapsedMs / 3000));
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

      <div
        role="list"
        aria-label={t('discussionOutcome.memory.phasesAria')}
        className="flex flex-wrap items-center gap-y-2.5 border-y border-[var(--border)]/60 py-3"
      >
        {SYNTHESIS_PHASES.map((phase, idx) => (
          <SynthesisPhaseItem
            key={phase.titleKey}
            titleKey={phase.titleKey}
            index={idx}
            activePhaseIndex={activePhaseIndex}
            reduceMotion={reduceMotion}
          />
        ))}
      </div>

      <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
        <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />
        <span>{t(activePhase.subtitleKey)}</span>
      </div>
    </div>
  );
}

export function AdrSealingStage(): ReactElement {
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
        <p className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
          {t('discussionOutcome.memory.sealingTitle')}
        </p>
        <p className="text-xs text-[var(--muted-foreground)]">
          {t('discussionOutcome.memory.sealingSubtitle')}
        </p>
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

export function AdrSealedReceiptStage({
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
              <h4 className="text-sm font-bold tracking-tight text-[var(--foreground)]">
                {t('discussionOutcome.memory.sealedTitle')}
              </h4>
              <span className="font-mono text-[11px] font-medium text-[var(--success)]">
                {t('discussionOutcome.memory.sealedBadge')}
              </span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">
              {t('discussionOutcome.memory.sealedBody')}
            </p>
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
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('discussionOutcome.memory.vaultPath')}
          </span>
          <p className="truncate font-mono text-xs text-[var(--foreground)]" title={receipt.path}>
            {receipt.path}
          </p>
        </div>

        <div className="min-w-0 space-y-1">
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('discussionOutcome.memory.wikilink')}
          </span>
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
            <span className="truncate">
              {copiedWikilink ? t('discussionOutcome.issues.copied') : receipt.wikilink}
            </span>
          </button>
        </div>

        <div className="min-w-0 space-y-1">
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('discussionOutcome.memory.integrityHash')}
          </span>
          <span className="inline-block font-mono text-xs text-[var(--muted-foreground)] tabular-nums">
            {receipt.contentHash.slice(0, 12)}
          </span>
        </div>
      </div>
    </div>
  );
}
