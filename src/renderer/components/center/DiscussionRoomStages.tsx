import type { ReactElement } from 'react';
import { motion } from 'motion/react';
import { defaultDiscussionPersonaAssignmentsStore } from '../../stores/discussionPersonaAssignmentsStore';
import { DiscussionArenaView } from './DiscussionArenaView';
import type { DiscussionStepLiveTrace } from './DiscussionArenaLiveTraceCard';
import { DiscussionCouncilSetupView } from './DiscussionCouncilSetupView';
import { DiscussionHandoffPanel } from './DiscussionHandoffPanel';
import { DiscussionLongTermMemoryFlow } from './DiscussionLongTermMemoryFlow';
import {
  buildArenaIntegratedPanelProps,
  deriveDiscussionTitle,
  resolveStateStoppedByUser,
} from './discussionRoomStateHelpers';
import { DEFAULT_HANDOFF_DEFAULTS, type DiscussionRoomProps, type DiscussionState } from './discussionRoomTypes';
import { normalizeActiveEffects } from './discussionRoundtableSeats';
import { DiscussionSetupComposerBar } from './DiscussionSetupComposerBar';
import type { DiscussionResult, DiscussionTurn } from './runDiscussion';
import type { useDiscussionHandoffController } from './useDiscussionHandoffController';
import type { useDiscussionScheduleHandoff } from './useDiscussionScheduleHandoff';
import type { useDiscussionSessionSync } from './useDiscussionSessionSync';
import type { useDiscussionSetupState } from './useDiscussionSetupState';
import type { useDiscussionStreamController } from './useDiscussionStreamController';

export function DiscussionSetupStage(params: {
  readonly reduceMotion: boolean;
  readonly activeWorkspaceName: string | null;
  readonly activeWorkspacePath: string | null;
  readonly props: DiscussionRoomProps;
  readonly setup: ReturnType<typeof useDiscussionSetupState>;
  readonly stream: ReturnType<typeof useDiscussionStreamController>;
  readonly statusLineText: string;
  readonly canStart: boolean;
  readonly isSubmitting: boolean;
}): ReactElement {
  const { reduceMotion, activeWorkspaceName, activeWorkspacePath, props, setup, stream, statusLineText, canStart, isSubmitting } = params;
  return (
    <motion.div
      key="discussion-setup-stage"
      initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.985 }}
      transition={{ duration: reduceMotion ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <div className="codex-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-5 pb-4 sm:px-8">
        <div className="mx-auto w-full max-w-6xl 2xl:max-w-7xl">
          <DiscussionCouncilSetupView
            activeWorkspaceName={activeWorkspaceName} activeWorkspacePath={activeWorkspacePath ?? null}
            harness={setup.harness} harnessError={setup.harnessError} hasDiscussionClient={props.discussionClient !== undefined}
            selectedPresetId={setup.selectedPresetId} effectiveMaxRounds={setup.effectiveMaxRounds}
            enableWebSearch={setup.enableWebSearch} webSearchBurstKey={setup.webSearchBurstKey}
            enableUiMockups={setup.enableUiMockups} contextPreset={setup.contextPreset}
            contextBudgets={setup.harness?.contextBudgets ?? null} round1Mode={setup.round1Mode}
            onSelectRound1Mode={setup.setRound1Mode} onSelectContextPreset={setup.setContextPreset}
            commonSkillIds={setup.attachedSkillIds}
            onSelectPreset={(presetId, defaultMaxRounds) => {
              setup.setSelectedPresetId(presetId);
              setup.setSelectedMaxRoundsOverride(defaultMaxRounds);
            }}
            onSelectMaxRounds={setup.setSelectedMaxRoundsOverride}
            onToggleWebSearch={() => {
              setup.setEnableWebSearch((prev) => !prev);
              setup.setWebSearchBurstKey((prev) => prev + 1);
            }}
            onToggleUiMockups={() => { setup.setEnableUiMockups((prev) => !prev); }}
            onRetryHarness={() => { setup.setHarnessReloadNonce((prev) => prev + 1); }}
            hasKnownAvailability={setup.hasKnownAvailability} quotaSummaries={setup.quotaSummaries}
            quotaBusy={props.quotaUsage?.busy === true} hasBlockedSeats={setup.hasBlockedSeats}
            onAutoReplaceBlockedSeats={setup.handleAutoReplaceBlockedSeats} onRefreshAvailability={props.onRefreshAvailability}
            triadPersonas={setup.triadPersonas} selectedTriadPersonaId={setup.selectedTriadPersonaId}
            onApplyTriadPersona={setup.handleApplyTriadPersona} onUpsertPersona={props.onUpsertPersona}
            onDeletePersona={setup.handleDeletePackFromSetup} onOpenPersonaSettings={props.onOpenPersonaSettings}
            moderatorPrompts={setup.effectiveModeratorPrompts} selectedModeratorPromptId={setup.selectedModeratorPromptId}
            onSelectModeratorPrompt={(promptId) => { defaultDiscussionPersonaAssignmentsStore.setModeratorSystemPrompt(promptId); }}
            moderatorSkillIds={setup.moderatorSkillIds} onChangeModeratorSkills={setup.handleChangeModeratorSkills}
            seatASkills={setup.debaterSkills.a} seatBSkills={setup.debaterSkills.b} seatCSkills={setup.debaterSkills.c}
            seatDSkills={setup.debaterSkills.d} seatESkills={setup.debaterSkills.e}
            onChangeCoreSeatSkills={setup.handleChangeCoreSeatSkills} commonSkillCount={setup.attachedSkillIds.length}
            availableSkills={props.skills ?? []} skillPackages={props.skillPackages ?? []} personas={setup.effectivePersonas}
            moderatorPersonaId={setup.selectedPersonaIds.moderator} seatAPersonaId={setup.selectedPersonaIds.a}
            seatBPersonaId={setup.selectedPersonaIds.b} seatCPersonaId={setup.selectedPersonaIds.c ?? null}
            seatDPersonaId={setup.selectedPersonaIds.d ?? null} seatEPersonaId={setup.selectedPersonaIds.e ?? null}
            onChangeCoreSeatPersona={setup.handleChangeCoreSeatPersona}
            onAddDebaterSeat={setup.handleAddDebaterSeat} onRemoveDebaterSeat={setup.handleRemoveDebaterSeat}
            models={setup.models} effects={setup.effects} seatProfileIds={setup.seatProfileIds}
            profiles={props.profiles ?? []} assistants={setup.assistants} availabilityMap={setup.resolvedAvailabilityMap}
            onSelectSeatProfile={setup.handleSelectSeatProfile} onChangeSeatModel={setup.handleChangeSeatModel}
            onChangeSeatEffect={setup.handleChangeSeatEffect}
            onChangeSeatAssistantCount={setup.handleChangeSeatAssistantCount}
            onChangeSeatAssistantModel={setup.handleChangeSeatAssistantModel}
            onChangeSeatAssistantEffect={setup.handleChangeSeatAssistantEffect}
            onChangeSeatAssistantSkills={setup.handleChangeSeatAssistantSkills}
          />
        </div>
      </div>
      <DiscussionSetupComposerBar
        skillPickerContainerRef={setup.skillPickerContainerRef} goalInputRef={setup.goalInput}
        starterImageInputRef={setup.starterImageInputRef} starterImages={setup.starterImages}
        starterPastedDocs={setup.starterPastedDocs} goal={setup.goal} onChangeGoal={setup.setGoal}
        onKeyDown={stream.handleComposerKeyDown} onSubmit={() => { void stream.startDiscussion(); }}
        skillPopoverOpen={setup.skillPopoverOpen}
        onToggleSkillPopover={() => { setup.setSkillPopoverManualOpen((prev) => !prev); }}
        onCloseSkillPopover={() => { setup.setSkillPopoverManualOpen(false); }}
        matchingPackages={setup.matchingPackages} matchingSkills={setup.matchingSkills}
        attachedSkillIds={setup.attachedSkillIds} onAttachSkillPackage={setup.attachSkillPackage}
        onAttachSkillId={setup.attachSkillId} onRemoveSkillId={setup.removeSkillId}
        enableUiMockups={setup.enableUiMockups}
        onToggleUiMockups={() => { setup.setEnableUiMockups((prev) => !prev); }}
        hasBlockedSeats={setup.hasBlockedSeats} statusLineText={statusLineText}
        canStart={canStart} isSubmitting={isSubmitting}
      />
    </motion.div>
  );
}

type ActiveDiscussionState = Exclude<DiscussionState, { readonly kind: 'idle' }>;

interface ArenaStageParams {
  readonly reduceMotion: boolean;
  readonly state: ActiveDiscussionState;
  readonly running: boolean;
  readonly allTurns: readonly DiscussionTurn[];
  readonly conclusion: DiscussionTurn | undefined;
  readonly result: DiscussionResult | null;
  readonly totalElapsedLabel: string;
  readonly activeStepElapsedLabel: string;
  readonly liveTracesByStep: ReadonlyMap<number, DiscussionStepLiveTrace>;
  readonly copyMessage: string;
  readonly effectiveWorkspaceName: string | null;
  readonly trimmedWorkspacePath: string;
  readonly props: DiscussionRoomProps;
  readonly setup: ReturnType<typeof useDiscussionSetupState>;
  readonly sync: ReturnType<typeof useDiscussionSessionSync>;
  readonly handoff: ReturnType<typeof useDiscussionHandoffController>;
  readonly stream: ReturnType<typeof useDiscussionStreamController>;
  readonly scheduleHandoff: ReturnType<typeof useDiscussionScheduleHandoff>;
  readonly onBackToSetup: () => void;
}

function resolveArenaStatus(state: ActiveDiscussionState): 'running' | 'completed' | 'partial' | 'unavailable' {
  if (state.kind === 'running') return 'running';
  if (state.kind === 'unavailable') return 'unavailable';
  return state.result.status === 'completed' ? 'completed' : 'partial';
}

function resolveArenaScrollTarget(params: ArenaStageParams) {
  if (params.sync.scrollTargetRequest !== null) return params.sync.scrollTargetRequest;
  const seq = params.props.focusTurnSeq;
  if (seq !== null && seq !== undefined && seq >= 1) {
    return { turnSeq: seq, nonce: params.props.focusTurnNonce ?? 0 };
  }
  return null;
}

function buildArenaOptionalCallbacks(params: ArenaStageParams) {
  const client = params.props.discussionClient;
  const { handoff, stream } = params;
  const canPlan = client?.planHandoff !== undefined || client?.streamPlanHandoff !== undefined;
  const canResume = client?.resumeSession !== undefined;
  const canFork = client?.forkSession !== undefined;
  const canAdr = client?.createAdrDraft !== undefined;
  return {
    onSubmitExtensionDecision: client?.submitExtensionDecision !== undefined ? stream.handleSubmitExtensionDecision : undefined,
    onUploadMedia: client?.uploadConsoleMedia,
    onResumeDiscussion: canResume ? stream.handleResumeDiscussion : undefined,
    onResumeMultiparty: canResume ? stream.handleResumeMultiparty : undefined,
    onForkWithCurrentPromptBundle: canFork ? stream.handleForkWithCurrentPromptBundle : undefined,
    onOpenForkModal: canFork ? (upToTurnSeq: number) => {
      stream.setForkError(null);
      stream.setForkTargetTurnSeq(upToTurnSeq);
    } : undefined,
    onRequestPlanHandoff: canPlan ? () => { void handoff.handleRequestPlanHandoff(); } : undefined,
    onRequestAdrDraft: canAdr ? () => { void handoff.handleRequestAdrDraft(); } : undefined,
  };
}

function DiscussionArenaHandoffSlot(params: ArenaStageParams): ReactElement | null {
  const { state, effectiveWorkspaceName, trimmedWorkspacePath, props, setup, sync, handoff } = params;
  const sessionId = sync.stateSessionId;
  if (handoff.planDraft === null || sessionId === null) return null;
  const canPreviewPath = props.discussionClient?.readSourceSnippet !== undefined && trimmedWorkspacePath.length > 0;
  return (
    <DiscussionHandoffPanel
      sessionId={sessionId} planDraft={handoff.planDraft}
      activePlanId={handoff.activePlanId ?? handoff.planDraft.planId ?? null}
      planHistory={sync.stateV2?.planHistory ?? []} executionStatusIndex={props.planExecutionStatusIndex}
      onSelectHistoryPlan={(planId) => { handoff.handleSelectHistoryPlan(sessionId, planId); }}
      stage={handoff.handoffStage} regenerating={handoff.planningBusy} errorMessage={handoff.handoffError}
      activeWorkspaceName={effectiveWorkspaceName} attachedSkillIds={state.request.attachedSkills ?? setup.attachedSkillIds}
      modelAvailability={setup.resolvedAvailabilityMap} defaults={props.handoffDefaults ?? DEFAULT_HANDOFF_DEFAULTS}
      organizationTeams={props.organizationTeams ?? []} planningProgress={handoff.planningProgress}
      planningTrace={handoff.planningTrace} persistedState={handoff.handoffLocalSnapshot}
      onPersistedStateChange={handoff.setHandoffLocalSnapshot} onCancelPlanning={handoff.handleCancelPlanHandoff}
      onChangeStage={handoff.setHandoffStage} onRegeneratePlan={handoff.handleRequestPlanHandoff}
      onPreviewCitedPath={canPreviewPath ? (relativePath) => { void handoff.openSourceSnippetPreview({ targetLabel: relativePath, relativePath, startLine: null, endLine: null }); } : undefined}
      onLaunchPlannedExecution={async (payload) => { await props.onLaunchPlannedExecution?.(payload); }}
      onOpenBlueprintInStudio={props.onOpenBlueprintInStudio}
      onDismiss={() => { handoff.handleDismissPlanHandoff(sessionId); }}
    />
  );
}

function DiscussionArenaMemorySlot(params: ArenaStageParams): ReactElement {
  const { state, running, setup, sync, handoff, props } = params;
  const canAdr = props.discussionClient?.createAdrDraft !== undefined;
  return (
    <DiscussionLongTermMemoryFlow
      moderatorModelName={state.request.models.moderator.displayName}
      moderatorEffect={state.request.effects?.moderator ?? state.request.models.moderator.defaultEffect}
      adrDraftBusy={handoff.adrDraftBusy} adrCommitBusy={handoff.adrCommitBusy} adrDraft={handoff.adrDraft}
      adrReceipt={sync.stateV2?.adrReceipt ?? null} adrError={handoff.adrError}
      canRun={!running && canAdr && setup.harnessError === null}
      persistedEdits={handoff.adrDraftEdits} onPersistedEditsChange={handoff.setAdrDraftEdits}
      onRequestDraft={() => { void handoff.handleRequestAdrDraft(); }}
      onCancelDraft={handoff.handleCancelAdrDraft} onApproveCommit={handoff.handleApproveAdr}
    />
  );
}

function resolveV2Meta(
  v2: ArenaStageParams['sync']['stateV2'],
  result: DiscussionResult | null,
) {
  return {
    branchLabel: v2?.branchLabel ?? null,
    origin: v2?.origin ?? null,
    forkedFromTurnSeq: v2?.forkedFromTurnSeq ?? null,
    quotaExhaustedRole: v2?.quotaExhaustedRole ?? result?.quotaExhaustedRole ?? null,
    adrReceipt: v2?.adrReceipt ?? null,
    latestCompletion: v2?.latestCompletion ?? null,
    pendingExtension: v2?.pendingExtension ?? null,
    lastInterventionReceipt: v2?.lastInterventionReceipt ?? null,
    appliedPersonas: v2?.appliedPersonas,
  };
}

function resolveArenaMetaFields(params: ArenaStageParams) {
  const { state, result, sync, setup } = params;
  return {
    ...resolveV2Meta(sync.stateV2, result),
    liveEvents: state.kind === 'running' ? state.liveEvents : [],
    unavailableMessage: state.kind === 'unavailable' ? state.message : null,
    attachedSkillIds: state.request.attachedSkills ?? setup.attachedSkillIds,
    contextPreset: state.request.contextPreset ?? setup.contextPreset,
  };
}

export function DiscussionArenaStage(params: ArenaStageParams): ReactElement {
  const { reduceMotion, state, running, allTurns, conclusion, result, props, setup, sync, handoff, stream, scheduleHandoff } = params;
  const meta = resolveArenaMetaFields(params);
  const optionalCallbacks = buildArenaOptionalCallbacks(params);
  const integrated = buildArenaIntegratedPanelProps({
    requestMaxRounds: state.request.maxRounds, effectiveMaxRounds: setup.effectiveMaxRounds,
    trimmedWorkspacePath: params.trimmedWorkspacePath, contextPreset: meta.contextPreset,
    contextBudgets: setup.harness?.contextBudgets ?? null, stateV2: sync.stateV2,
    discussionClient: props.discussionClient, onCreateCompaction: props.onCreateCompaction,
    onOpenCitationPreview: props.onOpenCitationPreview,
    fallbackOpenPreview: (p) => { void handoff.openSourceSnippetPreview(p); },
  });
  const handoffSection = DiscussionArenaHandoffSlot(params) ?? undefined;
  const memorySection = DiscussionArenaMemorySlot(params);

  return (
    <motion.div
      key="discussion-arena-stage"
      initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.99 }}
      transition={{ duration: reduceMotion ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <DiscussionArenaView
        sessionId={sync.stateSessionId} sessionTitle={deriveDiscussionTitle(state.request.goal)}
        sessionStatus={resolveArenaStatus(state)} goal={state.request.goal}
        activeWorkspaceName={params.effectiveWorkspaceName} attachedSkillIds={meta.attachedSkillIds}
        models={state.request.models} effects={normalizeActiveEffects(state.request.models, state.request.effects)}
        assistants={state.request.assistants} appliedPersonas={meta.appliedPersonas}
        origin={meta.origin} branchLabel={meta.branchLabel} forkedFromTurnSeq={meta.forkedFromTurnSeq}
        quotaExhaustedRole={meta.quotaExhaustedRole} adrReceipt={meta.adrReceipt}
        allSessions={props.allSessions} compactionBusy={props.compactionBusy === true}
        externalRightTabRequest={props.externalRightTabRequest ?? null}
        {...scheduleHandoff.arenaProps} {...integrated}
        running={running} steps={state.steps} activeStep={sync.stateActiveStep} activeSteps={sync.stateActiveSteps}
        liveEvents={meta.liveEvents} liveTracesByStep={params.liveTracesByStep}
        turns={allTurns} conclusion={conclusion} result={result}
        unavailableMessage={meta.unavailableMessage} stoppedByUser={resolveStateStoppedByUser(state)}
        requestId={state.request.requestId} totalElapsedLabel={params.totalElapsedLabel}
        activeStepElapsedLabel={params.activeStepElapsedLabel}
        queuedInterventionCount={sync.queuedInterventionCount} copyMessage={params.copyMessage}
        canRun={props.discussionClient !== undefined && setup.harnessError === null}
        availabilityMap={setup.resolvedAvailabilityMap} resumeBusy={stream.resumeBusy}
        stopBusy={stream.stopBusy} stopError={stream.stopError} planningBusy={handoff.planningBusy}
        planningProgress={handoff.planningProgress} adrDraftBusy={handoff.adrDraftBusy}
        adrCommitBusy={handoff.adrCommitBusy} hasPlanDraft={handoff.planDraft !== null}
        hasAdrDraft={handoff.adrDraft !== null} handoffError={handoff.handoffError}
        postConclusionMode={handoff.postConclusionMode ?? (scheduleHandoff.arenaProps.hasScheduleContent ? 'schedule' : null)} onSelectPostConclusionMode={handoff.setPostConclusionMode}
        latestCompletion={meta.latestCompletion} pendingExtension={meta.pendingExtension}
        extensionDecisionBusy={stream.extensionDecisionBusy} lastInterventionReceipt={meta.lastInterventionReceipt}
        scrollTargetRequest={resolveArenaScrollTarget(params)}
        handoffSection={handoffSection} memorySection={memorySection}
        onBackToSetup={params.onBackToSetup}
        onStopDiscussion={stream.stopDiscussion} onRestartDiscussion={() => { void stream.startDiscussion(); }}
        onSubmitIntervention={stream.handleSubmitHumanIntervention}
        multiparty={sync.stateV2} incompatibleResumeError={stream.incompatibleResumeError}
        forkBusy={stream.forkBusy} onCancelPlanHandoff={handoff.handleCancelPlanHandoff}
        onOpenSourcesSidebar={props.onOpenSourcesSidebar} onSelectSession={props.onSelectSession}
        {...optionalCallbacks}
      />
    </motion.div>
  );
}
