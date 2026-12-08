import { useState, type ReactElement } from 'react';
import { motion } from 'motion/react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionEpochCompletion,
  DiscussionSpec,
} from '../../api/types';
import { formatNativeEffectTitle } from '../../config/modelCatalog';
import { MarkdownContent } from '../common/MarkdownContent';
import { sanitizeLiveStreamPreview } from '../common/liveStreamPreview';
import {
  ArchiveBookIcon,
  AutoSparkIcon,
  CheckIcon,
  DiscussionIcon,
  DownloadFileIcon,
  EditPencilIcon,
  ExternalLinkIcon,
  FolderClosedIcon,
  GitBranchForkIcon,
  PlanCheckIcon,
  ScheduledIcon,
  SearchIcon,
  ShieldIcon,
  SkillsLayersIcon,
  TerminalIcon,
} from '../icons/MonolineIcons';
import { DiscussionTurnCopyButton } from './DiscussionArenaTurnCard';
import { DiscussionActivityTraceItem } from './DiscussionSeatAssistantControl';
import { DiscussionSeatEffectEmblem } from './ModelEffectVisuals';
import { parseBackstageAssistantLabel } from './discussionAssistantConfig';
import {
  cleanTurnBodyText,
  extractMonogram,
  formatParticipantDisplayNameById,
  formatTurnLatencyLabel,
  resolveModelDisplayName,
} from './discussionArenaPresentation';
import type {
  ConsoleChatLiveEvent,
  DiscussionActiveStep,
  DiscussionReasoningEntry,
  DiscussionTurn,
} from './runDiscussion';

export interface DiscussionStepLiveTrace {
  readonly activities: readonly DiscussionReasoningEntry[];
  readonly reasoningSummary: string | null;
  readonly textPreview: string | null;
  readonly latestActionLabel: string | null;
}

export type DiscussionPostConclusionMode = 'planning' | 'memory' | 'schedule';

function LiveActionIcon({
  actionKind,
}: {
  readonly actionKind: ConsoleChatLiveEvent['actionKind'];
}): ReactElement {
  switch (actionKind) {
    case 'search':
      return <SearchIcon className="size-3.5 shrink-0 text-[var(--debate-butter-accent)]" />;
    case 'files':
      return <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />;
    case 'thinking':
      return <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />;
    case 'writing':
      return <EditPencilIcon className="size-3.5 shrink-0 text-[var(--foreground)]" />;
    case 'tool':
      return <SkillsLayersIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />;
    case 'lifecycle':
      return <TerminalIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
}

const LIVE_ROLE_NAME_KEYS = {
  moderator: 'discussionArena.presentation.moderator',
  a: 'discussionArena.presentation.participantA',
  b: 'discussionArena.presentation.participantB',
  c: 'discussionArena.presentation.participantC',
  d: 'discussionArena.presentation.participantD',
  e: 'discussionArena.presentation.participantE',
} as const;

function resolveActiveSpeakerName(
  step: DiscussionActiveStep,
  spec: DiscussionSpec | null | undefined,
  appliedPersonas: DiscussionAppliedPersonas | undefined,
  t: TFunction,
): string {
  if (step.participantDisplayName !== undefined && step.participantDisplayName.trim().length > 0) {
    return step.participantDisplayName;
  }
  if (step.participantId !== undefined && step.participantId !== null) {
    return formatParticipantDisplayNameById(step.participantId, spec, t);
  }
  return appliedPersonas?.[step.role]?.displayName ?? t(LIVE_ROLE_NAME_KEYS[step.role]);
}

const LIVE_ACTIVITY_VISIBLE_COUNT = 3;

/** Replaces raw `[seat-1 · 조수 #1 · model]` prefixes with a readable `조수 #1 · …` label. */
function formatLiveActionLabel(label: string, t: TFunction): string {
  const backstage = parseBackstageAssistantLabel(label);
  if (backstage === null) {
    return label;
  }
  const assistantIndex = /조수\s*#(\d+)/.exec(backstage.prefix)?.[1];
  const assistantTag =
    assistantIndex !== undefined
      ? t('discussionArena.trace.assistantTag', { index: assistantIndex })
      : t('discussionArena.trace.assistant');
  return backstage.rest.length > 0 ? `${assistantTag} · ${backstage.rest}` : assistantTag;
}

function stripSeatSuffix(title: string): string {
  return title.replace(/\s*\(seat-\d+\)\s*$/, '');
}

function LiveSpeakerReasoningPanel({
  trace,
  reasoningTestId,
  activityTestId,
}: {
  readonly trace: DiscussionStepLiveTrace;
  readonly reasoningTestId: string;
  readonly activityTestId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  if (trace.activities.length === 0 && trace.reasoningSummary === null) {
    return null;
  }
  const hiddenCount = Math.max(0, trace.activities.length - LIVE_ACTIVITY_VISIBLE_COUNT);
  const visibleActivities = showAll
    ? trace.activities
    : trace.activities.slice(-LIVE_ACTIVITY_VISIBLE_COUNT);
  return (
    <div
      data-testid={reasoningTestId}
      className="mt-3 space-y-2 border-l-2 border-[var(--card-border)] pl-3.5"
    >
      {trace.reasoningSummary !== null ? (
        <p
          data-testid="discussion-live-reasoning-summary"
          className="line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-[var(--muted-foreground)]"
        >
          {trace.reasoningSummary}
        </p>
      ) : null}

      {trace.activities.length > 0 ? (
        <ul
          data-testid={activityTestId}
          className={`space-y-1.5 ${showAll ? 'codex-scroll max-h-52 overflow-y-auto' : ''}`}
        >
          {visibleActivities.map((activity, idx) => (
            <DiscussionActivityTraceItem
              key={`${activity.actionKind}-${activity.label}-${String(idx)}`}
              activity={activity}
              icon={<LiveActionIcon actionKind={activity.actionKind} />}
            />
          ))}
        </ul>
      ) : null}

      {hiddenCount > 0 ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => {
            setShowAll((prev) => !prev);
          }}
          className="cursor-pointer rounded-lg text-[11px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
        >
          {showAll
            ? t('discussionArena.trace.showRecentOnly')
            : t('discussionArena.trace.showEarlier', { count: hiddenCount })}
        </button>
      ) : null}
    </div>
  );
}

export function DiscussionLiveSpeakerCard({
  step,
  trace,
  activeStepElapsedLabel,
  spec,
  appliedPersonas,
  isParallel,
}: {
  readonly step: DiscussionActiveStep;
  readonly trace: DiscussionStepLiveTrace;
  readonly activeStepElapsedLabel: string;
  readonly spec?: DiscussionSpec | null | undefined;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly isParallel: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const speakerName = resolveActiveSpeakerName(step, spec, appliedPersonas, t);
  const suffix = isParallel ? `-${step.role}` : '';
  const stepTitle = stripSeatSuffix(step.title);
  const actionLabel =
    trace.latestActionLabel !== null ? formatLiveActionLabel(trace.latestActionLabel, t) : null;
  const livePreview = sanitizeLiveStreamPreview(trace.textPreview);

  return (
    <li
      data-testid={`discussion-active-turn-card${suffix}`}
      data-speaker={step.role}
      aria-live="polite"
      className="flex gap-3 py-5"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--link-soft)] text-xs font-medium text-[var(--link)]">
        {step.role === 'moderator' ? (
          <ShieldIcon className="size-3.5" />
        ) : (
          <span>{extractMonogram(speakerName, t)}</span>
        )}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-sm font-semibold text-[var(--foreground)]">{speakerName}</span>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--link)]">
            <span className="debate-spark-dot size-1.5 shrink-0 rounded-full bg-[var(--link)]" />
            <span>{t('discussionArena.trace.writingReply')}</span>
          </span>
          <DiscussionSeatEffectEmblem
            effect={step.effect}
            modelId={step.modelId}
            className="size-3.5 shrink-0"
          />
          <span className="ml-auto text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {activeStepElapsedLabel}
          </span>
        </div>

        <p
          title={trace.latestActionLabel ?? step.title}
          className="mt-0.5 truncate text-xs text-[var(--muted-foreground)]"
        >
          {actionLabel !== null && actionLabel !== stepTitle
            ? `${stepTitle} · ${actionLabel}`
            : stepTitle}
        </p>

        <LiveSpeakerReasoningPanel
          trace={trace}
          reasoningTestId={`discussion-live-reasoning-scroll${suffix}`}
          activityTestId={`discussion-live-activity-feed${suffix}`}
        />

        {livePreview.proseText !== null || livePreview.isGeneratingArtifact ? (
          <div
            data-testid={`discussion-live-text-preview${suffix}`}
            className="mt-3 space-y-2"
          >
            {livePreview.proseText !== null ? (
              <MarkdownContent
                text={livePreview.proseText}
                showTailCaret={!livePreview.isGeneratingArtifact}
                size="feed"
              />
            ) : null}
            {livePreview.isGeneratingArtifact ? (
              <p
                data-testid="live-stream-generating-indicator"
                className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]"
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-[var(--link)] animate-pulse"
                />
                <span>{t('markdown.mockup.generatingArtifact')}</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

function ConclusionPostActionsBar({
  adrReceipt,
  running,
  canRun,
  canShowPlanningSegment,
  canShowMemorySegment,
  canShowScheduleSegment = false,
  hasPlanContent,
  hasMemoryContent,
  hasScheduleContent = false,
  scheduleSaved = false,
  effectivePostMode,
  onSelectPlanning,
  onSelectMemory,
  onSelectSchedule,
}: {
  readonly adrReceipt: DiscussionAdrReceipt | null;
  readonly running: boolean;
  readonly canRun: boolean;
  readonly canShowPlanningSegment: boolean;
  readonly canShowMemorySegment: boolean;
  readonly canShowScheduleSegment?: boolean | undefined;
  readonly hasPlanContent: boolean;
  readonly hasMemoryContent: boolean;
  readonly hasScheduleContent?: boolean | undefined;
  readonly scheduleSaved?: boolean | undefined;
  readonly effectivePostMode: DiscussionPostConclusionMode | null;
  readonly onSelectPlanning: () => void;
  readonly onSelectMemory: () => void;
  readonly onSelectSchedule?: (() => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!canShowPlanningSegment && !canShowMemorySegment && !canShowScheduleSegment) {
    return null;
  }
  return (
    <div
      data-testid="discussion-conclusion-actions"
      className="flex flex-wrap items-center gap-2 border-t border-[var(--card-border)] pt-3"
    >
      <div
        role="group"
        aria-label={t('discussionArena.trace.postActionsAria')}
        data-testid="discussion-post-conclusion-toggle"
        className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--border)]/70 bg-[var(--sidebar)]/70 p-1"
      >
        {canShowPlanningSegment ? (
          <button
            type="button"
            data-testid="discussion-start-planning-button"
            aria-pressed={effectivePostMode === 'planning'}
            disabled={running || (!canRun && !hasPlanContent)}
            onClick={onSelectPlanning}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              effectivePostMode === 'planning'
                ? 'bg-[var(--foreground)] text-[var(--primary-foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <PlanCheckIcon className="size-3.5 shrink-0" />
            <span>{t('discussionArena.trace.planningSegment')}</span>
          </button>
        ) : null}

        {canShowMemorySegment ? (
          <button
            type="button"
            data-testid="discussion-adr-draft-button"
            aria-pressed={effectivePostMode === 'memory'}
            disabled={running || (!canRun && !hasMemoryContent)}
            onClick={onSelectMemory}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              effectivePostMode === 'memory'
                ? 'bg-[var(--foreground)] text-[var(--primary-foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <ArchiveBookIcon className="size-3.5 shrink-0" />
            <span>{t('discussionArena.trace.memorySegment')}</span>
            {adrReceipt !== null ? (
              <span
                data-testid="discussion-adr-saved-badge"
                title={adrReceipt.wikilink}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  effectivePostMode === 'memory'
                    ? 'bg-[var(--background)]/15 text-[var(--primary-foreground)]'
                    : 'bg-[var(--success-soft)] text-[var(--success)]'
                }`}
              >
                <CheckIcon className="size-3 shrink-0" />
                <span>
                  <span className="sr-only">{t('discussionArena.trace.archivedSrOnly')}</span>
                  {t('discussionArena.trace.archived')}
                </span>
              </span>
            ) : null}
          </button>
        ) : null}

        <ConclusionScheduleSegmentButton
          visible={canShowScheduleSegment}
          active={effectivePostMode === 'schedule'}
          disabled={running || (!canRun && !hasScheduleContent)}
          saved={scheduleSaved}
          onSelect={onSelectSchedule}
        />
      </div>
    </div>
  );
}

function ConclusionScheduleSegmentButton({
  visible,
  active,
  disabled,
  saved,
  onSelect,
}: {
  readonly visible: boolean;
  readonly active: boolean;
  readonly disabled: boolean;
  readonly saved: boolean;
  readonly onSelect: (() => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!visible || onSelect === undefined) return null;
  return (
    <button
      type="button"
      data-testid="discussion-schedule-handoff-button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onSelect}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
        active
          ? 'bg-[var(--foreground)] text-[var(--primary-foreground)]'
          : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
      }`}
    >
      <ScheduledIcon className="size-3.5 shrink-0" />
      <span>{t('discussionArena.trace.scheduleSegment')}</span>
      {saved ? (
        <span
          data-testid="discussion-schedule-saved-badge"
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            active
              ? 'bg-[var(--background)]/15 text-[var(--primary-foreground)]'
              : 'bg-[var(--success-soft)] text-[var(--success)]'
          }`}
        >
          <CheckIcon className="size-3 shrink-0" />
          <span>{t('discussionArena.trace.scheduleSaved')}</span>
        </span>
      ) : null}
    </button>
  );
}

export function DiscussionConclusionSection({
  conclusion,
  conclusionTurnSeq,
  isFocused,
  latestCompletion,
  appliedPersonas,
  adrReceipt,
  running,
  canRun,
  reduceMotion,
  canShowPlanningSegment,
  canShowMemorySegment,
  canShowScheduleSegment = false,
  hasPlanContent,
  hasMemoryContent,
  hasScheduleContent = false,
  scheduleSaved = false,
  effectivePostMode,
  onSelectPlanning,
  onSelectMemory,
  onSelectSchedule,
  onExportMarkdown,
  onOpenFullTurn,
  onOpenForkModal,
}: {
  readonly conclusion: DiscussionTurn;
  readonly conclusionTurnSeq: number;
  readonly isFocused: boolean;
  readonly latestCompletion: DiscussionEpochCompletion | null;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly adrReceipt: DiscussionAdrReceipt | null;
  readonly running: boolean;
  readonly canRun: boolean;
  readonly reduceMotion: boolean;
  readonly canShowPlanningSegment: boolean;
  readonly canShowMemorySegment: boolean;
  readonly canShowScheduleSegment?: boolean | undefined;
  readonly hasPlanContent: boolean;
  readonly hasMemoryContent: boolean;
  readonly hasScheduleContent?: boolean | undefined;
  readonly scheduleSaved?: boolean | undefined;
  readonly effectivePostMode: DiscussionPostConclusionMode | null;
  readonly onSelectPlanning: () => void;
  readonly onSelectMemory: () => void;
  readonly onSelectSchedule?: (() => void) | undefined;
  readonly onExportMarkdown: () => void;
  readonly onOpenFullTurn: (turnSeq: number) => void;
  readonly onOpenForkModal?: ((upToTurnSeq: number) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const latencyLabel = formatTurnLatencyLabel(conclusion.latencyMs);
  const moderatorPersonaName = appliedPersonas?.moderator?.displayName ?? null;
  const conclusionText = cleanTurnBodyText(conclusion.text);

  return (
    <motion.section
      aria-label={t('discussionArena.trace.conclusionAria')}
      data-turn-seq={String(conclusionTurnSeq)}
      data-focused={isFocused ? 'true' : 'false'}
      initial={reduceMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className={`space-y-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-6 py-5 ${
        isFocused ? 'ring-1 ring-[var(--link)]/45' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-1.5 text-base font-bold tracking-tight text-[var(--foreground)]">
            <DiscussionIcon className="size-4 text-[var(--foreground)]" />
            <span>{t('discussionArena.trace.conclusionHeading')}</span>
          </h2>
          <span className="inline-flex items-center gap-1 text-xs text-[var(--muted-foreground)]">
            <AutoSparkIcon className="size-3 text-[var(--link)]" />
            <span>
              {latestCompletion !== null
                ? t('discussionArena.trace.epochSynthesis', { epoch: latestCompletion.epochNumber })
                : t('discussionArena.trace.synthesis')}
            </span>
          </span>
          {moderatorPersonaName !== null ? (
            <span className="text-xs text-[var(--muted-foreground)]">· {moderatorPersonaName}</span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <DiscussionTurnCopyButton
            text={conclusionText}
            idleLabel={t('discussionArena.trace.copyConclusion')}
            testId="discussion-conclusion-copy-button"
          />
          <button
            type="button"
            data-testid="discussion-export-md-button"
            onClick={onExportMarkdown}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <DownloadFileIcon className="size-3 shrink-0" />
            <span>{t('discussionArena.trace.exportMarkdown')}</span>
          </button>
          {!running && onOpenForkModal !== undefined ? (
            <button
              type="button"
              data-testid="discussion-turn-fork-button"
              onClick={() => {
                onOpenForkModal(conclusionTurnSeq);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              <GitBranchForkIcon className="size-3 shrink-0" />
              <span>{t('discussionArena.trace.forkHere')}</span>
            </button>
          ) : null}
          <button
            type="button"
            data-testid={`discussion-read-full-turn-${String(conclusionTurnSeq)}`}
            onClick={() => {
              onOpenFullTurn(conclusionTurnSeq);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium text-[var(--link)] hover:bg-[var(--link-soft)]"
          >
            <span>{t('discussionArena.trace.readFullTurn')}</span>
            <ExternalLinkIcon className="size-3 shrink-0" />
          </button>
        </div>
      </div>

      <MarkdownContent text={conclusionText} size="feed" />

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
        <span className="font-medium text-[var(--foreground)]">
          {resolveModelDisplayName(conclusion.model)}
        </span>
        {conclusion.effect !== undefined ? (
          <span>· {formatNativeEffectTitle(conclusion.effect)}</span>
        ) : null}
        {latencyLabel !== null ? <span className="tabular-nums">· {latencyLabel}</span> : null}
        <span>·</span>
        <code className="font-mono text-[var(--muted-foreground)]/70">{conclusion.jobId}</code>
      </p>

      <ConclusionPostActionsBar
        adrReceipt={adrReceipt}
        running={running}
        canRun={canRun}
        canShowPlanningSegment={canShowPlanningSegment}
        canShowMemorySegment={canShowMemorySegment}
        canShowScheduleSegment={canShowScheduleSegment}
        hasPlanContent={hasPlanContent}
        hasMemoryContent={hasMemoryContent}
        hasScheduleContent={hasScheduleContent}
        scheduleSaved={scheduleSaved}
        effectivePostMode={effectivePostMode}
        onSelectPlanning={onSelectPlanning}
        onSelectMemory={onSelectMemory}
        onSelectSchedule={onSelectSchedule}
      />
    </motion.section>
  );
}
