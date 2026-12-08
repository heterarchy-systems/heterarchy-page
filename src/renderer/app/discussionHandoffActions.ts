import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import type { WorkspaceId } from '../../shared/ids';
import type { GatewayClient } from '../api/gatewayClient';
import type { ComposerAgentSlotSpec } from '../api/runComposerDag';
import type { ConsoleItemMeta } from '../api/types';
import type {
  DiscussionPlannedExecutionPayload,
  DiscussionRoomHandle,
  DiscussionSessionSnapshot,
} from '../components/center/DiscussionRoom';
import { findThreadSummaryByNotificationTarget } from '../components/center/executionNotifications';
import type { ComposerExecutionMode } from '../components/center/FloatingComposer';
import {
  abortAndPersistDeletedExecutions,
  clearPlanLaunchesInSessions,
  collectPriorSessionExecutionIds,
  pruneDraftThreadsByRemovedIds,
  pruneWorkspaceThreadsByRemovedIds,
} from '../components/center/planExecutionCleanup';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import type { ThreadSubmissionRegistry } from '../components/center/threadSubmissionRegistry';
import type { GatewayHealthTone } from '../components/rail/LeftIconRail';
import type {
  ApprovalMode,
  DagRunView,
  ThreadSummary,
  WorkspaceTabId,
} from '../components/types/uiModels';
import type { ExecutionModelMode } from '../config/executionModelMode';
import {
  currentTimeMs,
  type ChatTurnSubmission,
  type ChatTurnSubmissionOverrides,
  type ComposerSelectionState,
  type WorkspaceRecord,
} from './appContracts';
import { derivePlannedExecutionTitle } from './dagRunViewMappers';
import { discussionSnapshotToThreadSummary } from './discussionSnapshotMappers';
import { discussionBelongsToWorkspace } from './workspaceRecordMappers';

export function selectDiscussionSessionByIdAction(params: {
  readonly sessionId: string;
  readonly targetTurnSeq?: number | undefined;
  readonly allVisibleThreads: readonly ThreadSummary[];
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly discussionRoomRef: RefObject<DiscussionRoomHandle | null>;
  readonly setFocusDiscussionTurn: Dispatch<
    SetStateAction<{ readonly sessionId: string; readonly turnSeq: number; readonly nonce: number } | null>
  >;
  readonly handleSelectThread: (thread: ThreadSummary) => void;
  readonly t: TFunction;
}): void {
  const trimmed = params.sessionId.trim();
  if (trimmed.length === 0) return;

  const { targetTurnSeq } = params;
  if (targetTurnSeq !== undefined && Number.isInteger(targetTurnSeq) && targetTurnSeq >= 1) {
    params.setFocusDiscussionTurn((prev) => ({
      sessionId: trimmed,
      turnSeq: targetTurnSeq,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    params.discussionRoomRef.current?.scrollToTurnSeq?.(targetTurnSeq);
  }

  const matchedThread = findThreadSummaryByNotificationTarget({
    targetId: trimmed,
    allThreadLists: [params.allVisibleThreads],
  });
  if (matchedThread !== null && matchedThread.kind !== 'discussion') {
    params.handleSelectThread(matchedThread);
    return;
  }

  const matched = params.discussionSessions.find((item) => item.sessionId === trimmed);
  if (matched !== undefined) {
    params.handleSelectThread(discussionSnapshotToThreadSummary(matched));
    return;
  }

  params.handleSelectThread({
    id: trimmed,
    workspaceId: '',
    goalId: null,
    dagRunId: null,
    kind: 'discussion',
    title: trimmed,
    relativeAge: params.t('time.now'),
    unread: false,
    branchName: 'main',
  });
}

export async function resetPriorPlanExecutionsAction(params: {
  readonly payload: DiscussionPlannedExecutionPayload;
  readonly targetWorkspace: WorkspaceRecord | null;
  readonly client: GatewayClient;
  readonly gatewayHealth: GatewayHealthTone;
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagRun: DagRunView | null;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly dismissedDagRunIdsRef: RefObject<Set<string>>;
  readonly dismissedThreadIdsRef: RefObject<Set<string>>;
  readonly setPausedRunIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setDraftThreads: Dispatch<SetStateAction<readonly DraftThreadTurn[]>>;
  readonly setThreadsByWorkspace: Dispatch<
    SetStateAction<ReadonlyMap<string, readonly ThreadSummary[]>>
  >;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly setDiscussionSessions: Dispatch<SetStateAction<readonly DiscussionSessionSnapshot[]>>;
}): Promise<void> {
  const { payload } = params;
  const priorIds = collectPriorSessionExecutionIds({
    sessionId: payload.sessionId,
    explicitRunIds: payload.replaceRunIds ?? [],
    explicitThreadIds: payload.replaceThreadIds ?? [],
    draftThreads: params.draftThreads,
    threadsByWorkspace: params.threadsByWorkspace,
  });
  params.submissionRegistry.abortMatching({
    threadIds: priorIds.threadIds,
    dagRunIds: priorIds.dagRunIds,
  });
  await abortAndPersistDeletedExecutions({
    client: params.client,
    workspaceId: params.targetWorkspace?.workspaceId ?? null,
    gatewayOnline: params.gatewayHealth === 'online',
    parentSessionId: payload.sessionId,
    dagRunIds: priorIds.dagRunIds,
    threadIds: priorIds.threadIds,
    dagRunHistory: params.dagRunHistory,
    dagRun: params.dagRun,
    metaByKey: params.consoleItemMetaByKeyRef.current,
    dismissedDagRunIds: params.dismissedDagRunIdsRef.current,
    dismissedThreadIds: params.dismissedThreadIdsRef.current,
    nowMs: currentTimeMs(),
  });
  params.setPausedRunIds((prev) => prev.filter((id) => !priorIds.dagRunIds.has(id)));
  params.setDraftThreads((prev) =>
    pruneDraftThreadsByRemovedIds(prev, priorIds.dagRunIds, priorIds.threadIds),
  );
  params.setThreadsByWorkspace((prev) =>
    pruneWorkspaceThreadsByRemovedIds(prev, priorIds.dagRunIds, priorIds.threadIds),
  );
  params.setDagRunHistory((prev) => prev.filter((r) => !priorIds.dagRunIds.has(r.dagRunId)));
  params.setDagRun((curr) =>
    curr !== null && priorIds.dagRunIds.has(curr.dagRunId) ? null : curr,
  );
  const allRemovedIds = new Set<string>([...priorIds.dagRunIds, ...priorIds.threadIds]);
  params.setDiscussionSessions((prev) =>
    clearPlanLaunchesInSessions(prev, payload.sessionId, payload.planId, allRemovedIds),
  );
}

function resolvePlannedExecutionSelection(
  payload: DiscussionPlannedExecutionPayload,
): ComposerSelectionState {
  const coordinatorSlot = payload.agentSlots[0];
  if (coordinatorSlot === undefined) {
    return payload.selection;
  }
  return {
    ...payload.selection,
    modelId: coordinatorSlot.modelId,
    provider: coordinatorSlot.provider,
    effect: coordinatorSlot.effect,
  };
}

function resolveParentDiscussionWorkspace(
  sessionId: string,
  discussionSessions: readonly DiscussionSessionSnapshot[],
  workspaces: readonly WorkspaceRecord[],
): WorkspaceRecord | null {
  const parentDiscussion = discussionSessions.find((s) => s.sessionId === sessionId) ?? null;
  if (parentDiscussion === null) return null;
  const workspaceIdsSet = new Set(workspaces.map((w) => w.workspaceId));
  return (
    workspaces.find((w) => discussionBelongsToWorkspace(parentDiscussion, w, workspaceIdsSet)) ??
    null
  );
}

export async function launchPlannedExecutionAction(params: {
  readonly payload: DiscussionPlannedExecutionPayload;
  readonly workspaces: readonly WorkspaceRecord[];
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly activeWorkspaceId: WorkspaceId | null;
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly setExecutionMode: Dispatch<SetStateAction<ComposerExecutionMode>>;
  readonly setApprovalMode: Dispatch<SetStateAction<ApprovalMode>>;
  readonly setWorktreeIsolated: Dispatch<SetStateAction<boolean>>;
  readonly setEquippedSkillIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setComposerSelection: Dispatch<SetStateAction<ComposerSelectionState>>;
  readonly setDagModelMode: Dispatch<SetStateAction<ExecutionModelMode>>;
  readonly setDagAgentCount: Dispatch<SetStateAction<number>>;
  readonly setDagExcludedModelIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setDagAgentSlots: Dispatch<SetStateAction<readonly ComposerAgentSlotSpec[]>>;
  readonly setWorkspaceTab: Dispatch<SetStateAction<WorkspaceTabId>>;
  readonly setWorkspacePaneOpen: Dispatch<SetStateAction<boolean>>;
  readonly setActiveWorkspaceId: Dispatch<SetStateAction<WorkspaceId | null>>;
  readonly setExpandedWorkspaceIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly resetPriorPlanExecutions: (
    payload: DiscussionPlannedExecutionPayload,
    targetWorkspace: WorkspaceRecord | null,
  ) => Promise<void>;
  readonly submitChatTurn: (
    trimmed: string,
    submission?: ChatTurnSubmission,
    overrides?: ChatTurnSubmissionOverrides,
  ) => Promise<void>;
}): Promise<void> {
  const { payload } = params;
  const effectiveSelection = resolvePlannedExecutionSelection(payload);
  params.setExecutionMode('dag');
  if (payload.approvalMode !== undefined) params.setApprovalMode(payload.approvalMode);
  params.setWorktreeIsolated(payload.worktreeIsolated);
  params.setEquippedSkillIds(payload.equippedSkillIds);
  params.setComposerSelection(effectiveSelection);
  params.setDagModelMode(payload.modelMode);
  params.setDagAgentCount(payload.agentCount);
  params.setDagExcludedModelIds(payload.excludedModelIds);
  params.setDagAgentSlots(payload.agentSlots);
  params.setWorkspaceTab('dag');
  params.setWorkspacePaneOpen(false);

  const matchedParentWorkspace = resolveParentDiscussionWorkspace(
    payload.sessionId,
    params.discussionSessions,
    params.workspaces,
  );
  const targetWorkspaceForExecution = matchedParentWorkspace ?? params.activeWorkspace;
  if (
    matchedParentWorkspace !== null &&
    matchedParentWorkspace.workspaceId !== params.activeWorkspaceId
  ) {
    params.setActiveWorkspaceId(matchedParentWorkspace.workspaceId);
  }
  if (targetWorkspaceForExecution !== null) {
    const expandId = targetWorkspaceForExecution.workspaceId;
    params.setExpandedWorkspaceIds((prev) => (prev.includes(expandId) ? prev : [...prev, expandId]));
  }

  if (payload.replaceExistingExecution === true) {
    await params.resetPriorPlanExecutions(payload, targetWorkspaceForExecution);
  }

  await params.submitChatTurn(
    payload.promptText,
    { kind: 'native', mode: 'dag', count: payload.agentCount },
    {
      forceNewThread: true,
      equippedSkillIds: payload.equippedSkillIds,
      modelMode: payload.modelMode,
      excludedModelIds: payload.excludedModelIds,
      agentSlots: payload.agentSlots,
      selection: effectiveSelection,
      ...(payload.approvalMode !== undefined ? { approvalMode: payload.approvalMode } : {}),
      openStudio: true,
      parentThreadId: payload.sessionId,
      ...(payload.planId !== undefined ? { planId: payload.planId } : {}),
      ...(payload.team !== undefined
        ? { teamId: payload.team.teamId, organizationId: payload.team.organizationId }
        : {}),
      preferredTitle: derivePlannedExecutionTitle(payload.planTitle, payload.promptText),
      targetWorkspace: targetWorkspaceForExecution,
    },
  );
}
