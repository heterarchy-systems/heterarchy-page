import { useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type {
  DiscussionContextPreset,
  DiscussionRound1Mode,
  DiscussionSessionResponse,
  ResumeDiscussionSessionRequest,
  SubmitDiscussionInterventionOptions,
} from '../../api/types';
import {
  composePromptWithUploadedImages,
  extractUploadedImagePaths,
  uploadAttachedImagesOrFallback,
  type useImageAttachments,
} from '../common/imageAttachments';
import {
  composePromptWithAttachedDocuments,
  type usePastedTextAttachments,
} from './composerDocumentAttachments';
import type { DiscussionDebaterRole } from './discussionAssistantConfig';
import {
  buildForkSessionRequestPayload,
  extractIncompatibleResumeError,
  resolveLatestTurnSeq,
  type IncompatibleResumeErrorInfo,
} from './discussionRoomMultipartyHelpers';
import {
  buildCreateDiscussionRequest,
  buildFallbackActiveStep,
} from './discussionRoomStateHelpers';
import type { DiscussionState } from './discussionRoomTypes';
import {
  buildActiveSeatSkillsMap,
  getActiveExtraDebaterRoles,
  normalizeActiveEffects,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
} from './discussionRoundtableSeats';
import { executeDiscussionStop } from './discussionStopHelpers';
import {
  harnessStepsToStepSpecs,
  toCreateDiscussionSessionRequest,
  toWireDiscussionModels,
  type DiscussionHarnessTemplate,
  type DiscussionRoomClient,
  type DiscussionTurn,
} from './runDiscussion';
import { describeError } from '../../api/gatewayErrors';

export interface UseDiscussionStreamControllerParams {
  readonly state: DiscussionState;
  readonly setState: React.Dispatch<React.SetStateAction<DiscussionState>>;
  readonly activeSessionIdRef: { readonly current: string | null };
  readonly activeStreamSessionRef: { readonly current: string | null };
  readonly prepareForNewRequest: (requestId: string) => void;
  readonly isPendingRequest: (requestId: string) => boolean;
  readonly clearPendingRequest: () => void;
  readonly markSessionTransition: (sessionId: string, status: DiscussionSessionResponse['status']) => void;
  readonly detachViewerStream: () => void;
  readonly applySessionSnapshot: (session: DiscussionSessionResponse) => void;
  readonly attachStream: (sessionId: string) => Promise<void>;
  readonly setNowMs: (ms: number) => void;
  readonly setCopyMessage: (msg: string) => void;
  readonly setIsSubmitting: (busy: boolean) => void;
  readonly onResetOverlays: () => void;
  readonly discussionClient: DiscussionRoomClient | undefined;
  readonly harness: DiscussionHarnessTemplate | null;
  readonly harnessError: string | null;
  readonly hasBlockedSeats: boolean;
  readonly goal: string;
  readonly models: DiscussionModelsMap;
  readonly setModels: (next: DiscussionModelsMap) => void;
  readonly effects: DiscussionEffectsMap;
  readonly setEffects: (next: DiscussionEffectsMap) => void;
  readonly assistants: Parameters<typeof buildCreateDiscussionRequest>[0]['assistants'];
  readonly moderatorSkillIds: readonly string[];
  readonly debaterSkills: Readonly<Record<DiscussionDebaterRole, readonly string[]>>;
  readonly round1Mode: DiscussionRound1Mode;
  readonly selectedModeratorPromptId: string;
  readonly selectedPersonaIds: Parameters<typeof buildCreateDiscussionRequest>[0]['selectedPersonaIds'];
  readonly selectedTriadPersonaId: string | null;
  readonly enableWebSearch: boolean;
  readonly enableUiMockups: boolean;
  readonly contextPreset: DiscussionContextPreset;
  readonly selectedPresetId: string | null;
  readonly effectiveMaxRounds: number;
  readonly attachedSkillIds: readonly string[];
  readonly activeWorkspaceId: string | null;
  readonly activeWorkspaceName: string | null;
  readonly activeWorkspacePath: string | null;
  readonly allTurns: readonly DiscussionTurn[];
  readonly starterImages: ReturnType<typeof useImageAttachments>;
  readonly starterPastedDocs: ReturnType<typeof usePastedTextAttachments>;
  readonly skillPopoverOpen: boolean;
  readonly setSkillPopoverManualOpen: (open: boolean) => void;
}

function createInterventionRequestId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `intv-${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`;
}

async function resolveStartGoalAndImages(params: UseDiscussionStreamControllerParams, t: TFunction) {
  const trimmedGoal = composePromptWithAttachedDocuments(params.goal.trim(), params.starterPastedDocs.items);
  const hasImages = params.starterImages.items.length > 0;
  if (trimmedGoal.length === 0 && !hasImages) return null;
  if (!hasImages) {
    params.starterPastedDocs.clearAll();
    return { resolvedGoal: trimmedGoal, imagePaths: [] as readonly string[] };
  }
  try {
    const uploaded = await uploadAttachedImagesOrFallback(params.starterImages.items, params.discussionClient?.uploadConsoleMedia);
    params.starterImages.clearAll();
    params.starterPastedDocs.clearAll();
    return { resolvedGoal: composePromptWithUploadedImages(trimmedGoal, uploaded), imagePaths: extractUploadedImagePaths(uploaded) };
  } catch (error: unknown) {
    params.starterImages.setError(error instanceof Error && error.message.trim().length > 0 ? t('discussionRoom.errors.imageUploadFailedWithReason', { message: error.message }) : t('discussionRoom.errors.imageUploadFailed'));
    return null;
  }
}

function useDiscussionFork(params: UseDiscussionStreamControllerParams) {
  const { t } = useTranslation();
  const [forkTargetTurnSeq, setForkTargetTurnSeq] = useState<number | null>(null);
  const [forkBusy, setForkBusy] = useState(false);
  const [forkError, setForkError] = useState<string | null>(null);
  const sessionPayload = {
    contextPreset: params.contextPreset,
    hasMultipartySpec: params.state.kind !== 'idle' && params.state.v2?.spec != null,
    models: params.models,
    effects: params.effects,
    assistants: params.assistants,
  };

  const applyForkedSession = (forked: DiscussionSessionResponse): void => {
    params.onResetOverlays();
    params.markSessionTransition(forked.sessionId, forked.status);
    params.applySessionSnapshot(forked);
    if (forked.status === 'running') void params.attachStream(forked.sessionId);
  };

  const runFork = async (
    payload: ReturnType<typeof buildForkSessionRequestPayload>,
    onErr: (msg: string) => void,
    errorKey: 'discussionRoom.errors.forkBundleFailed' | 'discussionRoom.errors.forkFailed',
  ): Promise<void> => {
    const sessionId = params.activeSessionIdRef.current;
    if (sessionId === null || params.discussionClient?.forkSession === undefined || forkBusy) return;
    setForkBusy(true);
    try {
      const forked = await params.discussionClient.forkSession(sessionId, payload);
      if (params.activeSessionIdRef.current !== sessionId) return;
      applyForkedSession(forked);
    } catch (error: unknown) {
      if (params.activeSessionIdRef.current !== sessionId) return;
      onErr(describeError(error, t(errorKey)));
    } finally {
      setForkBusy(false);
    }
  };

  return {
    forkTargetTurnSeq, setForkTargetTurnSeq, forkBusy, forkError, setForkError,
    resetFork: (): void => {
      setForkTargetTurnSeq(null);
      setForkError(null);
    },
    handleForkWithCurrentPromptBundle: async (): Promise<void> => {
      params.setCopyMessage('');
      await runFork(
        buildForkSessionRequestPayload({
          ...sessionPayload,
          upToTurnSeq: resolveLatestTurnSeq(params.allTurns),
          branchLabel: '최신 프롬프트 번들 분기',
          steeringPrompt: null,
          applyCurrentPromptBundle: true,
        }),
        params.setCopyMessage,
        'discussionRoom.errors.forkBundleFailed',
      );
    },
    handleConfirmFork: async (input: { readonly branchLabel: string; readonly steeringPrompt: string | null; readonly upToPhaseId?: string | null | undefined; readonly moderatorSystemPromptId?: string | null | undefined }): Promise<void> => {
      if (forkTargetTurnSeq === null) return;
      setForkError(null);
      await runFork(
        buildForkSessionRequestPayload({ ...sessionPayload, ...input, upToTurnSeq: forkTargetTurnSeq }),
        setForkError,
        'discussionRoom.errors.forkFailed',
      );
    },
  };
}

export function useDiscussionStreamController(params: UseDiscussionStreamControllerParams) {
  const { t } = useTranslation();
  const [resumeBusy, setResumeBusy] = useState(false);
  const [incompatibleResumeError, setIncompatibleResumeError] = useState<IncompatibleResumeErrorInfo | null>(null);
  const [extensionDecisionBusy, setExtensionDecisionBusy] = useState(false);
  const [stopBusy, setStopBusy] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
  const stopBusyRef = useRef(false);
  const { resetFork, ...fork } = useDiscussionFork(params);

  const resetStreamOverlays = (): void => {
    stopBusyRef.current = false;
    setStopBusy(false);
    setStopError(null);
    resetFork();
    setIncompatibleResumeError(null);
  };

  const createAndStreamDiscussion = async (goalText: string, imagePaths: readonly string[] = []): Promise<void> => {
    if (isSubmittingRef.current || params.state.kind === 'running' || params.discussionClient === undefined || params.hasBlockedSeats || params.harnessError !== null || goalText.length === 0) return;
    const request = buildCreateDiscussionRequest({
      goalText, imagePaths, models: params.models, effects: params.effects, assistants: params.assistants,
      moderatorSkillIds: params.moderatorSkillIds, debaterSkills: params.debaterSkills, round1Mode: params.round1Mode,
      selectedModeratorPromptId: params.selectedModeratorPromptId, selectedPersonaIds: params.selectedPersonaIds,
      selectedTriadPersonaId: params.selectedTriadPersonaId, enableWebSearch: params.enableWebSearch,
      enableUiMockups: params.enableUiMockups, contextPreset: params.contextPreset,
      activePreset: params.selectedPresetId ?? params.harness?.activePresetId ?? null,
      effectiveMaxRounds: params.effectiveMaxRounds, attachedSkillIds: params.attachedSkillIds,
      activeWorkspaceId: params.activeWorkspaceId, activeWorkspaceName: params.activeWorkspaceName, activeWorkspacePath: params.activeWorkspacePath,
    });
    const fallbackSteps = params.harness !== null ? harnessStepsToStepSpecs(params.harness) : [];
    const fallbackActiveStep = buildFallbackActiveStep(fallbackSteps, params.models, normalizeActiveEffects(params.models, params.effects));
    const startedAt = Date.now();
    isSubmittingRef.current = true;
    params.setIsSubmitting(true);
    params.onResetOverlays();
    params.setSkillPopoverManualOpen(false);
    params.setCopyMessage('');
    params.setNowMs(startedAt);
    params.prepareForNewRequest(request.requestId);
    params.setState({ kind: 'running', sessionId: null, request, steps: fallbackSteps, turns: [], liveEvents: [], liveEventsByStep: {}, startedAtMs: startedAt, stepStartedAtMs: startedAt, activeStep: fallbackActiveStep, activeSteps: [fallbackActiveStep], roundCounter: 1 });
    try {
      const created = await params.discussionClient.createSession(toCreateDiscussionSessionRequest(request));
      if (!params.isPendingRequest(request.requestId)) return;
      params.applySessionSnapshot(created);
      if (created.status === 'running') void params.attachStream(created.sessionId);
    } catch (error: unknown) {
      if (!params.isPendingRequest(request.requestId)) return;
      params.clearPendingRequest();
      params.setState({ kind: 'unavailable', sessionId: null, request, steps: fallbackSteps, message: describeError(error, t('discussionRoom.errors.startFailed')), roundCounter: 1 });
    } finally {
      isSubmittingRef.current = false;
      params.setIsSubmitting(false);
    }
  };

  const startDiscussion = async (): Promise<void> => {
    const resolved = await resolveStartGoalAndImages(params, t);
    if (resolved !== null) await createAndStreamDiscussion(resolved.resolvedGoal, resolved.imagePaths);
  };

  const runResume = async (
    request: ResumeDiscussionSessionRequest,
    errorKey: 'discussionRoom.errors.resumeStoppedFailed' | 'discussionRoom.errors.resumeFailed',
    onSuccess?: () => void,
  ): Promise<void> => {
    const sessionId = params.activeSessionIdRef.current;
    if (sessionId === null || params.discussionClient?.resumeSession === undefined || resumeBusy) return;
    setResumeBusy(true);
    setIncompatibleResumeError(null);
    params.setCopyMessage('');
    try {
      const updated = await params.discussionClient.resumeSession(sessionId, request);
      if (params.activeSessionIdRef.current !== sessionId) return;
      onSuccess?.();
      params.applySessionSnapshot(updated);
      if (updated.status === 'running') void params.attachStream(updated.sessionId);
    } catch (error: unknown) {
      if (params.activeSessionIdRef.current !== sessionId) return;
      setIncompatibleResumeError(extractIncompatibleResumeError(error));
      params.setCopyMessage(describeError(error, t(errorKey)));
    } finally {
      setResumeBusy(false);
    }
  };

  return {
    resumeBusy, incompatibleResumeError, extensionDecisionBusy,
    ...fork, stopBusy, stopError, resetStreamOverlays, startDiscussion,
    stopDiscussion: (): void => {
      const sessionId = params.activeSessionIdRef.current;
      if (sessionId === null || params.discussionClient === undefined) return;
      void executeDiscussionStop({ sessionId, client: params.discussionClient, stopBusyRef, isActiveSession: (id) => params.activeSessionIdRef.current === id, detachViewerStream: params.detachViewerStream, onBusyChange: setStopBusy, onErrorChange: setStopError, onClearCopyMessage: () => params.setCopyMessage(''), onApplySnapshot: (snap) => {
          setStopError(null);
          params.applySessionSnapshot(snap);
        } });
    },
    handleSubmitHumanIntervention: (message: string, options?: SubmitDiscussionInterventionOptions): void => {
      const sessionId = params.activeSessionIdRef.current;
      const trimmed = message.trim();
      if (sessionId === null || params.discussionClient === undefined || trimmed.length === 0) return;
      const reqId = createInterventionRequestId();
      const promise = options !== undefined ? params.discussionClient.submitIntervention(sessionId, trimmed, undefined, reqId, options) : params.discussionClient.submitIntervention(sessionId, trimmed, undefined, reqId);
      void promise.then((updated) => {
        if (params.activeSessionIdRef.current !== sessionId) return;
        params.applySessionSnapshot(updated);
        if (updated.status === 'running' && params.activeStreamSessionRef.current !== updated.sessionId) void params.attachStream(updated.sessionId);
      })
        .catch((error: unknown) => {
          if (params.activeSessionIdRef.current !== sessionId) return;
          params.setCopyMessage(describeError(error, t('discussionRoom.errors.interventionFailed')));
        });
    },
    handleSubmitExtensionDecision: async (approve: boolean, extraRounds?: number): Promise<void> => {
      const sessionId = params.activeSessionIdRef.current;
      if (sessionId === null || params.discussionClient?.submitExtensionDecision === undefined || extensionDecisionBusy) return;
      setExtensionDecisionBusy(true);
      params.setCopyMessage('');
      try {
        const updated = await params.discussionClient.submitExtensionDecision(sessionId, { approve, ...(extraRounds !== undefined ? { extraRounds } : {}) });
        if (params.activeSessionIdRef.current !== sessionId) return;
        params.applySessionSnapshot(updated);
        if (updated.status === 'running') void params.attachStream(updated.sessionId);
      } catch (error: unknown) {
        if (params.activeSessionIdRef.current !== sessionId) return;
        params.setCopyMessage(describeError(error, t('discussionRoom.errors.extensionFailed')));
      } finally {
        setExtensionDecisionBusy(false);
      }
    },
    handleResumeDiscussion: (nextModels: DiscussionModelsMap, nextEffects: DiscussionEffectsMap): Promise<void> =>
      runResume({ models: toWireDiscussionModels(nextModels, nextEffects, params.assistants, buildActiveSeatSkillsMap(params.moderatorSkillIds, params.debaterSkills, getActiveExtraDebaterRoles(nextModels))) }, 'discussionRoom.errors.resumeStoppedFailed', () => {
        params.setModels(nextModels);
        params.setEffects(nextEffects);
      }),
    handleResumeMultiparty: (request: ResumeDiscussionSessionRequest): Promise<void> => runResume(request, 'discussionRoom.errors.resumeFailed'),
    handleComposerKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>): void => {
      if (event.key === 'Escape' && params.skillPopoverOpen) {
        event.preventDefault();
        params.setSkillPopoverManualOpen(false);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        void startDiscussion();
      }
    },
  };
}
