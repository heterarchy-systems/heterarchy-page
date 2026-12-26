import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionAdrReceipt,
  DiscussionCompactionItem,
  DiscussionContextPreset,
  DiscussionPlanHandoffResponse,
  DiscussionSessionResponse,
  DiscussionStreamFrame,
} from '../../api/types';
import type { ModelCatalogSnapshot } from '../../config/modelCatalog';
import type { DiscussionPlanningTrace } from './DiscussionLivePlanningInspector';
import {
  applyCompletedPlanToMeta,
  applyRestoredPlanHistoryToMeta,
  resolveRestoredPlanHandoffState,
  resolveSnapshotPlanDraft,
  type DiscussionPlanHandoffRegistry,
  type RestoredPlanHandoffViewState,
} from './discussionPlanHandoffRegistry';
import {
  extractActiveMetaFromResponse,
  extractV2Meta,
  resolveDiscussionContextPreset,
  type ActiveSessionMeta,
} from './discussionRoomMultipartyHelpers';
import {
  appendLiveEventToRunningState,
  buildDefaultDiscussionEffects,
  buildFallbackActiveStep,
  buildRestoredDiscussionState,
  buildSessionSnapshotFromState,
  buildStepActivitiesMap,
  emitSessionTransitionNotification,
  mergeStepActivities,
  shouldSkipRestoreSession,
} from './discussionRoomStateHelpers';
import type { DiscussionState } from './discussionRoomTypes';
import type { DiscussionSessionSnapshot } from './discussionSessionTypes';
import { resolveEffectiveDiscussionStartedAtMs } from './discussionStopHelpers';
import {
  collectLiveActivities,
  sessionToActiveStep,
  sessionToActiveSteps,
  sessionToRequest,
  sessionToResult,
  sessionToStepSpecs,
  sessionToTurns,
  type ConsoleChatLiveEvent,
  type DiscussionHarnessTemplate,
  type DiscussionReasoningEntry,
  type DiscussionRoomClient,
} from './runDiscussion';
import { describeError } from '../../api/gatewayErrors';

export interface UseDiscussionSessionSyncParams {
  readonly state: DiscussionState;
  readonly setState: React.Dispatch<React.SetStateAction<DiscussionState>>;
  readonly modelCatalog: ModelCatalogSnapshot;
  readonly discussionClient: DiscussionRoomClient | undefined;
  readonly onSessionChange: ((snapshot: DiscussionSessionSnapshot) => void) | undefined;
  readonly planHandoffRegistryRef: { readonly current: DiscussionPlanHandoffRegistry };
  readonly planDraftRef: { readonly current: DiscussionPlanHandoffResponse | null };
  readonly dismissedPlanSessionRef: { readonly current: string | null };
  readonly onClearDismissedPlanSession: () => void;
  readonly handoffErrorRef: { readonly current: string | null };
  readonly setContextPreset: (preset: DiscussionContextPreset) => void;
  readonly setCopyMessage: (msg: string) => void;
  readonly onSnapshotPlanDraft: (draft: DiscussionPlanHandoffResponse, planId: string, trace: DiscussionPlanningTrace | null) => void;
}

function buildRunningSnapshotState(
  prev: DiscussionState,
  session: DiscussionSessionResponse,
  request: ReturnType<typeof sessionToRequest>,
  steps: ReturnType<typeof sessionToStepSpecs>,
  turns: ReturnType<typeof sessionToTurns>,
  v2: ReturnType<typeof applyCompletedPlanToMeta>,
  modelCatalog: ModelCatalogSnapshot,
): DiscussionState {
  const activeStep = sessionToActiveStep(session) ?? buildFallbackActiveStep(steps, request.models, request.effects ?? buildDefaultDiscussionEffects(modelCatalog));
  const mappedSteps = sessionToActiveSteps(session);
  const preservedByStep: Record<number, readonly ConsoleChatLiveEvent[]> = prev.kind === 'running' && prev.sessionId === session.sessionId ? { ...prev.liveEventsByStep } : {};
  if (session.activeStep !== null && session.liveEvents.length > 0) preservedByStep[session.activeStep.stepIndex] = session.liveEvents;
  return {
    kind: 'running', sessionId: session.sessionId, request, steps, turns, liveEvents: session.liveEvents, liveEventsByStep: preservedByStep,
    startedAtMs: resolveEffectiveDiscussionStartedAtMs(session.startedAtMs, session.stepStartedAtMs, session.updatedAtMs),
    stepStartedAtMs: session.stepStartedAtMs ?? session.updatedAtMs, activeStep,
    activeSteps: mappedSteps.length > 0 ? mappedSteps : [activeStep], roundCounter: session.roundCounter, v2,
  };
}

function deriveStateSelectors(state: DiscussionState) {
  return {
    stateSessionId: state.kind === 'idle' ? null : state.sessionId,
    stateKind: state.kind,
    stateRequest: state.kind === 'idle' ? null : state.request,
    stateSteps: state.kind === 'idle' ? null : state.steps,
    stateTurns: state.kind === 'running' ? state.turns : state.kind === 'result' ? state.result.turns : null,
    stateResult: state.kind === 'result' ? state.result : null,
    stateActiveStep: state.kind === 'running' ? state.activeStep : null,
    stateActiveSteps: state.kind === 'running' ? state.activeSteps : undefined,
    stateV2: state.kind === 'idle' ? undefined : state.v2,
    stateUnavailableMessage: state.kind === 'unavailable' ? state.message : null,
    stateUnavailableStoppedByUser: state.kind === 'unavailable' ? state.stoppedByUser : undefined,
    stateRoundCounter: state.kind === 'idle' ? 2 : state.roundCounter,
  };
}

function createDiscussionStreamHandler(input: {
  readonly sessionId: string;
  readonly signal: AbortSignal;
  readonly activeSessionIdRef: { readonly current: string | null };
  readonly stepActivitiesRef: { readonly current: Map<number, readonly DiscussionReasoningEntry[]> };
  readonly applySessionSnapshot: (session: DiscussionSessionResponse) => void;
  readonly setState: React.Dispatch<React.SetStateAction<DiscussionState>>;
}): (frame: DiscussionStreamFrame) => void {
  return (frame: DiscussionStreamFrame): void => {
    if (input.signal.aborted || input.activeSessionIdRef.current !== input.sessionId) return;
    if (frame.kind === 'snapshot') {
      input.applySessionSnapshot(frame.session);
      return;
    }
    if (frame.kind === 'live_event' && frame.liveEvent.sessionId === input.sessionId) {
      const incoming = collectLiveActivities([frame.liveEvent.event]);
      if (incoming.length > 0) {
        input.stepActivitiesRef.current.set(frame.liveEvent.stepIndex, mergeStepActivities(input.stepActivitiesRef.current.get(frame.liveEvent.stepIndex) ?? [], incoming));
      }
      input.setState((prev) => appendLiveEventToRunningState(prev, input.sessionId, frame.liveEvent.stepIndex, frame.liveEvent.event));
    }
  };
}

/** Publishes the session to the parent whenever it changes, except the change after `skipNext`. */
function usePublishedSession(
  derived: ReturnType<typeof deriveStateSelectors>,
  metaRef: { readonly current: ActiveSessionMeta },
  onSessionChange: ((snapshot: DiscussionSessionSnapshot) => void) | undefined,
): { readonly skipNext: () => void } {
  const skipNextPublishRef = useRef(false);
  const onSessionChangeRef = useRef(onSessionChange);

  useEffect(() => { onSessionChangeRef.current = onSessionChange; }, [onSessionChange]);
  useEffect(() => {
    if (derived.stateKind === 'idle' || derived.stateSessionId === null || derived.stateRequest === null || derived.stateSteps === null) return;
    const snapshot = buildSessionSnapshotFromState({
      stateKind: derived.stateKind, sessionId: derived.stateSessionId, request: derived.stateRequest, steps: derived.stateSteps,
      turns: derived.stateTurns, result: derived.stateResult, activeStep: derived.stateActiveStep, activeSteps: derived.stateActiveSteps,
      stateV2: derived.stateV2, unavailableMessage: derived.stateUnavailableMessage, unavailableStoppedByUser: derived.stateUnavailableStoppedByUser,
      roundCounter: derived.stateRoundCounter, meta: metaRef.current,
    });
    if (skipNextPublishRef.current) {
      skipNextPublishRef.current = false;
      return;
    }
    onSessionChangeRef.current?.(snapshot);
  }, [derived.stateKind, derived.stateSessionId, derived.stateRequest, derived.stateSteps, derived.stateTurns, derived.stateResult, derived.stateActiveStep, derived.stateActiveSteps, derived.stateV2, derived.stateUnavailableMessage, derived.stateUnavailableStoppedByUser, derived.stateRoundCounter, metaRef]);
  return { skipNext: () => { skipNextPublishRef.current = true; } };
}

export function useDiscussionSessionSync(params: UseDiscussionSessionSyncParams) {
  const { t } = useTranslation();
  const { state, setState, modelCatalog, discussionClient, onSessionChange } = params;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [queuedInterventionCount, setQueuedInterventionCount] = useState(0);
  const [scrollTargetRequest, setScrollTargetRequest] = useState<{ readonly turnSeq: number; readonly nonce: number } | null>(null);

  const activeSessionIdRef = useRef<string | null>(null);
  const activeSessionMetaRef = useRef<ActiveSessionMeta>({});
  const viewerStreamAbortRef = useRef<AbortController | null>(null);
  const activeStreamSessionRef = useRef<string | null>(null);
  const stepActivitiesRef = useRef<Map<number, readonly DiscussionReasoningEntry[]>>(new Map());
  const pendingRequestIdRef = useRef<string | null>(null);
  const previousSessionStatusRef = useRef<{ readonly sessionId: string; readonly status: DiscussionSessionResponse['status'] } | null>(null);
  const derived = deriveStateSelectors(state);
  const publisher = usePublishedSession(derived, activeSessionMetaRef, onSessionChange);

  useEffect(() => () => {
    viewerStreamAbortRef.current?.abort();
    viewerStreamAbortRef.current = null;
    activeStreamSessionRef.current = null;
  }, []);
  useEffect(() => {
    if (state.kind !== 'running') return undefined;
    const timer = window.setInterval(() => { setNowMs(Date.now()); }, 1000);
    return () => { window.clearInterval(timer); };
  }, [state.kind]);

  const detachViewerStream = (): void => {
    viewerStreamAbortRef.current?.abort();
    viewerStreamAbortRef.current = null;
    activeStreamSessionRef.current = null;
  };

  const applySessionSnapshot = (session: DiscussionSessionResponse): void => {
    emitSessionTransitionNotification(previousSessionStatusRef.current, session, t);
    previousSessionStatusRef.current = { sessionId: session.sessionId, status: session.status };
    if (session.activeStep !== null && session.liveEvents.length > 0) {
      stepActivitiesRef.current.set(session.activeStep.stepIndex, mergeStepActivities(stepActivitiesRef.current.get(session.activeStep.stepIndex) ?? [], collectLiveActivities(session.liveEvents)));
    }
    const request = sessionToRequest(session);
    const steps = sessionToStepSpecs(session.steps);
    const turns = sessionToTurns(session, buildStepActivitiesMap(session, stepActivitiesRef.current));
    const completedPlan = params.planHandoffRegistryRef.current.getCompleted(session.sessionId);
    const v2 = applyCompletedPlanToMeta(extractV2Meta(session), completedPlan);
    activeSessionIdRef.current = session.sessionId;
    pendingRequestIdRef.current = null;
    activeSessionMetaRef.current = applyCompletedPlanToMeta(extractActiveMetaFromResponse(session), completedPlan);
    setQueuedInterventionCount(session.pendingInterventionsCount);
    params.setContextPreset(resolveDiscussionContextPreset(session.contextPreset));
    const snapshotPlan = resolveSnapshotPlanDraft(session.sessionId, v2.planHistory, completedPlan);
    if (snapshotPlan !== null && params.planDraftRef.current === null && params.dismissedPlanSessionRef.current !== session.sessionId) {
      params.onSnapshotPlanDraft(snapshotPlan.draft, snapshotPlan.planId, snapshotPlan.trace);
    }
    if (session.status === 'running') {
      setNowMs(Date.now());
      setState((prev) => buildRunningSnapshotState(prev, session, request, steps, turns, v2, modelCatalog));
      return;
    }
    if (session.status === 'unavailable') {
      setState({ kind: 'unavailable', sessionId: session.sessionId, request, steps, message: session.unavailableMessage ?? t('discussionRoom.errors.noResult'), ...(session.stoppedByUser ? { stoppedByUser: true } : {}), roundCounter: session.roundCounter, v2 });
      return;
    }
    const mappedResult = sessionToResult(session, turns);
    if (mappedResult !== null) setState({ kind: 'result', sessionId: session.sessionId, request, steps, result: mappedResult, roundCounter: session.roundCounter, v2 });
  };

  const attachStream = async (sessionId: string): Promise<void> => {
    if (discussionClient === undefined) return;
    detachViewerStream();
    const controller = new AbortController();
    viewerStreamAbortRef.current = controller;
    activeStreamSessionRef.current = sessionId;
    const handleFrame = createDiscussionStreamHandler({ sessionId, signal: controller.signal, activeSessionIdRef, stepActivitiesRef, applySessionSnapshot, setState });
    try {
      await discussionClient.streamSession(sessionId, handleFrame, controller.signal);
    } catch (error: unknown) {
      if (controller.signal.aborted || activeSessionIdRef.current !== sessionId) return;
      const message = describeError(error, t('discussionRoom.errors.streamDisconnected'));
      setState((prev) => prev.kind !== 'running' || prev.sessionId !== sessionId ? prev : { kind: 'unavailable', sessionId, request: prev.request, steps: prev.steps, message, roundCounter: prev.roundCounter, v2: prev.v2 });
    } finally {
      if (viewerStreamAbortRef.current === controller) {
        viewerStreamAbortRef.current = null;
        activeStreamSessionRef.current = null;
      }
    }
  };

  const restoreSession = (input: { readonly session: DiscussionSessionSnapshot; readonly harness: DiscussionHarnessTemplate | null; readonly onResetOverlays: () => void; readonly onApplyRestoredPlan: (restored: RestoredPlanHandoffViewState) => void; readonly onApplySetupFromSession: (session: DiscussionSessionSnapshot) => void }): void => {
    const { session } = input;
    if (shouldSkipRestoreSession({ incoming: session, activeSessionId: activeSessionIdRef.current, activeStreamSessionId: activeStreamSessionRef.current, stateKind: derived.stateKind, stateTurns: derived.stateTurns, stateSteps: derived.stateSteps, stateResult: derived.stateResult, stateV2: derived.stateV2, stateUnavailableMessage: derived.stateUnavailableMessage, stateUnavailableStoppedByUser: derived.stateUnavailableStoppedByUser })) return;
    detachViewerStream();
    stepActivitiesRef.current.clear();
    params.onClearDismissedPlanSession();
    const priorError = activeSessionIdRef.current === session.sessionId ? params.handoffErrorRef.current : null;
    input.onResetOverlays();
    setScrollTargetRequest(null);
    setQueuedInterventionCount(0);
    params.setCopyMessage('');
    pendingRequestIdRef.current = null;
    activeSessionIdRef.current = session.sessionId;
    previousSessionStatusRef.current = { sessionId: session.sessionId, status: session.status };
    const restoredPlan = resolveRestoredPlanHandoffState(params.planHandoffRegistryRef.current, session.sessionId, session.planHistory, priorError);
    activeSessionMetaRef.current = applyRestoredPlanHistoryToMeta({ ...session }, restoredPlan.planHistory);
    const v2Meta = applyRestoredPlanHistoryToMeta(extractV2Meta(session), restoredPlan.planHistory);
    input.onApplyRestoredPlan(restoredPlan);
    input.onApplySetupFromSession(session);
    publisher.skipNext();
    if (session.status === 'running') setNowMs(Date.now());
    setState(buildRestoredDiscussionState({ session, harness: input.harness, v2Meta, fallbackError: t('discussionRoom.errors.noResult') }));
    if (session.status === 'running') void attachStream(session.sessionId);
  };

  return {
    nowMs, setNowMs, queuedInterventionCount, setQueuedInterventionCount,
    scrollTargetRequest, setScrollTargetRequest, activeSessionIdRef, activeSessionMetaRef,
    activeStreamSessionRef, detachViewerStream, applySessionSnapshot, attachStream, restoreSession,
    stateSessionId: derived.stateSessionId, stateRequest: derived.stateRequest,
    stateActiveStep: derived.stateActiveStep, stateActiveSteps: derived.stateActiveSteps, stateV2: derived.stateV2,
    prepareForNewRequest: (requestId: string): void => {
      detachViewerStream();
      stepActivitiesRef.current.clear();
      activeSessionIdRef.current = null;
      previousSessionStatusRef.current = null;
      pendingRequestIdRef.current = requestId;
      setQueuedInterventionCount(0);
    },
    isPendingRequest: (requestId: string): boolean => pendingRequestIdRef.current === requestId,
    clearPendingRequest: (): void => { pendingRequestIdRef.current = null; },
    markSessionTransition: (sessionId: string, status: DiscussionSessionResponse['status']): void => {
      detachViewerStream();
      stepActivitiesRef.current.clear();
      previousSessionStatusRef.current = { sessionId, status };
    },
    clearSessionTracking: (clearActivities: boolean): void => {
      detachViewerStream();
      pendingRequestIdRef.current = null;
      activeSessionIdRef.current = null;
      previousSessionStatusRef.current = null;
      activeSessionMetaRef.current = {};
      if (clearActivities) stepActivitiesRef.current.clear();
    },
    updateAdrReceiptMeta: (adrReceipt: DiscussionAdrReceipt): void => { activeSessionMetaRef.current = { ...activeSessionMetaRef.current, adrReceipt }; },
    updatePlanHistoryMeta: (planHistory: NonNullable<ActiveSessionMeta['planHistory']>): void => { activeSessionMetaRef.current = { ...activeSessionMetaRef.current, planHistory }; },
    updateCompactions: (sessionId: string, compactions: readonly DiscussionCompactionItem[]): void => {
      if (activeSessionIdRef.current !== sessionId) return;
      activeSessionMetaRef.current = { ...activeSessionMetaRef.current, compactions };
      publisher.skipNext();
      setState((prev) => prev.kind === 'idle' ? prev : { ...prev, v2: { ...prev.v2, compactions } });
    },
    scrollToTurnSeq: (turnSeq: number): void => { setScrollTargetRequest((prev) => ({ turnSeq, nonce: (prev?.nonce ?? 0) + 1 })); },
  };
}
