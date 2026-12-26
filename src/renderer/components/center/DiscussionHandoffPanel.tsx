import type { ReactElement } from 'react';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { useModelCatalog, type LoadedModelCatalogSnapshot } from '../../config/modelCatalog';
import { ModelCatalogLoadingPlaceholder } from '../common/ModelCatalogLoadingPlaceholder';
import {
  AlertIcon,
  AutoSparkIcon,
  ChevronRightIcon,
  CloseIcon,
  PlanCheckIcon,
} from '../icons/MonolineIcons';
import { DiscussionHandoffExecutionStage } from './DiscussionHandoffExecutionStage';
import { DiscussionHandoffReviewStage } from './DiscussionHandoffReviewStage';
import { DiscussionHandoffTraceDisclosure } from './DiscussionHandoffTraceDisclosure';
import type {
  DiscussionHandoffDefaults,
  DiscussionHandoffLocalSnapshot,
  DiscussionHandoffPanelProps,
  DiscussionHandoffStage,
  DiscussionPlanHistoryEntry,
  DiscussionPlanLaunchRecord,
  DiscussionPlannedExecutionPayload,
} from './discussionHandoffTypes';
import {
  DiscussionLivePlanningInspector,
  type DiscussionPlanningProgress,
} from './DiscussionLivePlanningInspector';
import { PlanHistoryStrip, PlanRerunConfirmDialog } from './PlanExecutionHistoryUi';
import { useDiscussionHandoffState } from './useDiscussionHandoffState';

export type {
  DiscussionHandoffDefaults,
  DiscussionHandoffLocalSnapshot,
  DiscussionHandoffPanelProps,
  DiscussionHandoffStage,
  DiscussionPlanHistoryEntry,
  DiscussionPlanLaunchRecord,
  DiscussionPlannedExecutionPayload,
};

function HandoffPanelHeader(params: {
  readonly stage: DiscussionHandoffStage;
  readonly moderatorModel: string;
  readonly resolvedPlanTitle: string;
  readonly hasPlanningTrace: boolean;
  readonly traceEventCount: number;
  readonly traceDurationSeconds: string;
  readonly traceExpanded: boolean;
  readonly closeDisabled: boolean;
  readonly onToggleTrace: () => void;
  readonly onDismiss: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const titleKey =
    params.stage === 'planning_review'
      ? 'discussionOutcome.handoff.reviewTitle'
      : 'discussionOutcome.handoff.setupTitle';
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <PlanCheckIcon className="size-4 shrink-0 text-[var(--foreground)]" />
          <h3 className="text-sm font-bold tracking-tight text-[var(--foreground)]">{t(titleKey)}</h3>
          <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
            {t('discussionOutcome.handoff.recommendedDag')}
          </span>
          <span className="font-mono text-[11px] text-[var(--muted-foreground)]">{params.moderatorModel}</span>
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">{params.resolvedPlanTitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {params.hasPlanningTrace ? (
          <button
            type="button"
            data-testid="toggle-planning-trace-btn"
            aria-expanded={params.traceExpanded}
            onClick={params.onToggleTrace}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <ChevronRightIcon className={`size-3 shrink-0 transition-transform duration-150 ${params.traceExpanded ? 'rotate-90' : ''}`} />
            <AutoSparkIcon className="size-3 shrink-0 text-[var(--debate-lavender-accent)]" />
            <span className="tabular-nums">
              {t('discussionOutcome.handoff.traceToggle', { seconds: params.traceDurationSeconds, count: params.traceEventCount })}
            </span>
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t('discussionOutcome.handoff.closeAria')}
          disabled={params.closeDisabled}
          onClick={params.onDismiss}
          className="cursor-pointer rounded-full p-1.5 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          <CloseIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}

function buildFallbackRegenProgress(
  planDraft: DiscussionHandoffPanelProps['planDraft'],
  citedPaths: readonly string[],
  label: string,
): DiscussionPlanningProgress {
  return {
    startedAtMs: planDraft.generatedAtMs,
    elapsedMs: 0,
    moderatorModelId: planDraft.moderatorModel,
    moderatorModelName: planDraft.moderatorModel,
    effect: 'high',
    turnCount: 0,
    citedPaths,
    promptChars: 0,
    liveEvents: [],
    latestActionKind: 'thinking',
    latestActionLabel: label,
    latestDetail: null,
    latestReasoning: null,
    latestDraftPreview: null,
  };
}

function HandoffPanelBody(
  props: DiscussionHandoffPanelProps & { readonly modelCatalog: LoadedModelCatalogSnapshot },
): ReactElement {
  const { t } = useTranslation();
  const { modelCatalog } = props;
  const reduceMotion = useReducedMotion() === true;
  const h = useDiscussionHandoffState(props, modelCatalog);
  const { sessionId, planDraft, stage, regenerating, errorMessage, planningProgress, planningTrace } = props;
  const combinedError = h.launchError ?? errorMessage;
  const traceDurationSeconds = planningTrace
    ? (Math.max(0, planningTrace.durationMs) / 1000).toFixed(1)
    : '0.0';
  const regenProgress =
    planningProgress ??
    buildFallbackRegenProgress(planDraft, h.resolvedCitedPaths, t('discussionOutcome.handoff.regenPreparing'));
  const busy = h.launching || regenerating;
  const canLaunch =
    !h.launching &&
    h.editedPrompt.trim().length > 0 && h.pool.allowedBenchmarkModels.length > 0;

  return (
    <section
      aria-label={t('discussionOutcome.handoff.aria')}
      data-testid="discussion-handoff-panel"
      data-stage={stage}
      className="w-full space-y-4 border-t border-[var(--border)]/60 pt-5"
    >
      <div className="mx-auto w-full space-y-4 px-1 @xl:w-[92%]">
        <HandoffPanelHeader
          stage={stage}
          moderatorModel={planDraft.moderatorModel}
          resolvedPlanTitle={h.resolvedPlanTitle}
          hasPlanningTrace={Boolean(planningTrace)}
          traceEventCount={planningTrace ? planningTrace.liveEvents.length : 0}
          traceDurationSeconds={traceDurationSeconds}
          traceExpanded={h.traceExpanded}
          closeDisabled={busy}
          onToggleTrace={() => {
            const next = !h.traceExpanded;
            h.setTraceExpanded(next);
            h.emitSnapshot({ traceExpanded: next });
          }}
          onDismiss={props.onDismiss}
        />

        {props.planHistory !== undefined ? (
          <PlanHistoryStrip
            sessionId={sessionId} planHistory={props.planHistory} activePlanId={props.activePlanId ?? null}
            currentDraftGeneratedAtMs={planDraft.generatedAtMs} currentDraftTitle={planDraft.planTitle}
            executionStatusIndex={props.executionStatusIndex} disabled={busy}
            onSelectHistoryPlan={props.onSelectHistoryPlan}
          />
        ) : null}

        {planningTrace && h.traceExpanded ? (
          <DiscussionHandoffTraceDisclosure
            planningTrace={planningTrace} traceDurationSeconds={traceDurationSeconds}
            traceCitedPathsOpen={h.traceCitedPathsOpen}
            onToggleTraceCitedPaths={() => { h.setTraceCitedPathsOpen((prev) => !prev); }}
          />
        ) : null}

        {regenerating ? (
          <DiscussionLivePlanningInspector progress={regenProgress} onCancel={() => { props.onCancelPlanning?.(); }} embedded={true} />
        ) : null}

        {combinedError !== null ? (
          <div role="alert" className="flex items-start gap-2 border-l border-[var(--error)] pl-3 text-xs text-[var(--error)]">
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>{combinedError}</span>
          </div>
        ) : null}

        <AnimatePresence mode="wait" initial={false}>
          {stage === 'planning_review' ? (
            <DiscussionHandoffReviewStage
              sessionId={sessionId} planDraft={planDraft} resolvedPlanTitle={h.resolvedPlanTitle}
              resolvedCitedPaths={h.resolvedCitedPaths} editedPrompt={h.editedPrompt}
              planViewMode={h.planViewMode} citedPathsOpen={h.citedPathsOpen}
              additionalInstructions={h.additionalInstructions} regenerating={regenerating}
              reduceMotion={reduceMotion}
              onChangePlanViewMode={(mode) => {
                h.setPlanViewMode(mode);
                h.emitSnapshot({ planViewMode: mode });
              }}
              onChangeEditedPrompt={(next) => {
                h.setEditedPrompt(next);
                h.emitSnapshot({ editedPrompt: next });
              }}
              onToggleCitedPaths={() => { h.setCitedPathsOpen((prev) => !prev); }}
              onChangeAdditionalInstructions={(next) => {
                h.setAdditionalInstructions(next);
                h.emitSnapshot({ additionalInstructions: next });
              }}
              onRegeneratePlan={props.onRegeneratePlan} onPreviewCitedPath={props.onPreviewCitedPath}
              onOpenBlueprintInStudio={props.onOpenBlueprintInStudio}
              onApprovePlan={() => { props.onChangeStage('execution_setup'); }}
            />
          ) : (
            <DiscussionHandoffExecutionStage
              reduceMotion={reduceMotion} activeModelMode={h.dagModelMode}
              unavailableModes={h.pool.unavailableModes} activeAgentCount={h.dagAgentCount}
              launchableTeams={h.handoffTeams.launchable} selectedTeamId={h.handoffTeams.selected?.teamId ?? null}
              worktreeIsolated={h.worktreeIsolated} slotsExpanded={h.slotsExpanded}
              modelPoolExpanded={h.modelPoolExpanded} approvalMode={h.approvalMode}
              pendingFullAccessConfirm={h.pendingFullAccessConfirm} equippedSkillIds={h.equippedSkillIds}
              modelAvailability={props.modelAvailability} coordinatorModel={h.pool.dagCoordinatorModel}
              coordinatorEffect={h.pool.dagCoordinatorEffect} allowedModels={h.pool.allowedBenchmarkModels}
              unlockedPoolCount={h.pool.unlockedPoolCount} manualExclusionCount={h.dagExcludedModelIds.length}
              effectiveExcludedModelIds={h.pool.effectiveExcludedModelIds}
              lockedExcludedModelIds={h.pool.lockedExclusions} reconciledSlots={h.pool.reconciledSlots}
              allSlotsAuto={h.pool.allSlotsAuto} activeWorkspaceName={props.activeWorkspaceName}
              defaultProvider={modelCatalog.defaultModel.provider} execPromptViewMode={h.execPromptViewMode}
              editedPrompt={h.editedPrompt} launching={h.launching}
              canLaunch={canLaunch}
              onSelectModelMode={(mode) => { h.slotActions.handleSelectModelMode(mode, h.pool.unavailableExclusions); }}
              onChangeTeam={(nextTeamId) => {
                h.setSelectedTeamId(nextTeamId);
                h.emitSnapshot({ teamId: nextTeamId });
              }}
              onSelectAgentCount={h.slotActions.handleSelectAgentCount}
              onToggleWorktree={(next) => {
                h.setWorktreeIsolated(next);
                h.emitSnapshot({ worktreeIsolated: next });
              }}
              onToggleSlotsExpanded={() => {
                const next = !h.slotsExpanded;
                h.setSlotsExpanded(next);
                h.emitSnapshot({ slotsExpanded: next });
              }}
              onToggleModelPool={() => { h.setModelPoolExpanded((prev) => !prev); }}
              onSelectCoordinatorModel={h.slotActions.handleSelectCoordinatorModel}
              onSelectCoordinatorEffect={h.slotActions.handleSelectCoordinatorEffect}
              onCycleApproval={h.handleCycleApproval}
              onCancelFullAccess={() => { h.setPendingFullAccessConfirm(false); }}
              onConfirmFullAccess={() => {
                h.setPendingFullAccessConfirm(false);
                h.setApprovalMode('full_access');
                h.emitSnapshot({ approvalMode: 'full_access' });
              }}
              onRemoveSkill={(skillId) => {
                const nextSkills = h.equippedSkillIds.filter((id) => id !== skillId);
                h.setEquippedSkillIds(nextSkills);
                h.emitSnapshot({ equippedSkillIds: nextSkills });
              }}
              onToggleCoordinatorSubagents={h.slotActions.handleToggleCoordinatorSubagents}
              onToggleModel={h.slotActions.handleToggleExcludedModel}
              onToggleProviderModels={h.slotActions.handleToggleProviderModels}
              onAllowAllModels={h.slotActions.handleAllowAllModels}
              onToggleAutoAll={h.slotActions.handleToggleAutoAssignAllSlots}
              onToggleSlotAuto={h.slotActions.handleToggleSlotAutoMode}
              onChangeSlotRole={h.slotActions.handleUpdateSlotRole}
              onChangeSlotModel={h.slotActions.handleUpdateSlotModel}
              onChangeSlotEffect={h.slotActions.handleUpdateSlotEffect}
              onToggleSlotSubagents={h.slotActions.handleToggleSlotSubagents}
              onChangeExecPromptViewMode={h.setExecPromptViewMode}
              onChangeEditedPrompt={(next) => {
                h.setEditedPrompt(next);
                h.emitSnapshot({ editedPrompt: next });
              }}
              onBackToReview={() => { props.onChangeStage('planning_review'); }}
              onSubmitExecution={() => { void h.handleSubmitExecution(); }}
            />
          )}
        </AnimatePresence>
      </div>
      <PlanRerunConfirmDialog
        guard={h.pendingRerunGuard} busy={h.launching}
        onCancel={() => { h.setPendingRerunGuard(null); }}
        onConfirm={() => {
          const activeGuard = h.pendingRerunGuard;
          if (activeGuard !== null) void h.executePlannedLaunch(activeGuard);
        }}
      />
    </section>
  );
}

export function DiscussionHandoffPanel(props: DiscussionHandoffPanelProps): ReactElement {
  const modelCatalog = useModelCatalog();
  if (!modelCatalog.loaded) {
    return <ModelCatalogLoadingPlaceholder testId="discussion-handoff-catalog-loading" />;
  }
  return (
    <HandoffPanelBody
      key={`${props.sessionId}:${props.activePlanId ?? props.planDraft.planId ?? ''}:${String(props.planDraft.generatedAtMs)}`}
      {...props}
      modelCatalog={modelCatalog}
    />
  );
}
