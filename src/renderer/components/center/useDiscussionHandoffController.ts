import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { triggerDesktopNotification } from '../../api/desktopNotifications';
import type {
  DiscussionAdrDraftResponse,
  DiscussionAdrReceipt,
  DiscussionPlanHandoffResponse,
  DiscussionPlanHandoffStreamFrame,
  DiscussionSourceSnippetResponse,
  PlanDiscussionHandoffRequest,
} from '../../api/types';
import type { DiscussionPostConclusionMode } from './DiscussionArenaView';
import type {
  DiscussionHandoffLocalSnapshot,
  DiscussionHandoffStage,
} from './DiscussionHandoffPanel';
import type {
  DiscussionPlanningProgress,
  DiscussionPlanningTrace,
} from './DiscussionLivePlanningInspector';
import type { AdrDraftEditsSnapshot } from './DiscussionLongTermMemoryFlow';
import {
  applyPlanHandoffStreamFrame,
  buildCompletedPlanHandoff,
  createInitialPlanningProgress,
  DiscussionPlanHandoffRegistry,
  executePlanHandoffRequest,
  mergePlanHistoryItem,
  planHistoryItemToDraft,
  type CompletedPlanHandoff,
  type RestoredPlanHandoffViewState,
} from './discussionPlanHandoffRegistry';
import type { DiscussionState } from './discussionRoomTypes';
import type { ActiveSessionMeta } from './discussionRoomMultipartyHelpers';
import type { DiscussionEffectsMap, DiscussionModelsMap } from './discussionRoundtableSeats';
import type { DiscussionCitationPreviewParams } from './discussionSessionTypes';
import { clampModelEffect } from './orchestrationPromptBuilders';
import type { DiscussionRoomClient, DiscussionTurn } from './runDiscussion';
import { describeError } from '../../api/gatewayErrors';

function resolvePlanHandoffRequestContext(params: {
  readonly state: DiscussionState;
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly allTurns: readonly DiscussionTurn[];
  readonly additionalInstructions: string | undefined;
  readonly t: TFunction;
}) {
  const { state, models, effects, allTurns, additionalInstructions, t } = params;
  const fallbackMod = state.kind === 'idle' ? models.moderator : state.request.models.moderator;
  const rawEffect =
    state.kind === 'idle'
      ? effects.moderator
      : (state.request.effects?.moderator ?? fallbackMod.defaultEffect);
  const trimmedExtra = additionalInstructions?.trim() ?? '';
  const requestPayload: PlanDiscussionHandoffRequest | undefined =
    trimmedExtra.length > 0 ? { additionalInstructions: trimmedExtra } : undefined;
  const initialProgress = createInitialPlanningProgress({
    startedAtMs: Date.now(),
    moderatorModelId: fallbackMod.id,
    moderatorModelName: fallbackMod.displayName,
    effect: clampModelEffect(fallbackMod, rawEffect),
    turnCount: allTurns.length,
    connectingLabel: t('discussionRoom.room.planStreamConnecting'),
  });
  return { requestPayload, initialProgress };
}

function useDiscussionAdrController(params: {
  readonly state: DiscussionState;
  readonly setState: React.Dispatch<React.SetStateAction<DiscussionState>>;
  readonly activeSessionIdRef: { readonly current: string | null };
  readonly activeSessionMetaRef: { readonly current: ActiveSessionMeta };
  readonly onUpdateAdrReceipt: (receipt: DiscussionAdrReceipt) => void;
  readonly effectiveWorkspaceName: string | null;
  readonly discussionClient: DiscussionRoomClient | undefined;
  readonly setCopyMessage: (msg: string) => void;
  readonly setPostConclusionMode: React.Dispatch<React.SetStateAction<DiscussionPostConclusionMode | null>>;
}) {
  const { t } = useTranslation();
  const [adrDraft, setAdrDraft] = useState<DiscussionAdrDraftResponse | null>(null);
  const [adrDraftEdits, setAdrDraftEdits] = useState<AdrDraftEditsSnapshot | null>(null);
  const [adrDraftBusy, setAdrDraftBusy] = useState(false);
  const [adrCommitBusy, setAdrCommitBusy] = useState(false);
  const [adrError, setAdrError] = useState<string | null>(null);
  const adrDraftAbortRef = useRef<AbortController | null>(null);
  const adrDraftNonceRef = useRef(0);

  const resetAdrOverlays = (): void => {
    adrDraftNonceRef.current += 1;
    adrDraftAbortRef.current?.abort();
    adrDraftAbortRef.current = null;
    setAdrDraftBusy(false);
    setAdrCommitBusy(false);
    setAdrDraft(null);
    setAdrDraftEdits(null);
    setAdrError(null);
  };

  const handleCancelAdrDraft = (): void => {
    adrDraftNonceRef.current += 1;
    adrDraftAbortRef.current?.abort();
    adrDraftAbortRef.current = null;
    setAdrDraftBusy(false);
    setAdrError(null);
    params.setCopyMessage('');
    const currentReceipt =
      (params.state.kind !== 'idle' ? params.state.v2?.adrReceipt : undefined) ??
      params.activeSessionMetaRef.current.adrReceipt ?? null;
    if (adrDraft === null && currentReceipt === null) {
      params.setPostConclusionMode((prev) => (prev === 'memory' ? null : prev));
    }
  };

  const handleRequestAdrDraft = async (): Promise<void> => {
    const sessionId = params.activeSessionIdRef.current;
    if (sessionId === null || params.discussionClient?.createAdrDraft === undefined || adrDraftBusy) return;
    const runNonce = adrDraftNonceRef.current + 1;
    adrDraftNonceRef.current = runNonce;
    adrDraftAbortRef.current?.abort();
    const controller = new AbortController();
    adrDraftAbortRef.current = controller;
    const isActive = (): boolean =>
      !controller.signal.aborted && adrDraftNonceRef.current === runNonce && params.activeSessionIdRef.current === sessionId;

    params.setPostConclusionMode('memory');
    setAdrDraftBusy(true);
    setAdrDraft(null);
    setAdrDraftEdits(null);
    setAdrError(null);
    params.setCopyMessage('');
    try {
      const trimmedName = params.effectiveWorkspaceName?.trim() ?? '';
      const draft = await params.discussionClient.createAdrDraft(sessionId, { projectSlug: trimmedName.length > 0 ? trimmedName : null }, controller.signal);
      if (!isActive()) return;
      setAdrDraft(draft);
      void triggerDesktopNotification(t('discussionRoom.room.adrReadyTitle'), t('discussionRoom.room.adrReadyBody', { title: draft.title }), { category: 'adr', tone: 'info', targetSessionId: sessionId });
    } catch (error: unknown) {
      if (!isActive()) return;
      const message = describeError(error, t('discussionRoom.errors.adrDraftFailed'));
      setAdrError(message);
      params.setCopyMessage(message);
    } finally {
      if (adrDraftAbortRef.current === controller) {
        adrDraftAbortRef.current = null;
        setAdrDraftBusy(false);
      }
    }
  };

  const handleApproveAdr = async (input: { readonly title: string; readonly path: string; readonly tags: readonly string[]; readonly markdownBody: string }): Promise<void> => {
    const sessionId = params.activeSessionIdRef.current;
    if (sessionId === null || adrDraft === null || params.discussionClient?.commitAdr === undefined || adrCommitBusy) return;
    setAdrCommitBusy(true);
    setAdrError(null);
    try {
      const trimmedName = params.effectiveWorkspaceName?.trim() ?? '';
      const committed = await params.discussionClient.commitAdr(sessionId, {
        title: input.title, path: input.path, project: trimmedName.length > 0 ? trimmedName : null,
        tags: input.tags, markdownBody: input.markdownBody, approvalToken: adrDraft.approvalToken, humanApproved: true,
      });
      if (params.activeSessionIdRef.current !== sessionId) return;
      const nextReceipt: DiscussionAdrReceipt = committed.receipt;
      params.onUpdateAdrReceipt(nextReceipt);
      params.setState((prev) => prev.kind === 'idle' ? prev : { ...prev, v2: { ...prev.v2, adrReceipt: nextReceipt } });
      setAdrDraft(null);
      setAdrDraftEdits(null);
      params.setCopyMessage(t('discussionRoom.room.adrSaved', { path: nextReceipt.path }));
    } catch (error: unknown) {
      setAdrError(describeError(error, t('discussionRoom.errors.adrSaveFailed')));
    } finally {
      setAdrCommitBusy(false);
    }
  };

  return { adrDraft, adrDraftEdits, setAdrDraftEdits, adrDraftBusy, adrCommitBusy, adrError, adrDraftAbortRef, resetAdrOverlays, handleCancelAdrDraft, handleRequestAdrDraft, handleApproveAdr };
}

function useDiscussionSnippetPreview(params: {
  readonly discussionClient: DiscussionRoomClient | undefined;
  readonly trimmedWorkspacePath: string;
}) {
  const { t } = useTranslation();
  const [snippetDrawerOpen, setSnippetDrawerOpen] = useState(false);
  const [snippetLoading, setSnippetLoading] = useState(false);
  const [snippetError, setSnippetError] = useState<string | null>(null);
  const [snippetTargetLabel, setSnippetTargetLabel] = useState<string | null>(null);
  const [snippetData, setSnippetData] = useState<DiscussionSourceSnippetResponse | null>(null);
  const [snippetHighlightLines, setSnippetHighlightLines] = useState<{ readonly start: number | null; readonly end: number | null }>({ start: null, end: null });

  const openSourceSnippetPreview = async (target: DiscussionCitationPreviewParams): Promise<void> => {
    if (params.discussionClient?.readSourceSnippet === undefined || params.trimmedWorkspacePath.length === 0) return;
    setSnippetDrawerOpen(true);
    setSnippetLoading(true);
    setSnippetError(null);
    setSnippetTargetLabel(target.targetLabel);
    setSnippetData(null);
    setSnippetHighlightLines({ start: target.startLine, end: target.endLine });
    try {
      const loaded = await params.discussionClient.readSourceSnippet({
        workspacePath: params.trimmedWorkspacePath, relativePath: target.relativePath,
        startLine: target.startLine, endLine: target.endLine,
      });
      setSnippetData(loaded);
    } catch (error: unknown) {
      setSnippetError(describeError(error, t('discussionRoom.errors.snippetFailed')));
    } finally {
      setSnippetLoading(false);
    }
  };

  const resetSnippetOverlays = (): void => {
    setSnippetDrawerOpen(false);
    setSnippetError(null);
    setSnippetData(null);
  };
  return { snippetDrawerOpen, setSnippetDrawerOpen, snippetLoading, snippetError, snippetTargetLabel, snippetData, snippetHighlightLines, openSourceSnippetPreview, resetSnippetOverlays };
}

/** Holds what the plan-handoff panel shows and the only ways it may change. */
function usePlanHandoffView() {
  const [postConclusionMode, setPostConclusionMode] = useState<DiscussionPostConclusionMode | null>(null);
  const [planDraft, setPlanDraft] = useState<DiscussionPlanHandoffResponse | null>(null);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [handoffLocalSnapshot, setHandoffLocalSnapshot] = useState<DiscussionHandoffLocalSnapshot | null>(null);
  const [handoffStage, setHandoffStage] = useState<DiscussionHandoffStage>('planning_review');
  const [planningBusy, setPlanningBusy] = useState(false);
  const [planningProgress, setPlanningProgress] = useState<DiscussionPlanningProgress | null>(null);
  const [planningTrace, setPlanningTrace] = useState<DiscussionPlanningTrace | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);

  const planHandoffRegistryRef = useRef(new DiscussionPlanHandoffRegistry());
  const handoffErrorRef = useRef<string | null>(null);
  const planDraftRef = useRef<DiscussionPlanHandoffResponse | null>(null);
  const dismissedPlanSessionRef = useRef<string | null>(null);
  useEffect(() => { planDraftRef.current = planDraft; }, [planDraft]);

  const setError = (message: string | null): void => {
    handoffErrorRef.current = message;
    setHandoffError(message);
  };
  const endPlanning = (): void => {
    setPlanningBusy(false);
    setPlanningProgress(null);
  };
  const clearPlan = (): void => {
    setPlanningTrace(null);
    setPlanDraft(null);
    setActivePlanId(null);
    setHandoffLocalSnapshot(null);
    setHandoffStage('planning_review');
  };

  return {
    planHandoffRegistryRef, planDraft, setPlanningProgress, setPostConclusionMode, setError, endPlanning,
    startPlanning: (progress: DiscussionPlanningProgress): void => {
      setPostConclusionMode('planning');
      setPlanningBusy(true);
      setPlanningProgress(progress);
      setError(null);
    },
    leavePlanning: (): void => { setPostConclusionMode((prev) => (prev === 'planning' ? null : prev)); },
    /** Without `trace` the trace on screen stays. */
    showPlan: (draft: DiscussionPlanHandoffResponse, planId: string, trace?: DiscussionPlanningTrace | null): void => {
      setPlanDraft(draft);
      setActivePlanId(planId);
      if (trace !== undefined) setPlanningTrace(trace);
      setHandoffLocalSnapshot(null);
      setHandoffStage('planning_review');
    },
    dismissPlan: (sessionId: string): void => {
      dismissedPlanSessionRef.current = sessionId;
      planHandoffRegistryRef.current.clearCompleted(sessionId);
      clearPlan();
    },
    reset: (): void => {
      endPlanning();
      clearPlan();
      setPostConclusionMode(null);
      setError(null);
    },
    shared: {
      postConclusionMode, setPostConclusionMode, planDraft, activePlanId, handoffLocalSnapshot, setHandoffLocalSnapshot,
      handoffStage, setHandoffStage, planningBusy, planningProgress, planningTrace, handoffError,
      planHandoffRegistryRef, handoffErrorRef, planDraftRef, dismissedPlanSessionRef,
      clearDismissedPlanSession: (): void => { dismissedPlanSessionRef.current = null; },
      applyRestoredPlanViewState: (restored: RestoredPlanHandoffViewState): void => {
        setPlanDraft(restored.planDraft);
        setActivePlanId(restored.activePlanId);
        setPlanningTrace(restored.planningTrace);
        setHandoffStage(restored.handoffStage);
        setPlanningBusy(restored.planningBusy);
        setPlanningProgress(restored.planningProgress);
        setPostConclusionMode(restored.postConclusionMode);
        setError(restored.handoffError);
      },
      onSnapshotPlanDraft: (draft: DiscussionPlanHandoffResponse, planId: string, trace: DiscussionPlanningTrace | null): void => {
        setPlanDraft(draft);
        setActivePlanId(planId);
        setPlanningTrace(trace);
        setPostConclusionMode((prev) => prev ?? 'planning');
      },
    },
  };
}

export function useDiscussionHandoffController(params: {
  readonly state: DiscussionState;
  readonly setState: React.Dispatch<React.SetStateAction<DiscussionState>>;
  readonly activeSessionIdRef: { readonly current: string | null };
  readonly activeSessionMetaRef: { readonly current: ActiveSessionMeta };
  readonly onUpdateAdrReceipt: (receipt: DiscussionAdrReceipt) => void;
  readonly onUpdatePlanHistory: (history: NonNullable<ActiveSessionMeta['planHistory']>) => void;
  readonly setCopyMessage: (msg: string) => void;
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly allTurns: readonly DiscussionTurn[];
  readonly effectiveWorkspaceName: string | null;
  readonly trimmedWorkspacePath: string;
  readonly discussionClient: DiscussionRoomClient | undefined;
}) {
  const { t } = useTranslation();
  const view = usePlanHandoffView();
  const { planHandoffRegistryRef } = view;
  const adr = useDiscussionAdrController({ ...params, setPostConclusionMode: view.setPostConclusionMode });
  const snippet = useDiscussionSnippetPreview({ discussionClient: params.discussionClient, trimmedWorkspacePath: params.trimmedWorkspacePath });

  useEffect(() => {
    const registry = planHandoffRegistryRef.current;
    const adrAbortRef = adr.adrDraftAbortRef;
    return () => {
      registry.cancelAll();
      adrAbortRef.current?.abort();
      adrAbortRef.current = null;
    };
  }, [adr.adrDraftAbortRef, planHandoffRegistryRef]);

  const resetHandoffOverlays = (): void => {
    adr.resetAdrOverlays();
    snippet.resetSnippetOverlays();
    view.reset();
  };

  const handleCancelPlanHandoff = (): void => {
    const sessionId = params.activeSessionIdRef.current;
    if (sessionId !== null) planHandoffRegistryRef.current.cancel(sessionId);
    view.endPlanning();
    view.setError(null);
    params.setCopyMessage('');
    if (view.planDraft === null) view.leavePlanning();
  };

  const applyForegroundPlanCompletion = (sessionId: string, completed: CompletedPlanHandoff): void => {
    view.shared.clearDismissedPlanSession();
    view.showPlan(completed.draft, completed.resolvedPlanId, completed.trace);
    view.endPlanning();
    params.setState((prev) => {
      if (prev.kind === 'idle' || prev.sessionId !== sessionId) return prev;
      const nextHistory = mergePlanHistoryItem(prev.v2?.planHistory, completed.historyItem);
      if (nextHistory === prev.v2?.planHistory) return prev;
      params.onUpdatePlanHistory(nextHistory);
      return { ...prev, v2: { ...prev.v2, planHistory: nextHistory } };
    });
  };

  const canStartPlanHandoff = (sessionId: string | null, client: DiscussionRoomClient | undefined): client is DiscussionRoomClient =>
    sessionId !== null &&
    client !== undefined &&
    (client.streamPlanHandoff !== undefined || client.planHandoff !== undefined) &&
    planHandoffRegistryRef.current.getInFlight(sessionId) === undefined;

  const handleRequestPlanHandoff = async (additionalInstructions?: string): Promise<void> => {
    const sessionId = params.activeSessionIdRef.current;
    const client = params.discussionClient;
    if (sessionId === null || !canStartPlanHandoff(sessionId, client)) return;
    const registry = planHandoffRegistryRef.current;
    const { requestPayload, initialProgress } = resolvePlanHandoffRequestContext({
      state: params.state, models: params.models, effects: params.effects,
      allTurns: params.allTurns, additionalInstructions, t,
    });
    const run = registry.start(sessionId, initialProgress);
    const isCurrent = (): boolean => registry.isActiveRun(sessionId, run.runNonce);
    view.startPlanning(run.latestProgress);
    params.setCopyMessage('');

    const onFrame = (frame: DiscussionPlanHandoffStreamFrame): void => {
      if (frame.kind !== 'started' && frame.kind !== 'live_event') return;
      const updated = registry.updateProgress(sessionId, run.runNonce, (cur) => applyPlanHandoffStreamFrame(cur, frame));
      if (updated !== null && params.activeSessionIdRef.current === sessionId) view.setPlanningProgress(updated);
    };
    try {
      const executed = await executePlanHandoffRequest({ client, sessionId, requestPayload, onFrame, signal: run.controller.signal, isStillActiveRun: isCurrent });
      if (executed === null || !isCurrent()) return;
      const latestProgress = registry.getInFlight(sessionId)?.latestProgress ?? initialProgress;
      const completed = buildCompletedPlanHandoff({ sessionId, generated: executed.response, usedStream: executed.usedStream, clientStartedAtMs: run.clientStartedAtMs, latestProgress });
      if (!registry.complete(sessionId, run.runNonce, completed)) return;
      if (additionalInstructions === undefined) {
        void triggerDesktopNotification(t('discussionRoom.room.planReadyTitle'), t('discussionRoom.room.planReadyBody', { title: completed.draft.planTitle }), { category: 'plan', tone: 'success', targetSessionId: sessionId });
      }
      if (params.activeSessionIdRef.current === sessionId) applyForegroundPlanCompletion(sessionId, completed);
    } catch (error: unknown) {
      if (!isCurrent()) return;
      const message = describeError(error, t('discussionRoom.errors.planDraftFailed'));
      if (!registry.fail(sessionId, run.runNonce, message) || params.activeSessionIdRef.current !== sessionId) return;
      registry.takeFailed(sessionId);
      view.setError(message);
      view.endPlanning();
      params.setCopyMessage(message);
    } finally {
      if (isCurrent()) {
        registry.cancel(sessionId);
        if (params.activeSessionIdRef.current === sessionId) view.endPlanning();
      }
    }
  };

  return {
    ...adr, ...snippet, ...view.shared, resetHandoffOverlays, handleCancelPlanHandoff, handleRequestPlanHandoff,
    handleSelectHistoryPlan: (sessionId: string, selectedPlanId: string): void => {
      const matched = params.state.kind !== 'idle' ? params.state.v2?.planHistory?.find((item) => item.planId === selectedPlanId) : undefined;
      if (matched === undefined) return;
      view.shared.clearDismissedPlanSession();
      view.showPlan(planHistoryItemToDraft(sessionId, matched), matched.planId);
    },
    handleDismissPlanHandoff: (sessionId: string): void => {
      view.dismissPlan(sessionId);
      handleCancelPlanHandoff();
      view.leavePlanning();
    },
  };
}
