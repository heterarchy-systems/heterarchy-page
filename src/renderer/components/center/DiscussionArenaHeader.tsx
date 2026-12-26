import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DiscussionMultipartySessionFields, DiscussionOrigin } from '../../api/types';
import { formatNativeEffectTitle } from '../../config/modelCatalog';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import {
  CheckIcon,
  ChevronRightIcon,
  DiscussionIcon,
  DownloadFileIcon,
  GitBranchForkIcon,
  PlayIcon,
  RefreshIcon,
  ShieldIcon,
  SkillsLayersIcon,
  WorkspaceToggleIcon,
} from '../icons/MonolineIcons';
import { ColumnsCompareIcon } from '../icons/MockupIcons';
import { DiscussionArenaAssistantBadge } from './DiscussionAssistantTraceParts';
import { DiscussionStopControls, DiscussionStopErrorBanner } from './DiscussionStopControls';
import { DiscussionSeatEffectEmblem } from './ModelEffectVisuals';
import type { DiscussionAssistantsMap } from './discussionAssistantConfig';
import { formatPhaseKindLabel } from './discussionMultipartyConfig';
import { formatDiscussionOpener } from './discussionOpener';
import { getSeatAccentClasses } from './discussionRoundtableSeats';
import {
  deriveConciseDiscussionTitle,
  type DiscussionParticipantCardItem,
  type DiscussionPhaseStepperItem,
} from './discussionArenaPresentation';

export interface DiscussionArenaHeaderProps {
  readonly sessionTitle?: string | undefined;
  readonly goal: string;
  readonly activeWorkspaceName: string | null;
  readonly attachedSkillIds: readonly string[];
  readonly branchLabel: string | null;
  readonly origin: DiscussionOrigin | null;
  readonly forkedFromTurnSeq: number | null;
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly isStoppedByUser: boolean;
  readonly isPaused: boolean;
  readonly currentRound: number;
  readonly maxRounds: number;
  readonly totalElapsedLabel: string;
  readonly copyMessage: string;
  readonly stopBusy?: boolean | undefined;
  readonly stopError?: string | null | undefined;
  readonly isResumable: boolean;
  readonly resumeBusy: boolean;
  readonly needsModelSwap: boolean;
  readonly canRun: boolean;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly phaseStepper: readonly DiscussionPhaseStepperItem[];
  readonly participantCards: readonly DiscussionParticipantCardItem[];
  readonly selectedParticipantFilter: string;
  readonly sidebarOpenOnNarrow: boolean;
  readonly canForkLatest: boolean;
  readonly mockupCount?: number | undefined;
  readonly onOpenMockupCompare?: (() => void) | undefined;
  readonly onChangeParticipantFilter: (participantId: string) => void;
  readonly onToggleNarrowSidebar: () => void;
  readonly onBackToSetup: () => void;
  readonly onStopDiscussion: () => void;
  readonly onResumeDiscussion: () => void;
  readonly onRestartDiscussion: () => void;
  readonly onExportMarkdown: () => void;
  readonly onForkLatest?: (() => void) | undefined;
}

function resolveStatusPill(input: {
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly isStoppedByUser: boolean;
  readonly isPaused: boolean;
}): {
  readonly labelKey: `discussionArena.header.${'statusRunning' | 'statusConcluded' | 'statusStopped' | 'statusPaused' | 'statusIdle'}`;
  readonly dotClass: string;
  readonly textClass: string;
} {
  if (input.running) {
    return {
      labelKey: 'discussionArena.header.statusRunning',
      dotClass: 'bg-[var(--link)]',
      textClass: 'text-[var(--link)] font-semibold',
    };
  }
  if (input.hasConclusion) {
    return {
      labelKey: 'discussionArena.header.statusConcluded',
      dotClass: 'bg-[var(--success)]',
      textClass: 'text-[var(--success)] font-semibold',
    };
  }
  if (input.isStoppedByUser) {
    return {
      labelKey: 'discussionArena.header.statusStopped',
      dotClass: 'bg-[var(--muted-foreground)]',
      textClass: 'text-[var(--muted-foreground)] font-medium',
    };
  }
  if (input.isPaused) {
    return {
      labelKey: 'discussionArena.header.statusPaused',
      dotClass: 'bg-[var(--warning)]',
      textClass: 'text-[var(--warning)] font-semibold',
    };
  }
  return {
    labelKey: 'discussionArena.header.statusIdle',
    dotClass: 'bg-[var(--muted-foreground)]',
    textClass: 'text-[var(--muted-foreground)] font-medium',
  };
}

function TopBreadcrumbBar(props: DiscussionArenaHeaderProps): ReactElement {
  const { t } = useTranslation();
  const concise = deriveConciseDiscussionTitle(props.sessionTitle, props.goal);
  const breadcrumbContext =
    props.activeWorkspaceName !== null && props.activeWorkspaceName.trim().length > 0
      ? props.activeWorkspaceName
      : concise.title;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-3">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
        <button
          type="button"
          disabled={props.running}
          onClick={props.onBackToSetup}
          className="-ml-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-0.5 font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:cursor-default disabled:hover:bg-transparent"
        >
          <DiscussionIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          <span>{t('discussionArena.header.breadcrumbRoot')}</span>
        </button>
        <span className="text-[var(--muted-foreground)]/60">/</span>
        <span
          data-testid="discussion-workspace-chip"
          className="max-w-64 truncate text-[var(--muted-foreground)]"
        >
          {breadcrumbContext}
        </span>

        {props.branchLabel !== null && props.branchLabel.trim().length > 0 ? (
          <span
            data-testid="discussion-branch-badge"
            className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]"
          >
            <GitBranchForkIcon className="size-3 shrink-0 text-[var(--link)]" />
            <span>{t('discussionArena.header.branchBadge', { label: props.branchLabel })}</span>
            {props.forkedFromTurnSeq !== null ? (
              <span className="text-[var(--muted-foreground)] tabular-nums">
                (#{String(props.forkedFromTurnSeq)})
              </span>
            ) : null}
          </span>
        ) : null}

        {props.attachedSkillIds.length > 0 ? (
          <div className="ml-2 hidden items-center gap-2 md:flex">
            {props.attachedSkillIds.map((skillId) => (
              <span
                key={skillId}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]"
              >
                <SkillsLayersIcon className="size-3 shrink-0" />
                <span>${skillId}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {props.copyMessage.length > 0 ? (
          <span role="status" aria-live="polite" className="text-xs text-[var(--muted-foreground)]">
            {props.copyMessage}
          </span>
        ) : null}

        {(props.mockupCount ?? 0) > 0 && props.onOpenMockupCompare !== undefined ? (
          <button
            type="button"
            data-testid="discussion-compare-mockups-button"
            onClick={props.onOpenMockupCompare}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
          >
            <ColumnsCompareIcon className="size-3.5 shrink-0 text-[var(--link)]" />
            <span>
              {t('discussionArena.header.compareMockups', { count: props.mockupCount ?? 0 })}
            </span>
          </button>
        ) : null}

        <button
          type="button"
          data-testid="discussion-header-export-button"
          onClick={props.onExportMarkdown}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
        >
          <DownloadFileIcon className="size-3.5 shrink-0" />
          <span>{t('discussionArena.header.export')}</span>
        </button>

        {props.canForkLatest && props.onForkLatest !== undefined ? (
          <button
            type="button"
            data-testid="discussion-header-fork-button"
            onClick={props.onForkLatest}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <GitBranchForkIcon className="size-3.5 shrink-0" />
            <span>{t('discussionArena.header.fork')}</span>
          </button>
        ) : null}

        <button
          type="button"
          disabled={props.running}
          onClick={props.onBackToSetup}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>{t('discussionArena.header.setup')}</span>
        </button>

        <button
          type="button"
          data-testid="discussion-narrow-sidebar-toggle"
          aria-pressed={props.sidebarOpenOnNarrow}
          onClick={props.onToggleNarrowSidebar}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] aria-pressed:bg-[var(--secondary)] aria-pressed:text-[var(--foreground)] lg:hidden"
        >
          <WorkspaceToggleIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          <span>{t('discussionArena.header.summary')}</span>
        </button>
      </div>
    </div>
  );
}

function PhaseStepperStrip({
  items,
}: {
  readonly items: readonly DiscussionPhaseStepperItem[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('discussionArena.header.phaseNav')}
      data-testid="discussion-phase-stepper"
      className="flex flex-wrap items-center gap-2 px-6 pt-1 pb-4 text-xs"
    >
      {items.map((item, idx) => (
        <span key={item.id} className="inline-flex items-center gap-1.5">
          {idx > 0 ? (
            <ChevronRightIcon className="size-3 shrink-0 text-[var(--muted-foreground)]/50" />
          ) : null}
          <span
            data-phase-status={item.status}
            className={
              item.status === 'active'
                ? 'inline-flex items-center gap-1 font-semibold text-[var(--link)]'
                : item.status === 'completed'
                  ? 'inline-flex items-center gap-1 text-[var(--muted-foreground)]'
                  : 'inline-flex items-center gap-1 text-[var(--muted-foreground)]/60'
            }
            aria-current={item.status === 'active' ? 'step' : undefined}
          >
            {item.status === 'completed' ? (
              <CheckIcon className="size-3 shrink-0 text-[var(--muted-foreground)]" />
            ) : null}
            <span>{item.label}</span>
          </span>
        </span>
      ))}
    </nav>
  );
}

function ParticipantCard({
  card,
  isSelectedFilter,
  assistants,
  onSelectFilter,
}: {
  readonly card: DiscussionParticipantCardItem;
  readonly isSelectedFilter: boolean;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly onSelectFilter: (filterId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid={card.testId}
      data-speaking={card.isSpeaking ? 'true' : 'false'}
      className={`min-w-48 flex-1 basis-0 rounded-xl border bg-[var(--card)] transition-colors ${
        isSelectedFilter
          ? 'border-[var(--link)] ring-1 ring-[var(--link)]/30'
          : card.isSpeaking
            ? 'border-[var(--link)]/40'
            : 'border-[var(--card-border)] hover:border-[var(--border)]'
      }`}
    >
      <button
        type="button"
        data-testid={`discussion-filter-participant-${card.filterId}`}
        aria-pressed={isSelectedFilter}
        title={t('discussionArena.header.participantFilterTitle', {
          name: card.displayName,
          model: card.modelDisplayName,
          effect: formatNativeEffectTitle(card.effect),
        })}
        onClick={() => {
          onSelectFilter(isSelectedFilter ? 'all' : card.filterId);
        }}
        className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)]"
      >
        <span
          className={`flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
            card.isSpeaking
              ? 'border-[var(--link)]/40 bg-[var(--link-soft)] text-[var(--link)]'
              : card.legacyRole !== null && !card.isModerator
                ? getSeatAccentClasses(card.legacyRole).avatar
                : 'border-transparent bg-[var(--secondary)] text-[var(--muted-foreground)]'
          }`}
        >
          {card.isModerator ? <ShieldIcon className="size-4" /> : <span>{card.monogram}</span>}
        </span>

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span
              data-testid={card.personaBadgeTestId ?? undefined}
              className="truncate text-sm font-semibold text-[var(--foreground)]"
            >
              {card.displayName}
            </span>
            <DiscussionSeatEffectEmblem
              effect={card.effect}
              provider={card.provider}
              modelId={card.modelId}
              className="size-3 shrink-0"
            />
          </div>
          <div className="truncate text-xs">
            <span
              className={
                card.isSpeaking ? 'font-medium text-[var(--link)]' : 'text-[var(--muted-foreground)]'
              }
            >
              {card.statusText}
            </span>
            <span className="text-[var(--muted-foreground)]/70"> · {card.modelDisplayName}</span>
          </div>
          {card.assistantBadgeRole !== null ? (
            <DiscussionArenaAssistantBadge
              role={card.assistantBadgeRole}
              assistants={assistants}
            />
          ) : null}
        </div>
      </button>
    </div>
  );
}

function HeaderPrimaryControls(props: {
  readonly running: boolean;
  readonly totalElapsedLabel: string;
  readonly stopBusy?: boolean | undefined;
  readonly isResumable: boolean;
  readonly resumeBusy: boolean;
  readonly needsModelSwap: boolean;
  readonly canRun: boolean;
  readonly onStopDiscussion: () => void;
  readonly onResumeDiscussion: () => void;
  readonly onRestartDiscussion: () => void;
}): ReactElement {
  const { t } = useTranslation();
  if (props.running) {
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <DiscussionStopControls
          totalElapsedLabel={props.totalElapsedLabel}
          stopBusy={props.stopBusy}
          onStopDiscussion={props.onStopDiscussion}
        />
      </div>
    );
  }
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      {props.isResumable ? (
        <button
          type="button"
          data-testid="discussion-header-resume-button"
          disabled={props.resumeBusy || (!props.needsModelSwap && !props.canRun)}
          onClick={props.onResumeDiscussion}
          className={`${TW_BTN_PRIMARY} cursor-pointer px-3 py-1`}
        >
          <PlayIcon className="size-3.5" />
          <span>{t(props.resumeBusy ? 'discussionArena.header.resuming' : 'discussionArena.header.resume')}</span>
        </button>
      ) : null}

      <button
        type="button"
        disabled={!props.canRun || props.resumeBusy}
        onClick={props.onRestartDiscussion}
        className={`${TW_BTN_SECONDARY} cursor-pointer px-3 py-1`}
      >
        <RefreshIcon className="size-3.5" />
        <span>
          {t(props.isResumable ? 'discussionArena.header.restartFromStart' : 'discussionArena.header.restartDiscussion')}
        </span>
      </button>
    </div>
  );
}

function TopicHeadlineAndBrief(props: {
  readonly titleText: string;
  readonly hasLongGoal: boolean;
  readonly goalExpanded: boolean;
  readonly onToggleGoal: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h1
        title={props.titleText}
        className="line-clamp-2 min-w-0 text-lg font-bold tracking-tight text-[var(--foreground)]"
      >
        <span className="sr-only">{t('discussionArena.header.topicSrOnly')}</span>
        {props.titleText}
      </h1>

      {props.hasLongGoal ? (
        <button
          type="button"
          data-testid="discussion-toggle-full-goal"
          aria-expanded={props.goalExpanded}
          onClick={props.onToggleGoal}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
        >
          <ChevronRightIcon
            className={`size-3 shrink-0 transition-transform ${
              props.goalExpanded ? 'rotate-90' : ''
            }`}
          />
          <span>{t(props.goalExpanded ? 'discussionArena.header.collapseGoal' : 'discussionArena.header.expandGoal')}</span>
        </button>
      ) : null}
    </div>
  );
}

function DiscussionOriginNote({ origin }: { readonly origin: DiscussionOrigin }): ReactElement {
  const { t } = useTranslation();
  return (
    <div data-testid="discussion-origin-note" className="max-w-3xl text-xs text-[var(--muted-foreground)]">
      <span className="font-medium break-words text-[var(--foreground)]">{formatDiscussionOpener(t, origin.openedBy)}</span>
      <p className="codex-scroll max-h-20 overflow-y-auto leading-relaxed break-words whitespace-pre-wrap">
        {t('discussionArena.opener.purposeLabel')} {origin.purpose}
      </p>
    </div>
  );
}

/** Persistent neutral editorial top frame visible in both Feed View and Full-Turn Reader View. */
export function DiscussionArenaHeader(props: DiscussionArenaHeaderProps): ReactElement {
  const { t } = useTranslation();
  const [goalExpanded, setGoalExpanded] = useState(false);
  const [lastGoal, setLastGoal] = useState(props.goal);
  if (props.goal !== lastGoal) {
    setLastGoal(props.goal);
    setGoalExpanded(false);
  }

  const statusPill = resolveStatusPill({
    running: props.running,
    hasConclusion: props.hasConclusion,
    isStoppedByUser: props.isStoppedByUser,
    isPaused: props.isPaused,
  });
  const debaterCount = Math.max(
    1,
    props.participantCards.filter((card) => !card.isModerator).length,
  );
  const { title: titleText, hasLongGoal } = deriveConciseDiscussionTitle(
    props.sessionTitle,
    props.goal,
  );
  const budget = props.multiparty?.budget ?? null;
  const currentPhase = props.multiparty?.currentPhase ?? null;

  return (
    <header className="shrink-0 border-b border-[var(--card-border)] bg-[var(--background)]">
      <TopBreadcrumbBar {...props} />
      <DiscussionStopErrorBanner message={props.stopError} />

      <div className="flex flex-wrap items-start justify-between gap-4 px-6 pt-3 pb-3">
        <div data-testid="discussion-topic-header" className="min-w-0 flex-1 space-y-2">
          <TopicHeadlineAndBrief
            titleText={titleText}
            hasLongGoal={hasLongGoal}
            goalExpanded={goalExpanded}
            onToggleGoal={() => {
              setGoalExpanded((prev) => !prev);
            }}
          />

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted-foreground)]">
            <span className={`inline-flex items-center gap-1.5 ${statusPill.textClass}`}>
              <span className={`size-1.5 shrink-0 rounded-full ${statusPill.dotClass}`} />
              <span>{t(statusPill.labelKey)}</span>
            </span>

            <span className="tabular-nums">
              {t('discussionArena.header.roundProgress', { current: props.currentRound, max: props.maxRounds })}
            </span>

            <span className="tabular-nums">{t('discussionArena.header.seatCounts', { count: debaterCount })}</span>

            {currentPhase !== null ? (
              <span
                data-testid="discussion-current-phase-badge"
                className="font-medium text-[var(--foreground)]"
              >
                {formatPhaseKindLabel(currentPhase)}
              </span>
            ) : null}

            {budget !== null ? (
              <span
                data-testid="discussion-two-pool-budget-badge"
                title={t('discussionArena.header.budgetTitle')}
                className={`tabular-nums ${
                  budget.budgetExhaustedWaiting
                    ? 'font-medium text-[var(--error)]'
                    : 'text-[var(--muted-foreground)]'
                }`}
              >
                {t('discussionArena.header.budgetLabel', {
                  generalUsed: budget.generalCallsUsed,
                  generalLimit: budget.generalPoolLimit,
                  closingUsed: budget.closingCallsUsed,
                  closingLimit: budget.closingReserveCalls,
                })}
              </span>
            ) : null}

            {props.selectedParticipantFilter !== 'all' ? (
              <button
                type="button"
                data-testid="discussion-filter-participant-all"
                onClick={() => {
                  props.onChangeParticipantFilter('all');
                }}
                className="cursor-pointer rounded-lg bg-[var(--link-soft)] px-2 py-0.5 text-xs font-medium text-[var(--link)] hover:underline"
              >
                {t('discussionArena.header.clearFilter')}
              </button>
            ) : null}
          </div>

          {props.origin !== null ? <DiscussionOriginNote origin={props.origin} /> : null}

          {hasLongGoal && goalExpanded ? (
            <div
              data-testid="discussion-full-goal-panel"
              className="codex-scroll max-h-56 max-w-3xl overflow-y-auto rounded-xl bg-[var(--sidebar)] px-4 py-3 text-sm leading-relaxed text-[var(--foreground)] whitespace-pre-wrap"
            >
              {props.goal.trim()}
            </div>
          ) : null}
        </div>

        <HeaderPrimaryControls
          running={props.running}
          totalElapsedLabel={props.totalElapsedLabel}
          stopBusy={props.stopBusy}
          isResumable={props.isResumable}
          resumeBusy={props.resumeBusy}
          needsModelSwap={props.needsModelSwap}
          canRun={props.canRun}
          onStopDiscussion={props.onStopDiscussion}
          onResumeDiscussion={props.onResumeDiscussion}
          onRestartDiscussion={props.onRestartDiscussion}
        />
      </div>

      <PhaseStepperStrip items={props.phaseStepper} />

      <div
        data-testid="discussion-participant-strip"
        className="codex-scroll flex gap-2.5 overflow-x-auto px-6 pb-5"
      >
        {props.participantCards.map((card) => (
          <ParticipantCard
            key={card.id}
            card={card}
            isSelectedFilter={props.selectedParticipantFilter === card.filterId}
            assistants={props.assistants}
            onSelectFilter={props.onChangeParticipantFilter}
          />
        ))}
      </div>
    </header>
  );
}
