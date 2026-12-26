import { classifyDraftThreadStatus } from '../api/dagRunLifecycleAuthority';
import type { DiscussionSessionResponse, DiscussionSessionSummary } from '../api/types';
import { extractDiscussionMultipartyFields } from '../components/center/discussionMultipartyConfig';
import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import {
  sessionAssistantsToRecord,
  sessionEffectsToRecord,
  sessionModelsToRecord,
  sessionToActiveStep,
  sessionToActiveSteps,
  sessionToResult,
  sessionToStepSpecs,
  sessionToTurns,
} from '../components/center/runDiscussion';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import type { ThreadSummary } from '../components/types/uiModels';
import { formatRelativeAge as formatRelativeAgeAt } from '../config/relativeAge';
import { i18n } from '../i18n';

/** Snapshot age text; sidebar rows re-format from `updatedAtMs` at render (see ThreadAgeLabel). */
export function formatRelativeAge(updatedAtMs: number): string {
  return formatRelativeAgeAt(i18n.t, Date.now(), updatedAtMs);
}

export function formatDiscussionStatusAge(session: DiscussionSessionSnapshot): string {
  switch (session.status) {
    case 'running':
      return i18n.t('threads.age.running');
    case 'completed':
      return formatRelativeAge(session.updatedAtMs);
    case 'partial':
      return i18n.t('threads.age.partial');
    case 'unavailable':
      return i18n.t('threads.age.unavailable');
  }
}

/**
 * Age source for a draft row: the matched workspace thread, else the newest local message time.
 * With neither there is no honest age, so the label stays empty instead of a frozen "just now".
 */
export function inheritedThreadAge(
  draft: DraftThreadTurn,
  matched: ThreadSummary | undefined,
): Pick<ThreadSummary, 'relativeAge' | 'updatedAtMs'> {
  if (matched !== undefined) {
    return { relativeAge: matched.relativeAge, updatedAtMs: matched.updatedAtMs };
  }
  const newestMessageMs = (draft.messages ?? []).reduce<number | undefined>(
    (latest, message) =>
      message.createdAtMs !== undefined && (latest === undefined || message.createdAtMs > latest)
        ? message.createdAtMs
        : latest,
    undefined,
  );
  return newestMessageMs === undefined ? { relativeAge: '' } : { relativeAge: '', updatedAtMs: newestMessageMs };
}

function buildDraftOptionalThreadFields(
  draft: DraftThreadTurn,
  matchedWsThread: ThreadSummary | undefined,
): Partial<Pick<ThreadSummary, 'executionMode' | 'status' | 'parentThreadId'>> {
  const status = classifyDraftThreadStatus(draft, matchedWsThread?.status);
  return {
    ...(draft.executionMode !== undefined ? { executionMode: draft.executionMode } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(draft.parentThreadId !== undefined ? { parentThreadId: draft.parentThreadId } : {}),
  };
}

export function draftTurnToThreadSummary(
  draft: DraftThreadTurn,
  workspaceIdOverride: string,
  matchedWsThread?: ThreadSummary,
  preserveId?: string,
): ThreadSummary {
  const kind = draft.executionMode !== undefined ? 'execution' : 'chat';
  return {
    id: preserveId ?? draft.threadId,
    workspaceId: workspaceIdOverride,
    dagRunId: draft.dagRunId ?? null,
    kind,
    ...buildDraftOptionalThreadFields(draft, matchedWsThread),
    title: draft.title,
    ...inheritedThreadAge(draft, matchedWsThread),
    unread: matchedWsThread?.unread ?? false,
    favorite: draft.favorite === true || matchedWsThread?.favorite === true,
  };
}

function pickDiscussionThreadBranchFields(
  session: DiscussionSessionSnapshot,
  trimmedBranchLabel: string,
): Partial<Pick<ThreadSummary, 'parentThreadId' | 'branchLabel' | 'forkedFromTurnSeq'>> {
  const parentId = session.parentSessionId;
  return {
    ...(parentId !== undefined && parentId !== null && parentId.length > 0
      ? { parentThreadId: parentId }
      : {}),
    ...(trimmedBranchLabel.length > 0 ? { branchLabel: trimmedBranchLabel } : {}),
    ...(session.forkedFromTurnSeq !== undefined && session.forkedFromTurnSeq !== null
      ? { forkedFromTurnSeq: session.forkedFromTurnSeq }
      : {}),
  };
}

export function discussionSnapshotToThreadSummary(
  session: DiscussionSessionSnapshot,
  workspaceIdOverride?: string,
): ThreadSummary {
  const trimmedBranchLabel = session.branchLabel?.trim() ?? '';
  return {
    id: session.sessionId,
    workspaceId: workspaceIdOverride ?? session.workspaceId ?? '',
    dagRunId: null,
    kind: 'discussion',
    status: session.status,
    title: session.title,
    relativeAge: formatDiscussionStatusAge(session),
    updatedAtMs: session.updatedAtMs,
    unread: false,
    ...pickDiscussionThreadBranchFields(session, trimmedBranchLabel),
    ...(session.origin != null ? { origin: session.origin } : {}),
    favorite: session.favorite,
  };
}

function pickSummaryLineageFields(
  summary: DiscussionSessionSummary,
): Partial<
  Pick<
    DiscussionSessionSnapshot,
    | 'stoppedByUser'
    | 'parentSessionId'
    | 'forkedFromTurnSeq'
    | 'branchLabel'
    | 'origin'
    | 'latestCompletion'
    | 'pendingExtension'
    | 'stepStartedAtMs'
  >
> {
  return {
    ...(summary.stoppedByUser ? { stoppedByUser: true } : {}),
    ...(summary.parentSessionId !== undefined ? { parentSessionId: summary.parentSessionId } : {}),
    ...(summary.forkedFromTurnSeq !== undefined
      ? { forkedFromTurnSeq: summary.forkedFromTurnSeq }
      : {}),
    ...(summary.branchLabel !== undefined ? { branchLabel: summary.branchLabel } : {}),
    ...(summary.origin !== undefined ? { origin: summary.origin } : {}),
    ...(summary.latestCompletion !== undefined
      ? { latestCompletion: summary.latestCompletion }
      : {}),
    ...(summary.pendingExtension !== undefined
      ? { pendingExtension: summary.pendingExtension }
      : {}),
    ...(summary.stepStartedAtMs !== null ? { stepStartedAtMs: summary.stepStartedAtMs } : {}),
  };
}

export function discussionSummaryToSnapshot(
  summary: DiscussionSessionSummary,
): DiscussionSessionSnapshot {
  return {
    sessionId: summary.sessionId,
    workspaceId: summary.workspaceId,
    workspaceName: summary.workspaceName,
    workspacePath: summary.workspacePath,
    title: summary.title,
    goal: summary.goal,
    presetId: summary.presetId,
    maxRounds: summary.maxRounds,
    contextPreset: summary.contextPreset ?? 'standard',
    models: sessionModelsToRecord(summary.models),
    effects: sessionEffectsToRecord(summary.models),
    assistants: sessionAssistantsToRecord(summary.models),
    attachedSkillIds: summary.attachedSkills,
    steps: [],
    turns: [],
    activeStep: null,
    status: summary.status,
    result: null,
    unavailableMessage: summary.unavailableMessage,
    roundCounter: summary.roundCounter,
    ...pickSummaryLineageFields(summary),
    favorite: summary.favorite,
    startedAtMs: summary.startedAtMs,
    updatedAtMs: summary.updatedAtMs,
  };
}

function pickResponseLineageFields(
  session: DiscussionSessionResponse,
): Partial<
  Pick<
    DiscussionSessionSnapshot,
    | 'personas'
    | 'stoppedByUser'
    | 'parentSessionId'
    | 'forkedFromTurnSeq'
    | 'branchLabel'
    | 'origin'
    | 'quotaExhaustedRole'
    | 'stepStartedAtMs'
  >
> {
  return {
    ...(session.personas !== undefined ? { personas: session.personas } : {}),
    ...(session.stoppedByUser ? { stoppedByUser: true } : {}),
    ...(session.parentSessionId !== undefined ? { parentSessionId: session.parentSessionId } : {}),
    ...(session.forkedFromTurnSeq !== undefined
      ? { forkedFromTurnSeq: session.forkedFromTurnSeq }
      : {}),
    ...(session.branchLabel !== undefined ? { branchLabel: session.branchLabel } : {}),
    ...(session.origin !== undefined ? { origin: session.origin } : {}),
    ...(session.quotaExhaustedRole !== undefined
      ? { quotaExhaustedRole: session.quotaExhaustedRole }
      : {}),
    ...(session.stepStartedAtMs !== null ? { stepStartedAtMs: session.stepStartedAtMs } : {}),
  };
}

function pickResponseLifecycleArtifacts(
  session: DiscussionSessionResponse,
): Partial<
  Pick<
    DiscussionSessionSnapshot,
    | 'adrReceipt'
    | 'compactions'
    | 'epochCompletions'
    | 'latestCompletion'
    | 'pendingExtension'
    | 'lastInterventionReceipt'
    | 'planHistory'
  >
> {
  return {
    ...(session.adrReceipt !== undefined ? { adrReceipt: session.adrReceipt } : {}),
    ...(session.compactions !== undefined ? { compactions: session.compactions } : {}),
    ...(session.epochCompletions !== undefined
      ? { epochCompletions: session.epochCompletions }
      : {}),
    ...(session.latestCompletion !== undefined
      ? { latestCompletion: session.latestCompletion }
      : {}),
    ...(session.pendingExtension !== undefined
      ? { pendingExtension: session.pendingExtension }
      : {}),
    ...(session.lastInterventionReceipt !== undefined
      ? { lastInterventionReceipt: session.lastInterventionReceipt }
      : {}),
    ...(session.planHistory !== undefined ? { planHistory: session.planHistory } : {}),
  };
}

export function discussionResponseToSnapshot(
  session: DiscussionSessionResponse,
): DiscussionSessionSnapshot {
  const turns = sessionToTurns(session);
  return {
    sessionId: session.sessionId,
    requestId: session.requestId,
    workspaceId: session.workspaceId,
    workspaceName: session.workspaceName,
    workspacePath: session.workspacePath,
    title: session.title,
    goal: session.goal,
    presetId: session.presetId,
    maxRounds: session.maxRounds,
    enableWebSearch: session.enableWebSearch,
    enableUiMockups: session.enableUiMockups ?? false,
    contextPreset: session.contextPreset ?? 'standard',
    models: sessionModelsToRecord(session.models),
    effects: sessionEffectsToRecord(session.models),
    assistants: sessionAssistantsToRecord(session.models),
    attachedSkillIds: session.attachedSkills,
    steps: sessionToStepSpecs(session.steps),
    turns,
    activeStep: sessionToActiveStep(session),
    activeSteps: sessionToActiveSteps(session),
    status: session.status,
    result: sessionToResult(session, turns),
    unavailableMessage: session.unavailableMessage,
    roundCounter: session.roundCounter,
    ...pickResponseLineageFields(session),
    ...pickResponseLifecycleArtifacts(session),
    ...extractDiscussionMultipartyFields(session),
    favorite: session.favorite,
    startedAtMs: session.startedAtMs,
    updatedAtMs: session.updatedAtMs,
  };
}
