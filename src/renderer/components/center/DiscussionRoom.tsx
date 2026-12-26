import { memo, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactElement } from 'react';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { formatNativeEffectTitle, useModelCatalog, type ModelCatalogSnapshot } from '../../config/modelCatalog';
import { ModelCatalogLoadingPlaceholder } from '../common/ModelCatalogLoadingPlaceholder';
import {
  type DiscussionHandoffDefaults,
  type DiscussionHandoffStage,
  type DiscussionPlannedExecutionPayload,
} from './DiscussionHandoffPanel';
import { DiscussionForkModal, DiscussionSourcePreviewDrawer } from './DiscussionModals';
import { collectAvailablePhaseIds } from './discussionMultipartyConfig';
import {
  formatDurationClock,
  resolveLiveTracesByStep,
} from './discussionRoomStateHelpers';
import {
  DEFAULT_HANDOFF_DEFAULTS,
  type DiscussionRoomHandle,
  type DiscussionRoomProps,
  type DiscussionState,
} from './discussionRoomTypes';
import { getActiveDebaterRoles } from './discussionRoundtableSeats';
import type { DiscussionSessionSnapshot } from './discussionSessionTypes';
import { resolveEffectiveDiscussionStartedAtMs } from './discussionStopHelpers';
import { DiscussionArenaStage, DiscussionSetupStage } from './DiscussionRoomStages';
import type {
  DiscussionActiveStep,
  DiscussionParticipantRole,
  DiscussionRequest,
  DiscussionResult,
  DiscussionRole,
  DiscussionRoomClient,
  DiscussionStepSpec,
  DiscussionTurn,
} from './runDiscussion';
import { useDiscussionHandoffController } from './useDiscussionHandoffController';
import { useDiscussionScheduleHandoff } from './useDiscussionScheduleHandoff';
import { useDiscussionSessionSync } from './useDiscussionSessionSync';
import { useDiscussionSetupState } from './useDiscussionSetupState';
import { useDiscussionStreamController } from './useDiscussionStreamController';

export type {
  DiscussionActiveStep,
  DiscussionHandoffDefaults,
  DiscussionHandoffStage,
  DiscussionParticipantRole,
  DiscussionPlannedExecutionPayload,
  DiscussionRequest,
  DiscussionResult,
  DiscussionRole,
  DiscussionRoomClient,
  DiscussionRoomHandle,
  DiscussionRoomProps,
  DiscussionSessionSnapshot,
  DiscussionStepSpec,
  DiscussionTurn,
};

function resolveRoomWorkspaceContext(state: DiscussionState, props: DiscussionRoomProps): {
  readonly effectiveWorkspacePath: string | null;
  readonly effectiveWorkspaceName: string | null;
  readonly trimmedWorkspacePath: string;
} {
  const basePath = props.activeWorkspacePath ?? null;
  const baseName = props.activeWorkspaceName ?? null;
  const effectiveWorkspacePath = state.kind === 'idle' ? basePath : (state.request.workspacePath ?? basePath);
  const effectiveWorkspaceName = state.kind === 'idle' ? baseName : (state.request.workspaceName ?? baseName);
  return {
    effectiveWorkspacePath,
    effectiveWorkspaceName,
    trimmedWorkspacePath: effectiveWorkspacePath?.trim() ?? '',
  };
}

function resolveRoomDerivedSummary(params: {
  readonly state: DiscussionState;
  readonly result: DiscussionResult | null;
  readonly allTurns: readonly DiscussionTurn[];
  readonly latestCompletionTurnSeq: number | null;
  readonly nowMs: number;
}): {
  readonly conclusion: DiscussionTurn | undefined;
  readonly totalElapsedLabel: string;
  readonly activeStepElapsedLabel: string;
} {
  const { state, result, allTurns, latestCompletionTurnSeq, nowMs } = params;
  const authoritative =
    latestCompletionTurnSeq !== null
      ? allTurns.find((turn) => turn.turnSeq === latestCompletionTurnSeq)
      : undefined;
  const lastTurn = result?.turns.at(-1);
  const fallbackConclusion =
    result?.status === 'completed' && lastTurn?.role === 'moderator' ? lastTurn : undefined;
  const conclusion = state.kind === 'running' ? undefined : (authoritative ?? fallbackConclusion);
  if (state.kind !== 'running') {
    return { conclusion, totalElapsedLabel: '00:00', activeStepElapsedLabel: '00:00' };
  }
  const effectiveStart = resolveEffectiveDiscussionStartedAtMs(
    state.startedAtMs,
    state.stepStartedAtMs,
    state.stepStartedAtMs,
  );
  return {
    conclusion,
    totalElapsedLabel: formatDurationClock(nowMs - effectiveStart),
    activeStepElapsedLabel: formatDurationClock(nowMs - state.stepStartedAtMs),
  };
}

function resolveRoomStatusLine(params: {
  readonly copyMessage: string;
  readonly state: DiscussionState;
  readonly setup: ReturnType<typeof useDiscussionSetupState>;
  readonly hasClient: boolean;
  readonly unavailableBadgeText: string;
  readonly rosterSummaryText: string;
  readonly gatewayRequiredText: string;
  readonly blockedSummaryText: (seats: string) => string;
}): string {
  const { copyMessage, state, setup, hasClient, unavailableBadgeText, rosterSummaryText, gatewayRequiredText, blockedSummaryText } = params;
  if (copyMessage.length > 0) return copyMessage;
  if (setup.blockedSeats.length > 0) {
    const seats = setup.blockedSeats
      .map((item) => `${item.label} ${item.model.displayName} · ${item.availability.badgeLabel ?? unavailableBadgeText}`)
      .join(', ');
    return blockedSummaryText(seats);
  }
  if (!hasClient) return gatewayRequiredText;
  if (setup.harnessError !== null) return setup.harnessError;
  if (state.kind === 'idle' && state.notice !== undefined) return state.notice;
  return rosterSummaryText;
}

function computeCanStartDiscussion(
  catalog: ModelCatalogSnapshot,
  setup: ReturnType<typeof useDiscussionSetupState>,
  hasClient: boolean,
  isSubmitting: boolean,
): boolean {
  const hasPrompt =
    setup.goal.trim().length > 0 ||
    setup.starterImages.items.length > 0 ||
    setup.starterPastedDocs.items.length > 0;
  return catalog.loaded && hasPrompt && !setup.hasBlockedSeats && hasClient && setup.harnessError === null && !isSubmitting;
}

function useRoomWiring(props: DiscussionRoomProps, modelCatalog: ModelCatalogSnapshot) {
  const [state, setState] = useState<DiscussionState>({ kind: 'idle' });
  const [copyMessage, setCopyMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const handoffBridgeRef = useRef<{
    clearDismissed: () => void;
    onSnapshotPlanDraft: (
      draft: Parameters<ReturnType<typeof useDiscussionHandoffController>['onSnapshotPlanDraft']>[0],
      planId: string,
      trace: Parameters<ReturnType<typeof useDiscussionHandoffController>['onSnapshotPlanDraft']>[2],
    ) => void;
  }>({ clearDismissed: () => {}, onSnapshotPlanDraft: () => {} });
  const planHandoffRegistryBridgeRef = useRef<ReturnType<typeof useDiscussionHandoffController>['planHandoffRegistryRef']['current'] | null>(null);
  const planDraftBridgeRef = useRef<ReturnType<typeof useDiscussionHandoffController>['planDraftRef']['current']>(null);
  const dismissedPlanBridgeRef = useRef<string | null>(null);
  const handoffErrorBridgeRef = useRef<string | null>(null);
  const streamResetRef = useRef<() => void>(() => {});

  const running = state.kind === 'running';
  const result = state.kind === 'result' ? state.result : null;
  const allTurns = useMemo(() => (state.kind === 'running' ? state.turns : (result?.turns ?? [])), [state, result]);
  const ws = resolveRoomWorkspaceContext(state, props);

  const setup = useDiscussionSetupState({
    active: props.active, isIdle: state.kind === 'idle', isArenaMode: state.kind !== 'idle', isSubmitting, modelCatalog,
    modelAvailability: props.modelAvailability, quotaUsage: props.quotaUsage, cliSettings: props.cliSettings ?? null,
    discussionClient: props.discussionClient, discussionPersonas: props.discussionPersonas,
    moderatorSystemPrompts: props.moderatorSystemPrompts, onDeletePersona: props.onDeletePersona,
    profiles: props.profiles ?? [], skills: props.skills ?? [], skillPackages: props.skillPackages ?? [],
  });

  const sync = useDiscussionSessionSync({
    state, setState, modelCatalog, discussionClient: props.discussionClient, onSessionChange: props.onSessionChange,
    planHandoffRegistryRef: { get current() { return planHandoffRegistryBridgeRef.current ?? handoff.planHandoffRegistryRef.current; } },
    planDraftRef: { get current() { return planDraftBridgeRef.current; } },
    dismissedPlanSessionRef: { get current() { return dismissedPlanBridgeRef.current; } },
    onClearDismissedPlanSession: () => { handoffBridgeRef.current.clearDismissed(); },
    handoffErrorRef: { get current() { return handoffErrorBridgeRef.current; } },
    setContextPreset: setup.setContextPreset, setCopyMessage,
    onSnapshotPlanDraft: (draft, planId, trace) => { handoffBridgeRef.current.onSnapshotPlanDraft(draft, planId, trace); },
  });

  const handoff = useDiscussionHandoffController({
    state, setState, activeSessionIdRef: sync.activeSessionIdRef, activeSessionMetaRef: sync.activeSessionMetaRef,
    onUpdateAdrReceipt: sync.updateAdrReceiptMeta, onUpdatePlanHistory: sync.updatePlanHistoryMeta,
    setCopyMessage, models: setup.models, effects: setup.effects, allTurns,
    effectiveWorkspaceName: ws.effectiveWorkspaceName, trimmedWorkspacePath: ws.trimmedWorkspacePath,
    discussionClient: props.discussionClient,
  });

  useEffect(() => {
    handoffBridgeRef.current = { clearDismissed: handoff.clearDismissedPlanSession, onSnapshotPlanDraft: handoff.onSnapshotPlanDraft };
    planHandoffRegistryBridgeRef.current = handoff.planHandoffRegistryRef.current;
    planDraftBridgeRef.current = handoff.planDraftRef.current;
    dismissedPlanBridgeRef.current = handoff.dismissedPlanSessionRef.current;
    handoffErrorBridgeRef.current = handoff.handoffErrorRef.current;
  });

  const resetAllOverlays = (): void => {
    handoff.resetHandoffOverlays();
    streamResetRef.current();
    sync.setScrollTargetRequest(null);
  };

  const stream = useDiscussionStreamController({
    state, setState, activeSessionIdRef: sync.activeSessionIdRef,
    activeStreamSessionRef: sync.activeStreamSessionRef,
    prepareForNewRequest: sync.prepareForNewRequest, isPendingRequest: sync.isPendingRequest,
    clearPendingRequest: sync.clearPendingRequest, markSessionTransition: sync.markSessionTransition,
    detachViewerStream: sync.detachViewerStream, applySessionSnapshot: sync.applySessionSnapshot,
    attachStream: sync.attachStream, setNowMs: sync.setNowMs, setCopyMessage, setIsSubmitting,
    onResetOverlays: resetAllOverlays,
    discussionClient: props.discussionClient, harness: setup.harness, harnessError: setup.harnessError,
    hasBlockedSeats: setup.hasBlockedSeats, goal: setup.goal, models: setup.models, setModels: setup.setModels,
    effects: setup.effects, setEffects: setup.setEffects, assistants: setup.assistants,
    moderatorSkillIds: setup.moderatorSkillIds, debaterSkills: setup.debaterSkills,
    round1Mode: setup.round1Mode, selectedModeratorPromptId: setup.selectedModeratorPromptId,
    selectedPersonaIds: setup.selectedPersonaIds, selectedTriadPersonaId: setup.selectedTriadPersonaId,
    enableWebSearch: setup.enableWebSearch, enableUiMockups: setup.enableUiMockups,
    contextPreset: setup.contextPreset, selectedPresetId: setup.selectedPresetId,
    effectiveMaxRounds: setup.effectiveMaxRounds, attachedSkillIds: setup.attachedSkillIds,
    activeWorkspaceId: props.activeWorkspaceId ?? null, activeWorkspaceName: props.activeWorkspaceName ?? null,
    activeWorkspacePath: props.activeWorkspacePath ?? null, allTurns,
    starterImages: setup.starterImages, starterPastedDocs: setup.starterPastedDocs,
    skillPopoverOpen: setup.skillPopoverOpen, setSkillPopoverManualOpen: setup.setSkillPopoverManualOpen,
  });
  useEffect(() => { streamResetRef.current = stream.resetStreamOverlays; }, [stream.resetStreamOverlays]);

  return { state, setState, copyMessage, setCopyMessage, isSubmitting, running, result, allTurns, ws, setup, sync, handoff, stream, resetAllOverlays };
}

function DiscussionRoomImpl(props: DiscussionRoomProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const reduceMotion = useReducedMotion() === true;
  const r = useRoomWiring(props, modelCatalog);
  const newSessionNonce = props.newSessionNonce ?? 0;
  const lastSessionNonceRef = useRef(newSessionNonce);

  const resetForNewSessionRef = useRef<() => void>(() => {});
  useEffect(() => {
    resetForNewSessionRef.current = () => {
      r.sync.clearSessionTracking(true);
      r.resetAllOverlays();
      r.sync.setQueuedInterventionCount(0);
      r.setCopyMessage('');
      r.setup.resetSetupForNewSession();
      r.setState({ kind: 'idle' });
    };
  });
  useEffect(() => {
    if (newSessionNonce === lastSessionNonceRef.current) return;
    lastSessionNonceRef.current = newSessionNonce;
    resetForNewSessionRef.current();
  }, [newSessionNonce]);

  useImperativeHandle(props.controllerRef, () => ({
    scrollToTurnSeq: r.sync.scrollToTurnSeq,
    updateCompactions: r.sync.updateCompactions,
    triggerAdrDraft: (): void => {
      r.handoff.setPostConclusionMode('memory');
      if (r.handoff.adrDraft === null) void r.handoff.handleRequestAdrDraft();
    },
    openCitationPreview: (params): void => { void r.handoff.openSourceSnippetPreview(params); },
    restoreSession: (session: DiscussionSessionSnapshot): void => {
      r.sync.restoreSession({
        session, harness: r.setup.harness, onResetOverlays: r.resetAllOverlays,
        onApplyRestoredPlan: r.handoff.applyRestoredPlanViewState,
        onApplySetupFromSession: r.setup.applySetupFromSession,
      });
    },
  }));

  const scheduleHandoff = useDiscussionScheduleHandoff({
    sessionId: r.sync.stateSessionId, running: r.running, stateRequest: r.sync.stateRequest, fallbackModels: r.setup.models,
    activeWorkspaceId: props.activeWorkspaceId ?? null, activeWorkspaceName: props.activeWorkspaceName ?? null,
    activeWorkspacePath: props.activeWorkspacePath ?? null, activeWorkspaceScope: props.activeWorkspaceScope ?? null,
    organizationTeams: props.organizationTeams ?? [], handoffDefaults: props.handoffDefaults ?? DEFAULT_HANDOFF_DEFAULTS,
    scheduleDefaultSelection: props.scheduleDefaultSelection, discussionClient: props.discussionClient,
    onCreateSchedule: props.onCreateSchedule, onOpenScheduledView: props.onOpenScheduledView,
  });

  const latestCompletionTurnSeq =
    r.state.kind !== 'idle' && r.state.v2?.latestCompletion
      ? r.state.v2.latestCompletion.conclusionTurnSeq
      : null;
  const derived = resolveRoomDerivedSummary({ state: r.state, result: r.result, allTurns: r.allTurns, latestCompletionTurnSeq, nowMs: r.sync.nowMs });
  const liveTracesByStep = useMemo(() => resolveLiveTracesByStep(r.state), [r.state]);
  const hasClient = props.discussionClient !== undefined;
  const statusLineText = resolveRoomStatusLine({
    copyMessage: r.copyMessage,
    state: r.state,
    setup: r.setup,
    hasClient,
    unavailableBadgeText: t('discussionRoom.room.unavailableBadge'),
    gatewayRequiredText: t('discussionRoom.room.gatewayRequired'),
    blockedSummaryText: (seats) => t('discussionRoom.room.blockedSummary', { seats }),
    rosterSummaryText: t('discussionRoom.room.rosterSummary', {
      debaters: String(getActiveDebaterRoles(r.setup.models).length),
      model: r.setup.models.moderator.displayName,
      effect: formatNativeEffectTitle(r.setup.effects.moderator),
    }),
  });
  const canStart = computeCanStartDiscussion(modelCatalog, r.setup, hasClient, r.isSubmitting);
  const wsName = props.activeWorkspaceName ?? null;
  const wsPath = props.activeWorkspacePath ?? null;
  const handleBackToSetup = (): void => {
    if (r.running) return;
    r.sync.clearSessionTracking(false);
    r.resetAllOverlays(); r.setState({ kind: 'idle' }); r.setCopyMessage('');
    props.onClearActiveSession?.(); r.setup.focusGoalInput();
  };
  const handleCloseFork = (): void => {
    if (r.stream.forkBusy) return;
    r.stream.setForkTargetTurnSeq(null); r.stream.setForkError(null);
  };

  return (
    <section
      aria-label={t('discussionRoom.room.ariaLabel')} hidden={!props.active}
      data-testid="discussion-stage-container" data-centered={r.state.kind === 'idle' ? 'true' : 'false'}
      className={`${props.active ? 'flex' : 'hidden'} @container min-h-0 flex-1 flex-col overflow-hidden bg-[var(--background)]`}
    >
      <AnimatePresence mode="wait" initial={false}>
        {r.state.kind === 'idle' ? (
          <DiscussionSetupStage
            reduceMotion={reduceMotion} activeWorkspaceName={wsName}
            activeWorkspacePath={wsPath} props={props} setup={r.setup}
            stream={r.stream} statusLineText={statusLineText} canStart={canStart} isSubmitting={r.isSubmitting}
          />
        ) : (
          <DiscussionArenaStage
            reduceMotion={reduceMotion} state={r.state} running={r.running} allTurns={r.allTurns}
            conclusion={derived.conclusion} result={r.result}
            totalElapsedLabel={derived.totalElapsedLabel} activeStepElapsedLabel={derived.activeStepElapsedLabel}
            liveTracesByStep={liveTracesByStep} copyMessage={r.copyMessage}
            effectiveWorkspaceName={r.ws.effectiveWorkspaceName} trimmedWorkspacePath={r.ws.trimmedWorkspacePath}
            props={props} setup={r.setup} sync={r.sync} handoff={r.handoff} stream={r.stream}
            scheduleHandoff={scheduleHandoff} onBackToSetup={handleBackToSetup}
          />
        )}
      </AnimatePresence>

      <DiscussionForkModal
        open={r.stream.forkTargetTurnSeq !== null} upToTurnSeq={r.stream.forkTargetTurnSeq ?? 1}
        availablePhases={collectAvailablePhaseIds(r.allTurns, r.sync.stateV2?.stepAttributions)}
        moderatorPrompts={r.setup.effectiveModeratorPrompts} currentModeratorPromptId={r.sync.stateV2?.spec?.protocolId}
        busy={r.stream.forkBusy} errorMessage={r.stream.forkError}
        onClose={handleCloseFork} onConfirm={r.stream.handleConfirmFork}
      />

      <DiscussionSourcePreviewDrawer
        open={r.handoff.snippetDrawerOpen} loading={r.handoff.snippetLoading} errorMessage={r.handoff.snippetError}
        targetLabel={r.handoff.snippetTargetLabel} snippet={r.handoff.snippetData}
        highlightStartLine={r.handoff.snippetHighlightLines.start} highlightEndLine={r.handoff.snippetHighlightLines.end}
        onClose={() => { r.handoff.setSnippetDrawerOpen(false); }}
      />
    </section>
  );
}

function DiscussionRoomShell(props: DiscussionRoomProps): ReactElement | null {
  const modelCatalog = useModelCatalog();
  if (!modelCatalog.loaded) {
    if (!props.active) return null;
    return <ModelCatalogLoadingPlaceholder testId="discussion-room-catalog-loading" fullHeight />;
  }
  return <DiscussionRoomImpl {...props} />;
}

export const DiscussionRoom = memo(DiscussionRoomShell);
